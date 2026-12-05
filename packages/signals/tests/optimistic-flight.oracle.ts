/**
 * This oracle owns what a guess does when async work sits under it or
 * beside it: a re-guess of a guess already on screen while the guess's
 * async derivation is in flight (L10), and a guess on an async optimistic
 * memo whose own load is in flight (L11), and two rapid actions that each
 * change that load's question and guess the memo (L13). It owns the same guess layer as
 * `optimistic-action.oracle.ts` (`optimisticWrite`, `applyGuesses`,
 * `applyGuessesAt` in `src/core/guesses.ts`); that oracle covers sync memos
 * over plain signals, this one the async shapes.
 *
 * ```ts
 * action(function* () { setView("g1"); yield; setView("g2"); yield; })() // d = async(view())
 * d("g1") lands // → view g1 and d g1 show in one frame
 * setView("g2"); setT(1) // → a reader of [t, view] shows 1,g1: the lane has not revealed g2
 * d("g2") lands // → every reader shows g2 in one frame
 * setK(1); setO("g"); flush() // o = createOptimistic(async () => fetch(k())) → "g" until fetch(1) lands
 * ```
 *
 * Why does a reader that does not read `d` keep the old guess? Because the
 * lane that holds the re-guess is waiting on `d`'s answer to it, and a frame
 * that shows the new guess beside the old derivation is torn (F-1). The
 * reader is a stale reader of the lane and shows the screen (D-26, #3460).
 *
 * L10: while an action re-guesses a memo whose guess is on screen, and an
 * async memo over the guess is answering, every reader keeps the revealed
 * guess, a reader re-run by an unrelated write included; when the answer to
 * the newest guess lands, the guess and its derivation show in one frame;
 * an answer to a replaced guess changes nothing; when the action ends the
 * screen keeps the guess until the derivation of the source lands (F-1,
 * F-2, D-26, D-33). L11: outside every action, a guess on an async
 * optimistic memo whose load is in flight at the flush shows and stays until
 * the current question's answer lands, which then shows; with nothing in
 * flight it never shows; an action's guess stays until the action ends and
 * the current question has answered; an answer to a replaced question
 * changes nothing; in a dev build the first guess on a source that answered
 * before and is loading a question asked at an earlier flush, with no guess
 * on it, warns `OPTIMISTIC_WRITE_WHILE_LOADING` once (F-11, S-56, D-33,
 * D-34, the dev diagnostics table; RUL-4, #2951, #3146). L13: when two
 * actions in turn change an async optimistic memo's question and guess it,
 * the newer guess shows and `isPending` is true until the hold commits,
 * which is when both actions have ended and the newer question has
 * answered, and `latest` agrees until the newer answer lands; then that answer shows; the older answer never
 * shows; an answer equal to the newer guess confirms it, so `isPending`
 * turns false at once (D-34 provenance, S-34).
 *
 * Each model is a pure function of the plan. Limits: one action at a time;
 * L10's first guess of each action differs from the source and from the
 * shown value; L11 writes no outside guess while an action is open and
 * starts no action while a guess is shown; how often a reader runs is not
 * judged, and L10 judges no frame between an action's end and the landing
 * after it when a guess was still waiting at the end; whether a guess on a
 * node that already carries one warns is undecided (the table names no
 * exception, the code skips an override), so L11 stops judging the warning
 * from such a write.
 */
import fc from "fast-check";
import { oracleProperty, pass, violation, type Observation, type Verdict } from "@tanstack/oracles";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  OBSERVE,
  resetErrorHalt,
  untrack
} from "../src/index.js";

const settle = async () => {
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    flush();
  }
};

type Gate<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: Error) => void };
const gate = <T>(): Gate<T> => {
  const g = {} as Gate<T>;
  g.promise = new Promise<T>((resolve, reject) => ((g.resolve = resolve), (g.reject = reject)));
  return g;
};

type Finding = { checkpoint: string; difference: string; actual: unknown; expected: unknown };
const verdict = (law: string, f: Finding | undefined): Verdict =>
  f ? violation(f.checkpoint, f.difference, law, { actual: f.actual, expected: f.expected }) : pass;
const o = (x: Observation) => x.value as any;
const edit = (
  trace: ReadonlyArray<Observation>,
  cp: string,
  pick: (v: any) => boolean,
  change: (v: any) => any
): ReadonlyArray<Observation> | undefined => {
  const i = trace.findIndex(x => x.checkpoint === cp && pick(x.value));
  if (i < 0) return undefined;
  const copy = [...trace];
  copy[i] = { checkpoint: cp, value: change(structuredClone(o(trace[i]))) };
  return copy;
};

// --- L10: re-guessing a shown guess ------------------------------------------

type RStep =
  | { kind: "guess"; value: string }
  | { kind: "land"; which: "newest" | "oldest" }
  | { kind: "touch" }
  | { kind: "end" };
type RHistory = { steps: RStep[] };

const rStep = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("guess" as const),
      value: fc.constantFrom("g1", "g2", "g3", "upd")
    })
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("land" as const),
      which: fc.constantFrom("newest" as const, "oldest" as const)
    })
  },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant("touch" as const) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("end" as const) }) }
) as fc.Arbitrary<RStep>;

type RScreen = { a: string; b: string };
type RExpected = { screens: (RScreen | null)[]; states: string[] };

const R_STATES = [
  "a shown guess is re-guessed",
  "an unrelated write re-runs a stale reader",
  "an answer to a replaced guess lands",
  "an equal re-guess",
  "an action ends with its guess shown",
  "an action ends with a guess waiting",
  "an updater composes on a waiting guess"
] as const;

function rSim() {
  const st = {
    t: 0,
    shown: "s0",
    lane: null as string | null, // the newest guess, while an action is open
    gates: [] as { v: string; id: number }[], // the derivation's pending questions, oldest first
    current: 0, // the question whose answer reveals
    asked: 0,
    blind: false,
    states: new Set<string>()
  };
  const waiting = () => st.gates.some(x => x.id === st.current);
  // A first guess equal to the screen is no guess (L1-L9), and an action
  // starts only once the last one's revert has landed.
  const allowed = (s: RStep) =>
    s.kind !== "guess" ||
    st.lane !== null ||
    (!waiting() && (s.value === "upd" || s.value !== st.shown));
  const step = (s: RStep): RScreen | null => {
    if (s.kind === "guess") {
      // F-10: an updater composes on the action's newest guess, revealed or not.
      if (s.value === "upd" && waiting()) st.states.add("an updater composes on a waiting guess");
      const v = s.value === "upd" ? `${st.lane ?? st.shown}'` : s.value;
      if (st.lane !== null && st.lane === st.shown && v !== st.lane && !waiting())
        st.states.add("a shown guess is re-guessed");
      if (st.lane !== null && v === st.lane) st.states.add("an equal re-guess");
      else st.gates.push({ v, id: (st.current = ++st.asked) });
      st.lane = v;
    } else if (s.kind === "land") {
      if (st.gates.length !== 0) {
        const landed = s.which === "newest" ? st.gates.pop()! : st.gates.shift()!;
        if (landed.id === st.current) {
          st.shown = landed.v;
          st.blind = false;
        } else st.states.add("an answer to a replaced guess lands");
      }
    } else if (s.kind === "touch") {
      st.t++;
      if (st.lane !== null && waiting() && st.shown !== "s0")
        st.states.add("an unrelated write re-runs a stale reader");
    } else {
      if (waiting()) {
        st.states.add("an action ends with a guess waiting");
        st.blind = true;
      } else st.states.add("an action ends with its guess shown");
      st.lane = null;
      st.gates.push({ v: "s0", id: (st.current = ++st.asked) });
    }
    return st.blind ? null : { a: `${st.t},${st.shown}`, b: `${st.shown}|d:${st.shown}` };
  };
  return { st, allowed, step };
}

function rResolve(h: RHistory): RHistory {
  const sim = rSim();
  const steps: RStep[] = [];
  for (const s of h.steps) {
    if (s.kind === "end" && sim.st.lane === null) continue;
    if (!sim.allowed(s)) continue;
    steps.push(s);
    sim.step(s);
  }
  if (sim.st.lane !== null) steps.push({ kind: "end" });
  return { steps };
}

function rModel(plan: RHistory): RExpected {
  const sim = rSim();
  const screens = plan.steps.map(sim.step);
  return { screens, states: [...sim.st.states] };
}

async function rDriver(plan: RHistory, observe: (checkpoint: string, value: unknown) => void) {
  const warnings: string[] = [];
  const { warn, error } = console;
  const diagnostics: string[] = [];
  const unsubscribe =
    OBSERVE?.diagnostics.subscribe(e => void diagnostics.push(e.code)) ?? (() => {});
  const gates: { v: string; g: Gate<string> }[] = [];
  let a = "",
    b = "";
  const frames: string[] = [];
  let dispose = () => {};
  let next: Gate<RStep | null> | null = null;
  try {
    console.warn = console.error = (...args: unknown[]) =>
      void warnings.push(args.map(String).join(" "));
    resetErrorHalt();
    const w = createRoot(d => {
      dispose = d;
      const [src] = createSignal("s0");
      const [t, setT] = createSignal(0);
      const [view, setView] = createOptimistic(() => src());
      const dm = createMemo(() => {
        const v = view();
        const g = gate<string>();
        gates.push({ v, g });
        return g.promise;
      });
      createRenderEffect(
        () => `${t()},${view()}`,
        v => void (a = v)
      );
      createRenderEffect(
        () => `${view()}|${dm()}`,
        v => void (frames.push(v), (b = v))
      );
      return { setT, setView, view };
    });
    flush();
    gates.shift()!.g.resolve("d:s0");
    await settle();
    let tick = 0;
    for (const [k, s] of plan.steps.entries()) {
      if (s.kind === "guess") {
        if (next) {
          const n = next;
          next = gate();
          n.resolve(s);
        } else {
          next = gate();
          const first = s;
          const set = (v: string) =>
            v === "upd" ? w.setView((p: string) => `${p}'`) : w.setView(v);
          const cmds = () => next!.promise;
          void action(function* () {
            set(first.value);
            for (;;) {
              const c: RStep | null = yield cmds();
              if (c === null) return;
              if (c.kind === "guess") set(c.value);
            }
          })();
        }
      } else if (s.kind === "land") {
        if (gates.length !== 0) {
          const x = s.which === "newest" ? gates.pop()! : gates.shift()!;
          x.g.resolve(`d:${x.v}`);
        }
      } else if (s.kind === "touch") w.setT(++tick);
      else if (next) {
        const n = next;
        next = null;
        n.resolve(null);
      }
      flush();
      await settle();
      observe("after", { step: k, a, b, untracked: untrack(w.view), frames: frames.splice(0) });
    }
  } catch (e) {
    observe("error", { message: String((e as Error)?.message ?? e) });
  } finally {
    next?.resolve(null);
    for (const x of gates.splice(0)) x.g.resolve(`d:${x.v}`);
    await settle();
    dispose();
    unsubscribe();
    console.warn = warn;
    console.error = error;
    observe("diagnostics", diagnostics);
    observe("warnings", warnings);
  }
}

function rJudge(
  plan: RHistory,
  trace: ReadonlyArray<Observation>,
  expected: RExpected
): Finding | undefined {
  for (const x of trace)
    if (x.checkpoint === "error")
      return {
        checkpoint: "error",
        difference: "a call threw",
        actual: o(x),
        expected: "no throw"
      };
  for (const x of trace) {
    if (x.checkpoint !== "after") continue;
    const v = o(x);
    // F-1: every frame of the derivation's reader pairs a guess with its own derivation.
    for (const f of v.frames as string[]) {
      const [view, d] = f.split("|");
      if (d !== `d:${view}`)
        return {
          checkpoint: "after",
          difference: `step ${v.step}: a frame shows a guess beside another's derivation`,
          actual: f,
          expected: `${view}|d:${view}`
        };
    }
    const want = expected.screens[v.step];
    if (!want) continue;
    if (v.a !== want.a || v.b !== want.b)
      return {
        checkpoint: "after",
        difference: `step ${v.step} (${JSON.stringify(plan.steps[v.step])}): the screen differs`,
        actual: { a: v.a, b: v.b },
        expected: want
      };
  }
  for (const cp of ["diagnostics", "warnings"]) {
    const x = trace.find(y => y.checkpoint === cp);
    if (x && (o(x) as unknown[]).length !== 0)
      return {
        checkpoint: cp,
        difference: `a ${cp.slice(0, -1)} appeared`,
        actual: o(x),
        expected: []
      };
  }
  return undefined;
}

const g = (value: string): RStep => ({ kind: "guess", value });
const landN: RStep = { kind: "land", which: "newest" };
const landO: RStep = { kind: "land", which: "oldest" };
const touch: RStep = { kind: "touch" };
const endR: RStep = { kind: "end" };

const rConstructed = [
  {
    name: "re-guess, stale reader, replaced answer",
    enters: [
      "a shown guess is re-guessed",
      "an unrelated write re-runs a stale reader",
      "an answer to a replaced guess lands",
      "an action ends with its guess shown"
    ],
    steps: [g("g1"), landN, g("g2"), g("g3"), touch, landO, landN, endR, landN]
  },
  {
    name: "equal re-guess of a shown guess",
    enters: ["an equal re-guess", "an action ends with its guess shown"],
    steps: [g("g1"), landN, g("g1"), touch, g("g2"), touch, landN, endR, landN]
  },
  {
    name: "an updater over a waiting guess",
    enters: ["an updater composes on a waiting guess", "a shown guess is re-guessed"],
    steps: [g("g1"), landN, g("g2"), g("upd"), touch, landN, endR, landN]
  },
  {
    name: "an action ends with a guess waiting",
    enters: ["an action ends with a guess waiting", "a shown guess is re-guessed"],
    steps: [g("g1"), landN, g("g2"), endR, landN, landN, touch]
  }
].map(c => ({ name: c.name, enters: c.enters, build: (): RHistory => ({ steps: c.steps }) }));

const R_LIMITS =
  "One action at a time; the first guess of each action differs from the shown value (an equal first write is no guess, L1-L9). " +
  "How often a reader runs is not judged. No frame is judged between an action's end and the landing after it when a guess was still waiting at the end.";

oracleProperty({
  id: "optimistic-flight/L10-reguess",
  law: {
    statement:
      "For every history in which an action guesses an optimistic memo that an async memo derives from, every frame pairs a guess with its own derivation; a re-guess shows nowhere until the answer to the newest guess lands, then the guess and its derivation show in one frame, a reader re-run by an unrelated write in between showing the revealed guess; an answer to a replaced guess changes nothing; an updater composes on the action's newest guess, revealed or not; after the action ends the screen keeps the guess until the derivation of the source lands.",
    authority:
      'RULES-FUNDAMENTALS.md F-1 ("The screen never shows a new value beside a stale derivation of it"); RULES-DERIVED.md D-26 ("A render effect off a lane that reads what the lane is revealing — mounted mid-hold, or re-run by an unrelated write — shows the committed value and re-derives at the reveal"; "a staged answer to a question a later pass of the same hold replaced … is not committed"), D-33; OPEN-QUESTIONS.md U-6 and tests/fuzz-findings-l2.test.ts F5b ("A re-guess of a shown guess is restaged for the lane\'s next reveal", #4775).',
    limits: R_LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt"
  ],
  histories: {
    arbitrary: fc.record({ steps: fc.array(rStep, { minLength: 1, maxLength: 12 }) }),
    runs: 60,
    fixedSeeds: [20261205],
    bases: 2,
    states: [...R_STATES],
    constructed: rConstructed
  },
  resolve: rResolve,
  model: (plan: RHistory) => rModel(plan),
  reached: (_plan, _trace, expected: RExpected) => expected.states,
  driver: rDriver,
  check: (plan, trace, expected) =>
    verdict("optimistic-flight/L10-reguess", rJudge(plan, trace, expected)),
  timeout: 30_000,
  calibrations: [
    {
      name: "a stale reader shows the re-guess the lane has not revealed",
      law: "optimistic-flight/L10-reguess",
      history: { constructed: "re-guess, stale reader, replaced answer" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 4,
          v => ({ ...v, a: "1,g3" })
        )
    },
    {
      name: "a frame shows a guess beside the old derivation",
      law: "optimistic-flight/L10-reguess",
      history: { constructed: "re-guess, stale reader, replaced answer" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 6,
          v => ({ ...v, frames: ["g3|d:g1", ...v.frames] })
        )
    },
    {
      name: "an answer to a replaced guess reveals it",
      law: "optimistic-flight/L10-reguess",
      history: { constructed: "re-guess, stale reader, replaced answer" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 5,
          v => ({ ...v, a: "1,g2", b: "g2|d:g2" })
        )
    },
    {
      name: "the guess reverts before the source's derivation lands",
      law: "optimistic-flight/L10-reguess",
      history: { constructed: "re-guess, stale reader, replaced answer" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 7,
          v => ({ ...v, a: "1,s0", b: "s0|d:g3" })
        )
    }
  ]
});

// --- L11: a guess over its source's own flight -------------------------------

type FStep =
  | { kind: "ask" }
  | { kind: "guess" }
  | { kind: "tick"; askFirst: boolean }
  | { kind: "land"; which: "newest" | "oldest" }
  | { kind: "start" }
  | { kind: "end" };
type FHistory = { loaded: boolean; steps: FStep[] };

const fStep = fc.oneof(
  { weight: 3, arbitrary: fc.record({ kind: fc.constant("ask" as const) }) },
  { weight: 4, arbitrary: fc.record({ kind: fc.constant("guess" as const) }) },
  {
    weight: 1,
    arbitrary: fc.record({ kind: fc.constant("tick" as const), askFirst: fc.boolean() })
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("land" as const),
      which: fc.constantFrom("newest" as const, "oldest" as const)
    })
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("start" as const) }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant("end" as const) }) }
) as fc.Arbitrary<FStep>;

type FPlanStep = FStep & { value?: string };
type FPlan = { loaded: boolean; steps: FPlanStep[] };
type FExpected = { screens: string[]; warns: (boolean | null)[]; states: string[] };

const F_STATES = [
  "a guess before the first answer",
  "a guess over a refetch",
  "a guess with nothing in flight",
  "a second guess over one flight",
  "an answer to a replaced question lands",
  "an ask and a guess in one tick",
  "an action guesses over a flight",
  "a flight lands under an action's guess",
  "an action ends with its flight up",
  "a second load's guess does not warn again"
] as const;

function fSim(loaded: boolean) {
  const st = {
    q: 0,
    truth: (loaded ? "t0" : null) as string | null,
    gates: (loaded ? [] : [0]) as number[],
    guess: null as string | null,
    byAction: false,
    open: false,
    warned: false as boolean | "unknown",
    states: new Set<string>()
  };
  const up = () => st.gates.includes(st.q);
  // Status at the write: answered before, loading a question asked at an
  // earlier flush, not warned before. With a guess already on the node the
  // table and the code part (the code skips an override), so that write and
  // every later one are not judged.
  const warnAt = (): boolean | null => {
    if (st.truth === null || !up()) return false;
    if (st.warned === "unknown") return __DEV__ ? null : false;
    if (st.warned) {
      st.states.add("a second load's guess does not warn again");
      return false;
    }
    if (st.guess !== null) {
      st.warned = "unknown";
      return __DEV__ ? null : false;
    }
    st.warned = true;
    return __DEV__;
  };
  // No outside guess while an action is open, no action while a guess shows:
  // how those merge is L5's (optimistic-action.oracle.ts).
  const allowed = (s: FStep) =>
    !((s.kind === "guess" || s.kind === "tick") && st.open) &&
    !(s.kind === "start" && (st.open || st.guess !== null)) &&
    !(s.kind === "end" && !st.open);
  const step = (s: FPlanStep): { screen: string; warn: boolean | null } => {
    let warn: boolean | null = false;
    if (s.kind === "ask") st.gates.push(++st.q);
    else if (s.kind === "guess") {
      warn = warnAt();
      if (up()) {
        st.states.add(
          st.truth === null
            ? "a guess before the first answer"
            : st.guess !== null
              ? "a second guess over one flight"
              : "a guess over a refetch"
        );
        st.guess = s.value!;
      } else st.states.add("a guess with nothing in flight");
    } else if (s.kind === "tick") {
      warn = warnAt();
      st.gates.push(++st.q);
      st.guess = s.value!;
      st.states.add("an ask and a guess in one tick");
    } else if (s.kind === "start") {
      warn = warnAt();
      if (up()) st.states.add("an action guesses over a flight");
      st.guess = s.value!;
      st.byAction = st.open = true;
    } else if (s.kind === "end") {
      st.open = false;
      if (st.byAction && up()) st.states.add("an action ends with its flight up");
      else if (st.byAction) ((st.guess = null), (st.byAction = false));
    } else if (st.gates.length !== 0) {
      const landed = s.which === "newest" ? st.gates.pop()! : st.gates.shift()!;
      if (landed === st.q) {
        st.truth = `t${st.q}`;
        if (st.byAction && st.open) st.states.add("a flight lands under an action's guess");
        else ((st.guess = null), (st.byAction = false));
      } else st.states.add("an answer to a replaced question lands");
    }
    return { screen: st.guess ?? st.truth ?? "<loading>", warn };
  };
  return { st, allowed, step };
}

function fResolve(h: FHistory): FPlan {
  const sim = fSim(h.loaded);
  const steps: FPlanStep[] = [];
  let n = 0;
  for (const s of h.steps) {
    if (!sim.allowed(s)) continue;
    const step: FPlanStep =
      s.kind === "guess" || s.kind === "tick" || s.kind === "start"
        ? { ...s, value: `g${++n}` }
        : { ...s };
    steps.push(step);
    sim.step(step);
  }
  if (sim.st.open) steps.push({ kind: "end" });
  return { loaded: h.loaded, steps };
}

function fModel(plan: FPlan): FExpected {
  const sim = fSim(plan.loaded);
  const out = plan.steps.map(sim.step);
  return {
    screens: out.map(x => x.screen),
    warns: out.map(x => x.warn),
    states: [...sim.st.states]
  };
}

async function fDriver(plan: FPlan, observe: (checkpoint: string, value: unknown) => void) {
  const warnings: string[] = [];
  const { warn, error } = console;
  let diagnostics: string[] = [];
  let recording = false;
  const unsubscribe =
    OBSERVE?.diagnostics.subscribe(e => void (recording && diagnostics.push(e.code))) ?? (() => {});
  const gates: { k: number; g: Gate<string> }[] = [];
  let shown = "<loading>";
  let dispose = () => {};
  let act: Gate<void> | null = null;
  try {
    console.warn = console.error = (...args: unknown[]) =>
      void warnings.push(args.map(String).join(" "));
    resetErrorHalt();
    const w = createRoot(d => {
      dispose = d;
      const [k, setK] = createSignal(0);
      const [ov, setO] = createOptimistic<string>(async () => {
        const kk = k();
        const g = gate<string>();
        gates.push({ k: kk, g });
        return await g.promise;
      });
      createRenderEffect(ov, v => void (shown = v));
      return { k, setK, setO, ov };
    });
    flush();
    if (plan.loaded) {
      gates.shift()!.g.resolve("t0");
      await settle();
    }
    recording = true;
    let q = 0;
    const ask = () => w.setK(++q);
    for (const [i, s] of plan.steps.entries()) {
      if (s.kind === "ask") ask();
      else if (s.kind === "guess") w.setO(s.value!);
      else if (s.kind === "tick") {
        if (s.askFirst) (ask(), w.setO(s.value!));
        else (w.setO(s.value!), ask());
      } else if (s.kind === "start") {
        const gt = (act = gate<void>());
        const v = s.value!;
        void action(function* () {
          w.setO(v);
          yield gt.promise;
        })();
      } else if (s.kind === "end") {
        act?.resolve();
        act = null;
      } else if (gates.length !== 0) {
        const x = s.which === "newest" ? gates.pop()! : gates.shift()!;
        x.g.resolve(`t${x.k}`);
      }
      flush();
      await settle();
      let untracked: string;
      try {
        untracked = untrack(w.ov);
      } catch {
        untracked = "<loading>";
      }
      observe("after", { step: i, screen: shown, untracked, diagnostics: diagnostics.splice(0) });
    }
  } catch (e) {
    observe("error", { message: String((e as Error)?.message ?? e) });
  } finally {
    recording = false;
    act?.resolve();
    for (const x of gates.splice(0)) x.g.resolve(`t${x.k}`);
    await settle();
    dispose();
    unsubscribe();
    console.warn = warn;
    console.error = error;
    observe(
      "warnings",
      warnings.filter(m => !m.includes("OPTIMISTIC_WRITE_WHILE_LOADING"))
    );
  }
}

function fJudge(
  plan: FPlan,
  trace: ReadonlyArray<Observation>,
  expected: FExpected
): Finding | undefined {
  for (const x of trace)
    if (x.checkpoint === "error")
      return {
        checkpoint: "error",
        difference: "a call threw",
        actual: o(x),
        expected: "no throw"
      };
  for (const x of trace) {
    if (x.checkpoint !== "after") continue;
    const v = o(x);
    const what = `step ${v.step} (${JSON.stringify(plan.steps[v.step])})`;
    const want = expected.screens[v.step];
    if (v.screen !== want)
      return {
        checkpoint: "after",
        difference: `${what}: the screen differs`,
        actual: v.screen,
        expected: want
      };
    if (v.untracked !== want)
      return {
        checkpoint: "after",
        difference: `${what}: an untracked read differs from the screen`,
        actual: v.untracked,
        expected: want
      };
    const warn = expected.warns[v.step];
    const wantDiag = warn ? ["OPTIMISTIC_WRITE_WHILE_LOADING"] : [];
    const ok =
      warn === null
        ? v.diagnostics.every((d: string) => d === "OPTIMISTIC_WRITE_WHILE_LOADING") &&
          v.diagnostics.length <= 1
        : JSON.stringify(v.diagnostics) === JSON.stringify(wantDiag);
    if (!ok)
      return {
        checkpoint: "after",
        difference: `${what}: the diagnostics differ`,
        actual: v.diagnostics,
        expected: wantDiag
      };
  }
  const w = trace.find(y => y.checkpoint === "warnings");
  if (w && (o(w) as unknown[]).length !== 0)
    return { checkpoint: "warnings", difference: "a warning appeared", actual: o(w), expected: [] };
  return undefined;
}

const F = {
  ask: { kind: "ask" } as FStep,
  guess: { kind: "guess" } as FStep,
  landN: { kind: "land", which: "newest" } as FStep,
  landO: { kind: "land", which: "oldest" } as FStep,
  start: { kind: "start" } as FStep,
  end: { kind: "end" } as FStep,
  tick: (askFirst: boolean) => ({ kind: "tick", askFirst }) as FStep
};

const fConstructed = [
  {
    name: "a guess before the first answer",
    enters: ["a guess before the first answer"],
    history: { loaded: false, steps: [F.guess, F.landN, F.guess] }
  },
  {
    name: "guesses over a refetch",
    enters: [
      "a guess over a refetch",
      "a second guess over one flight",
      "a guess with nothing in flight",
      "a second load's guess does not warn again"
    ],
    history: {
      loaded: true,
      steps: [F.ask, F.guess, F.guess, F.landN, F.guess, F.ask, F.guess, F.landN]
    }
  },
  {
    name: "a replaced question",
    enters: ["an answer to a replaced question lands", "a guess over a refetch"],
    history: { loaded: true, steps: [F.ask, F.guess, F.ask, F.landO, F.landN] }
  },
  {
    name: "an ask and a guess in one tick",
    enters: ["an ask and a guess in one tick"],
    history: { loaded: true, steps: [F.tick(false), F.landN, F.tick(true), F.landN] }
  },
  {
    name: "an action over a flight",
    enters: [
      "an action guesses over a flight",
      "a flight lands under an action's guess",
      "an action ends with its flight up"
    ],
    history: {
      loaded: true,
      steps: [F.ask, F.start, F.landN, F.end, F.ask, F.start, F.end, F.landN]
    }
  }
].map(c => ({ name: c.name, enters: c.enters, build: (): FHistory => c.history as FHistory }));

const F_LIMITS =
  "One action at a time; no outside guess while an action is open and no action while a guess shows (those merges are L5's). " +
  "Whether a guess on a node that already carries a guess warns OPTIMISTIC_WRITE_WHILE_LOADING is undecided (the table names no exception; the code skips an override), so from that write on the warning is not judged. " +
  "How often a reader runs is not judged.";

oracleProperty({
  id: "optimistic-flight/L11-own-flight",
  law: {
    statement:
      "For every history of an async optimistic memo, outside every action a guess written while its load is in flight at the flush shows from that flush and stays until the current question's answer lands, which then shows; a guess with nothing in flight never shows; an action's guess stays until the action ends and the current question has answered; an answer to a replaced question changes nothing; an untracked read equals the screen; and in a dev build the first guess on a source that answered before and is loading a question asked at an earlier flush, with no guess on it, warns OPTIMISTIC_WRITE_WHILE_LOADING once.",
    authority:
      'RULES-FUNDAMENTALS.md F-11; SCENARIOS.md S-56 ("A guess before the first answer is the newest value the node has produced: it shows, and the first answer judges it"); RULES-DERIVED.md D-33 ("A change that would alter what a guess sits on merges with that guess\'s hold … a re-ask landing"), D-34; documentation/solid-2.0/08-dev-diagnostics.md OPTIMISTIC_WRITE_WHILE_LOADING ("once per source"); INTERNALS-STORE-STATE.md RUL-4 and tests/optimistic-signal-refetch-hold.test.ts ("a bare optimistic write made while the signal\'s own truth is in flight must hold until truth lands", #2951, #3146).',
    limits: F_LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt"
  ],
  histories: {
    arbitrary: fc.record({
      loaded: fc.boolean(),
      steps: fc.array(fStep, { minLength: 1, maxLength: 12 })
    }),
    runs: 60,
    fixedSeeds: [20261205],
    bases: 2,
    states: [...F_STATES],
    constructed: fConstructed
  },
  resolve: fResolve,
  model: (plan: FPlan) => fModel(plan),
  reached: (_plan, _trace, expected: FExpected) => expected.states,
  driver: fDriver,
  check: (plan, trace, expected) =>
    verdict("optimistic-flight/L11-own-flight", fJudge(plan, trace, expected)),
  timeout: 30_000,
  calibrations: [
    {
      name: "a guess over a refetch reverts at its flush",
      law: "optimistic-flight/L11-own-flight",
      history: { constructed: "guesses over a refetch" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 1,
          v => ({ ...v, screen: "t0", untracked: "t0" })
        )
    },
    {
      name: "a guess with nothing in flight shows",
      law: "optimistic-flight/L11-own-flight",
      history: { constructed: "guesses over a refetch" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 4,
          v => ({ ...v, screen: "g3", untracked: "g3" })
        )
    },
    {
      name: "an answer to a replaced question replaces the guess",
      law: "optimistic-flight/L11-own-flight",
      history: { constructed: "a replaced question" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 3,
          v => ({ ...v, screen: "t1", untracked: "t1" })
        )
    },
    {
      name: "a flight landing reverts an open action's guess",
      law: "optimistic-flight/L11-own-flight",
      history: { constructed: "an action over a flight" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 2,
          v => ({ ...v, screen: "t1", untracked: "t1" })
        )
    },
    {
      name: "the while-loading warning repeats on a second load",
      law: "optimistic-flight/L11-own-flight",
      history: { constructed: "guesses over a refetch" },
      corrupt: t =>
        edit(
          t,
          "after",
          v => v.step === 6,
          v => ({ ...v, diagnostics: ["OPTIMISTIC_WRITE_WHILE_LOADING"] })
        )
    }
  ]
});

// --- L13: provenance across two rapid actions --------------------------------

type PEvent = "a1" | "a2" | "e1" | "e2";
type PHistory = { order: PEvent[]; equal: [boolean, boolean] };

const permutations = <T>(xs: T[]): T[][] =>
  xs.length <= 1
    ? [xs]
    : xs.flatMap((x, i) =>
        permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(r => [x, ...r])
      );
const pEnumerated: PHistory[] = [];
for (const order of permutations<PEvent>(["a1", "a2", "e1", "e2"]))
  for (const equal of [
    [false, false],
    [true, false],
    [false, true],
    [true, true]
  ] as [boolean, boolean][])
    pEnumerated.push({ order, equal });

const answerOf = (h: PHistory, k: 1 | 2) => (h.equal[k - 1] ? `g${k}` : `t${k}`);

// The screen as `value|latest|isPending`, after both starts and after each event; `*` is not judged.
function pModel(h: PHistory): string[] {
  const ended = new Set<number>();
  let answered = false;
  let committed = false;
  const at = () => {
    const shown = committed ? answerOf(h, 2) : "g2";
    const pending = !committed && !(answered && h.equal[1]);
    // A different own answer before the commit: F-11 says latest() answers the truth, D-34 the guess.
    const ahead = answered && !h.equal[1] && !committed ? "*" : shown;
    return `${shown}|${ahead}|${pending}`;
  };
  const out = [at()];
  for (const e of h.order) {
    if (e === "a2") answered = true;
    if (e[0] === "e") ended.add(+e[1]);
    if (ended.size === 2 && answered) committed = true;
    out.push(at());
  }
  return out;
}

async function pDriver(h: PHistory, observe: (checkpoint: string, value: unknown) => void) {
  const warnings: string[] = [];
  const { warn, error } = console;
  const gates = new Map<number, Gate<string>>();
  const ends = new Map<number, Gate<void>>();
  let shown = "";
  let dispose = () => {};
  try {
    console.warn = console.error = (...args: unknown[]) =>
      void warnings.push(args.map(String).join(" "));
    resetErrorHalt();
    const w = createRoot(d => {
      dispose = d;
      const [id, setId] = createSignal(0);
      const [cat, setCat] = createOptimistic<string>(async () => {
        const k = id();
        const g = gate<string>();
        gates.set(k, g);
        return await g.promise;
      });
      createRenderEffect(
        () => `${cat()}|${latest(cat)}|${isPending(cat)}`,
        v => void (shown = v)
      );
      return { setId, setCat };
    });
    flush();
    gates.get(0)!.resolve("t0");
    await settle();
    for (const k of [1, 2]) {
      const end = gate<void>();
      ends.set(k, end);
      void action(function* () {
        w.setId(k);
        w.setCat(`g${k}`);
        yield end.promise;
      })();
      await settle();
    }
    observe("screen", { after: "starts", shown });
    for (const e of h.order) {
      const k = +e[1] as 1 | 2;
      if (e[0] === "a") gates.get(k)!.resolve(answerOf(h, k));
      else ends.get(k)!.resolve();
      flush();
      await settle();
      observe("screen", { after: e, shown });
    }
  } catch (e) {
    observe("error", { message: String((e as Error)?.message ?? e) });
  } finally {
    for (const g of gates.values()) g.resolve("cleanup");
    for (const g of ends.values()) g.resolve();
    await settle();
    dispose();
    console.warn = warn;
    console.error = error;
    observe("warnings", warnings);
  }
}

const L13 = "optimistic-flight/L13-provenance";

function pCheck(_h: PHistory, trace: ReadonlyArray<Observation>, expected: string[]): Verdict {
  const err = trace.find(x => x.checkpoint === "error");
  if (err) return violation("error", "a call threw", L13, { actual: o(err), expected: "no throw" });
  const screens = trace.filter(x => x.checkpoint === "screen").map(o);
  const matches = (actual: string | undefined, want: string) => {
    const a = actual?.split("|") ?? [];
    return want.split("|").every((w, j) => w === "*" || w === a[j]);
  };
  for (const [i, want] of expected.entries())
    if (!matches(screens[i]?.shown, want))
      return violation(
        "screen",
        `after ${screens[i]?.after ?? "?"}: value|latest|isPending differs`,
        L13,
        { actual: screens[i]?.shown, expected: want }
      );
  const w = trace.find(x => x.checkpoint === "warnings");
  if (w && (o(w) as unknown[]).length !== 0)
    return violation("warnings", "a warning appeared", L13, { actual: o(w), expected: [] });
  return pass;
}

const pIndex = (order: string, equal: [boolean, boolean]) =>
  pEnumerated.findIndex(
    h => h.order.join(" ") === order && h.equal[0] === equal[0] && h.equal[1] === equal[1]
  );
const setScreen = (after: string, shown: string) => (t: ReadonlyArray<Observation>) =>
  edit(
    t,
    "screen",
    v => v.after === after,
    v => ({ ...v, shown })
  );

oracleProperty({
  id: L13,
  law: {
    statement:
      "For every order in which two actions, each changing an async optimistic memo's question and then guessing it, end and have their answers land, the newer guess shows and isPending is true until both actions have ended and the newer question has answered, with latest agreeing until the newer answer lands; then that answer shows and isPending is false; the older answer never shows; an answer equal to the newer guess confirms it and isPending turns false when it lands.",
    authority:
      'RULES-DERIVED.md D-34 ("Provenance: two rapid holds on one slot — the older\'s answer landing after the newer guess is staged for the commit but does not supersede (`latest` keeps the guess, `isPending` is true); only the guess\'s own hold, a later one, or mainline supersedes"); SCENARIOS.md S-34 (rows 1-4: "action 1\'s answer `news` lands — an older question; staged, moves nothing"; "action 2\'s answer `finance` lands … isPending false … a silent confirm"); tests/store/lane-authority-twins.test.ts.',
    limits:
      "Both actions start before any event; each changes the question and guesses once in its first slice; answers are a fresh value or equal to that action's guess. " +
      "After the newer action's different answer lands and before the commit, latest() is not judged: F-11 says it answers the truth, D-34 that it keeps the guess."
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt"
  ],
  histories: { enumerated: pEnumerated },
  label: h =>
    `${h.order.join(" ")}${h.equal[0] ? ", a1 equal" : ""}${h.equal[1] ? ", a2 equal" : ""}`,
  model: (h: PHistory) => pModel(h),
  driver: pDriver,
  check: pCheck,
  timeout: 30_000,
  calibrations: [
    {
      name: "the older answer shows",
      law: L13,
      history: { enumerated: pIndex("a1 a2 e1 e2", [false, false]) },
      corrupt: setScreen("a1", "t1|t1|true")
    },
    {
      name: "a different newer answer clears isPending before the commit",
      law: L13,
      history: { enumerated: pIndex("a2 a1 e1 e2", [false, false]) },
      corrupt: setScreen("a2", "g2|g2|false")
    },
    {
      name: "the hold commits while the older action is open",
      law: L13,
      history: { enumerated: pIndex("e2 a2 e1 a1", [false, false]) },
      corrupt: setScreen("a2", "t2|t2|false")
    },
    {
      name: "an equal newer answer leaves isPending true",
      law: L13,
      history: { enumerated: pIndex("e1 e2 a1 a2", [false, true]) },
      corrupt: setScreen("a2", "g2|g2|true")
    }
  ]
});
