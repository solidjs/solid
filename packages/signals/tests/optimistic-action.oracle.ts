/**
 * This oracle owns the promise that `createOptimistic(() => source())` and
 * `action` make together over plain signals: what the screen, untracked
 * reads and setters' return values show after every write, flush and action
 * end. It owns the guess write and its installation at the flush
 * (`optimisticWrite`, `applyGuesses`, `applyGuessesAt` in
 * `src/core/guesses.ts`) and `action`. The corrections a guess's own async
 * source makes belong to the held-async oracle.
 *
 * ```ts
 * action(function* () { setOpt("g"); setSrc2("x"); yield gate; })(); flush() // → opt shows "g"; src2 keeps its old value
 * gate resolves // → one frame: opt back on src(), src2 shows "x"
 * setOpt("g"); flush() // → nothing shows it, when nothing holds its slot and no action starts in its tick
 * setSrc("y"); flush() // → held until the action ends, when a live guess sits on src
 * setSrc("a"); setSrc("b") in two writers of one hold // → "b" lands: the newest write wins
 * ```
 *
 * Why does a plain `setSrc` from outside every action wait for an action it
 * never joined? Because a guess on `opt` sits on `src`: showing the new
 * `src` beside a guess written over the old one is a torn frame, so the
 * write merges into the guess's hold and lands when that hold commits.
 *
 * Three parts carry every law. The write log: each write's slot (a signal
 * and the optimistic memo over it), value, kind (plain or guess), tick, and
 * writer. The merge: a write that touches a slot a live hold owns, a guess
 * written after its action read another hold's live guess, and every write
 * of a tick that joins a hold become one hold. The commit: a hold ends when
 * every action in it has returned or failed; then the newest plain write to
 * each slot lands and its guesses leave, in one frame.
 *
 * The laws. L1: a write shows only at the flush that carries it, even to an
 * untracked read inside the writing body; after each flush an untracked read
 * equals the screen; an updater's `prev` is the writer's own newest write to
 * that node in its tick, else the node's live guess or committed value
 * (F-10, F-1, F-11). L2: a memo with a guess from a live hold shows the
 * newest such guess; once that hold commits it shows `source()` (F-11, D-33,
 * D-34). L3: a guess with no live hold on its slot and no action starting in
 * its tick never shows (S-32 1″, D-33). L4: an action's plain writes show
 * only when its hold commits, in the same frame as its reverts; the newest
 * write to a slot lands; a write equal to the committed value on a slot
 * nothing holds, or a tick whose writes net back to it, is no proposal
 * (F-2, D-7, D-8, S-32); after an async body catches a rejected yield it is
 * outside its transaction, so a fresh write there commits on its own unless
 * the action already holds that signal (D-7). L5: a write that touches a
 * live hold's slot, and a guess written after reading another hold's live
 * guess, merge into that hold (D-8, D-33, D-34). L6: a failed action's
 * guesses revert and its plain writes commit with its hold. L7: every call
 * returns its value, no warning or diagnostic appears, and only a failed
 * action's promise rejects. L8: a tick that joins a hold, because an action
 * starts in it, one of its plain writes goes to a signal a live hold has a
 * staged, unrevealed write to (D-8), or one of its plain writes changes the
 * input of a live guess (D-34), brings all its writes and the actions it
 * starts or calls (D-4, D-7); a guess on screen is revealed, so guessing the
 * same memo merges only that guess (L5). L9: in a dev build an
 * action called in a computation throws `ACTION_CALLED_IN_OWNED_SCOPE` and
 * emits it with its message and the owner it occurred in, and
 * `flush()` in a body throws `FLUSH_IN_ACTION`; in production it returns;
 * either way the body's writes stay held (D-7).
 *
 * The model is a pure function of the plan: it replays the write log and
 * returns, for each step, the value each cell (`src0 src1 opt0 opt1`) shows
 * and the values setters return. It runs twice more, once without merging
 * and once without tick membership; a cell whose observed value matches one
 * of those worlds names that rule (L5, L8), any other wrong cell names the
 * law that decides it. Histories start actions whose bodies read, guess and
 * plain-write (fresh values, values equal to ones already written, or
 * updaters) before and after their `yield`, as generators or async
 * generators, yielding promises, thenables, thenables that call back twice
 * or throw, before or after calling back, sometimes after a bare `yield`,
 * with nested calls and `flush()` in the body; they end actions in any order, write from outside (also in
 * the same microtask turn as an action's resume), guess with or without an
 * action open, and group writes into ticks. The driver records every frame a
 * render effect over the four cells emits, untracked reads before and after
 * each flush and inside a body after its last write, each setter's return,
 * each action's outcome, every warning, diagnostic and throw (also inside
 * the scheduler's microtask flush).
 *
 * Limits. A drain during the `action()` call (a bare `yield`, or a body
 * that finishes in its first slice) may show that slice's guesses, and an
 * early-finishing body's writes, before any flush; whether that drain is the
 * flush that carries them is undecided, so those cells are not judged before
 * the flush, and a tick never holds such an action. Some cases no rule
 * decides; the screen is not judged from the step that reaches one: a guess
 * after an async body caught its rejection, or a write there that lands
 * under a live hold (how D-7's escape composes with D-33 and D-34), a guess equal to the shown value over an input only a
 * plain write holds, and an updater whose `prev` would read another
 * writer's held plain write or another writer's unflushed write in its tick. How often a reader runs is not judged: a frame
 * that repeats the screen before it is accepted (mutant M79 at
 * `applyGuesses` makes the render effect rerun on an ambient guess). After
 * the first step whose screen breaks a law later screens are not compared,
 * so a red law hides what the rest of its history would show. Only sync optimistic memos over plain signals; no
 * stores, async derives, `refresh`, `latest` or `isPending`. The gap check
 * runs the dev build; `test:oracles:prod` runs the production one.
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
  OBSERVE,
  resetErrorHalt,
  untrack
} from "../src/index.js";

const SLOTS = 2;
const CELLS = ["src0", "src1", "opt0", "opt1"] as const;

const L1 = "L1 a write shows at its flush; untracked reads equal the screen";
const L2 = "L2 a guess shows while its hold is live, then the memo rests on its source";
const L3 = "L3 a guess with no live hold on its slot and no action in its tick never shows";
const L4 =
  "L4 an action's plain writes land when its hold commits, newest write first, in one frame";
const L5 = "L5 a write that touches a live hold's slot merges into that hold";
const L6 = "L6 a failed action's guesses revert and its plain writes commit";
const L7 = "L7 nothing throws, warns or emits a diagnostic; calls return their values";
const L8 = "L8 a tick that joins a hold brings all its writes and the actions it starts or calls";
const L9 = "L9 dev guards throw; flush() in a body reveals nothing";

// --- History grammar -------------------------------------------------------

// A value is fresh, a literal that can equal one already written, or an
// updater over the previous value.
type Val = "new" | "s0" | "s1" | "x" | "upd";
type Op = { op: "guess" | "plain" | "read"; slot: number; val: Val };
// How an action body waits and ends. `ending` decides the outcome at the
// yield: `reject` fails there, `caught` rejects but the body catches it and
// goes on. "throws", "callsThenThrows" and "throwsThenCalls" gates throw from `then`, so the
// body finishes inside the `action()` call (#2918). `nest` calls a second
// action with one plain write, before or after the yield.
type Shape = {
  form: "generator" | "async";
  gate: "promise" | "thenable" | "twice" | "throws" | "callsThenThrows" | "throwsThenCalls";
  bare: boolean;
  ending: "resolve" | "reject" | "caught";
  nest: "none" | "before" | "after";
  nestSlot: number;
  nestBare: boolean;
  flushInBody: boolean;
};
type StartEvent = { kind: "start"; body: Op[]; after: Op[] } & Shape;
type Single =
  | StartEvent
  | { kind: "outside"; slot: number; val: Val }
  | { kind: "ambient"; slot: number; val: Val };
// `alongside` writes from outside in the same microtask turn as the resume.
type Event =
  | Single
  | { kind: "end"; pick: number; alongside: number | null }
  | { kind: "tick"; events: Single[] }
  | { kind: "guard" };
type History = { events: Event[] };

const slot = fc.constantFrom(0, 1);
const val = fc.constantFrom<Val>("new", "new", "new", "s0", "s1", "x", "upd");
const op = fc.record({
  op: fc.constantFrom(
    "guess" as const,
    "guess" as const,
    "plain" as const,
    "plain" as const,
    "read" as const
  ),
  slot,
  val
});
const startEvent: fc.Arbitrary<StartEvent> = fc.record({
  kind: fc.constant("start" as const),
  body: fc.array(op, { minLength: 1, maxLength: 3 }),
  after: fc.array(op, { maxLength: 2 }),
  form: fc.constantFrom("generator" as const, "async" as const),
  gate: fc.constantFrom(
    "promise" as const,
    "promise" as const,
    "thenable" as const,
    "twice" as const,
    "throws" as const,
    "callsThenThrows" as const,
    "throwsThenCalls" as const
  ),
  bare: fc.boolean(),
  ending: fc.constantFrom("resolve" as const, "reject" as const, "caught" as const),
  nest: fc.constantFrom("none" as const, "none" as const, "before" as const, "after" as const),
  nestSlot: slot,
  nestBare: fc.boolean(),
  flushInBody: fc.boolean()
});
const single: fc.Arbitrary<Single> = fc.oneof(
  startEvent,
  fc.record({ kind: fc.constant("outside" as const), slot, val }),
  fc.record({ kind: fc.constant("ambient" as const), slot, val })
);
const event: fc.Arbitrary<Event> = fc.oneof(
  single,
  fc.record({ kind: fc.constant("end" as const), pick: fc.nat(3), alongside: fc.option(slot) }),
  fc.record({
    kind: fc.constant("tick" as const),
    events: fc.array(single, { minLength: 2, maxLength: 3 })
  }),
  fc.record({ kind: fc.constant("guard" as const) })
);
const arbitrary: fc.Arbitrary<History> = fc.record({
  events: fc.array(event, { minLength: 1, maxLength: 9 })
});

// A concrete write: a value, or `upd` for an updater the model resolves.
type PlanOp = { op: Op["op"]; slot: number; value?: string; upd?: boolean };
type Nested = { id: number; write: PlanOp; bare: boolean };
type StartStep = {
  kind: "start";
  id: number;
  body: PlanOp[];
  after: PlanOp[];
  nested?: Nested;
  early: boolean;
  fails: boolean;
} & Shape;
type SingleStep =
  | StartStep
  | { kind: "outside"; write: PlanOp }
  | { kind: "ambient"; write: PlanOp };
type EndStep = {
  kind: "end";
  id: number;
  form: Shape["form"];
  after: PlanOp[];
  escapes: boolean;
  fails: boolean;
  early: boolean;
  // The gate rejects (`reject` or `caught`); only a `caught` body goes on.
  rejects: boolean;
  catches: boolean;
  nestAfter?: Nested;
  nestedAction?: boolean;
  alongside?: PlanOp;
};
type Step = SingleStep | EndStep | { kind: "tick"; steps: SingleStep[] } | { kind: "guard" };
type Plan = Step[];

const planOp = (o: Op, label: string): PlanOp =>
  o.op === "read"
    ? { op: "read", slot: o.slot }
    : o.val === "upd"
      ? { op: o.op, slot: o.slot, upd: true }
      : {
          op: o.op,
          slot: o.slot,
          value: o.val === "new" ? `${o.op === "guess" ? "g" : "p"}${label}` : o.val
        };

// Legality lives here: an end needs an open action; a thenable that throws
// is only a generator's (an async generator awaits it itself); a nested call
// after the yield runs only when the body reaches it inside its transaction;
// an alongside write needs a promise gate on a generator, so it runs right
// after the resume; the production build has no dev guard to call. Every
// action still open is ended last so each history settles.
function resolve(history: History): Plan {
  const plan: Plan = [];
  type Open = Omit<EndStep, "kind" | "alongside"> & { gate: Shape["gate"] };
  const open: Open[] = [];
  const close = (a: Open, alongside: number | null, k: number): EndStep => {
    if (a.nestAfter) open.push(nestedOpen(a.nestAfter));
    const { gate, ...rest } = a;
    return {
      kind: "end",
      ...rest,
      alongside:
        alongside !== null && gate === "promise" && a.form === "generator" && !a.early
          ? { op: "plain", slot: alongside, value: `w${k}` }
          : undefined
    };
  };
  const nestedOpen = (n: Nested): Open => ({
    id: n.id,
    form: "generator",
    gate: "promise",
    after: [],
    escapes: false,
    fails: false,
    early: false,
    rejects: false,
    catches: false,
    nestedAction: true
  });
  let ids = 0;
  const startStep = (e: StartEvent, k: string, inTick: boolean): StartStep => {
    const early =
      e.gate === "throws" || e.gate === "callsThenThrows" || e.gate === "throwsThenCalls";
    const form = early ? "generator" : e.form;
    const fails = early
      ? (e.gate === "throws" || e.gate === "throwsThenCalls") && e.ending !== "caught"
      : e.ending === "reject";
    const escapes = form === "async" && e.ending === "caught" && !early;
    const reaches = !fails && !escapes && !early;
    const nest = e.nest === "after" && !reaches ? "none" : e.nest;
    const id = ids++;
    const nested =
      nest === "none"
        ? undefined
        : {
            id: ids++,
            write: { op: "plain" as const, slot: e.nestSlot, value: `n${k}` },
            bare: e.nestBare
          };
    const after = e.after.map((o, j) => planOp(o, `${k}.a${j}`));
    if (!early)
      open.push({
        id,
        form,
        gate: e.gate,
        after,
        escapes,
        fails,
        early,
        rejects: e.ending !== "resolve",
        catches: e.ending === "caught",
        nestAfter: nest === "after" ? nested : undefined
      });
    else
      open.push({
        id,
        form,
        gate: e.gate,
        after: [],
        escapes: false,
        fails,
        early,
        rejects: false,
        catches: false
      });
    if (nest === "before") open.push(nestedOpen(nested!));
    return {
      ...e,
      form,
      // A drain mid-tick is the undecided bare-yield question, so a tick
      // never holds an action that drains during its call.
      bare: inTick ? false : e.bare,
      id,
      body: e.body.map((o, j) => planOp(o, `${k}.${j}`)),
      after,
      nest,
      nested,
      early,
      fails
    };
  };
  const singleStep = (e: Single, k: string, inTick: boolean): SingleStep | undefined =>
    e.kind === "start"
      ? inTick &&
        (e.gate === "throws" || e.gate === "callsThenThrows" || e.gate === "throwsThenCalls")
        ? undefined
        : startStep(e, k, inTick)
      : ({
          kind: e.kind,
          write: planOp(
            { op: e.kind === "outside" ? "plain" : "guess", slot: e.slot, val: e.val },
            `${k}`
          )
        } as SingleStep);
  history.events.forEach((e, k) => {
    if (e.kind === "end") {
      if (open.length) plan.push(close(open.splice(e.pick % open.length, 1)[0], e.alongside, k));
    } else if (e.kind === "guard") {
      if (__DEV__) plan.push({ kind: "guard" });
    } else if (e.kind === "tick") {
      const steps = e.events
        .map((x, j) => singleStep(x, `${k}.${j}`, true))
        .filter((x): x is SingleStep => !!x);
      if (steps.length) plan.push({ kind: "tick", steps });
    } else {
      const step = singleStep(e, `${k}`, false);
      if (step) plan.push(step);
    }
  });
  while (open.length) plan.push(close(open.shift()!, null, history.events.length));
  return plan;
}

// --- Model -----------------------------------------------------------------

// The documented message of ACTION_CALLED_IN_OWNED_SCOPE (08-dev-diagnostics.md).
const ACTION_GUARD_MESSAGE =
  "[ACTION_CALLED_IN_OWNED_SCOPE] Calling an action inside an owned scope (component, computation) is not allowed. " +
  "Call it from an event handler or another imperative scope.";

type Logged = { slot: number; value: string; seq: number; tick: number };
type Act = {
  id: number;
  root: number;
  returned: boolean;
  failed: boolean;
  guesses: Logged[];
  writes: Logged[];
  // Holds whose live guess this action read: its later guesses derive from them.
  readFrom: Set<number>;
};
type Sim = {
  screens: string[][];
  mids: (string[] | undefined)[];
  failedCommit: Set<number>[];
  commits: Set<number>[];
  returns: string[][];
  undecided: number;
  states: Set<string>;
};
type Rules = { merge: boolean; tick: boolean };

const STATES = [
  "a guess is shown",
  "two actions guess one memo",
  "two separate holds guess",
  "an outside write to a held signal",
  "an outside write under a guess",
  "two writers in one hold write one signal",
  "a failed action commits its writes",
  "a plain write after the yield",
  "a guess after the yield",
  "an async body",
  "an async body that fails",
  "a body catches its rejection",
  "a write escapes its action",
  "an escaped write rejoins its action",
  "an escaped write is held with its tick",
  "an async body guesses after its yield",
  "a thenable calls back twice",
  "a thenable throws, then calls back",
  "a body finishes inside its call",
  "an ambient guess",
  "an ambient guess joins a live hold",
  "a guess in an action's tick",
  "two actions start in one tick",
  "a tick's other writes join its action",
  "a free write is held with its tick",
  "an action is called from a body",
  "a called action resumes inside its caller",
  "an action is called after a yield",
  "a called action ends",
  "flush() is called inside a body",
  "an action is called inside a computation",
  "an equal write is no proposal",
  "an equal guess is no proposal",
  "a tick's writes net to the committed value",
  "a body reads a live guess",
  "an updater composes on its own write",
  "an updater reads a live guess",
  "an outside write lands beside a resume",
  "a case no rule decides"
] as const;

// The plain writes one step makes in its tick, in order (an escaped
// continuation is left out: its tick is undecided or commits on its own).
function tickOps(step: Step): PlanOp[] {
  const ofStart = (x: StartStep) => [
    ...x.body,
    ...(x.nested && x.nest === "before" ? [x.nested.write] : []),
    ...(x.early && !x.fails ? x.after : [])
  ];
  if (step.kind === "start") return ofStart(step);
  if (step.kind === "tick")
    return step.steps.flatMap(x => (x.kind === "start" ? ofStart(x) : [x.write]));
  if (step.kind === "outside") return [step.write];
  if (step.kind === "end" && !step.escapes && !step.fails && !step.early)
    return [...step.after, ...(step.nestAfter ? [step.nestAfter.write] : [])];
  return [];
}

// Replays the write log. Turning a rule off gives the counterfactual that
// attributes a cell to L5 (`merge`) or L8 (`tick`); it is never an expected
// result on its own.
function simulate(plan: Plan, rules: Rules): Sim {
  const committed = Array.from({ length: SLOTS }, (_, i) => `s${i}`);
  const acts = new Map<number, Act>();
  const states = new Set<string>();
  const screens: string[][] = [];
  const mids: (string[] | undefined)[] = [];
  const failedCommit: Set<number>[] = [];
  const commits: Set<number>[] = [];
  let committing = new Set<number>();
  const returns: string[][] = [];
  let undecided = Infinity;
  let seq = 0;
  let tick = 0;
  let k = 0;
  let stepReturns: string[] = [];
  // What the screen showed when the current tick began, and every write of
  // the tick by node ("guess:0", "plain:1") with its writer, void ones too.
  let shownAtTick: string[] = [...committed, ...committed];
  let tickWriters: { node: string; writer: Act | undefined }[] = [];
  // D-8: slots whose plain writes in this tick net back to the committed
  // value; those writes made no proposal, so they neither stage nor merge.
  let netted = new Set<number>();
  const netting = (ops: PlanOp[]) => {
    netted = new Set();
    for (let s = 0; s < SLOTS; s++) {
      const ws = ops.filter(o => o.op === "plain" && o.slot === s);
      if (
        ws.length > 1 &&
        !ws.at(-1)!.upd &&
        ws.at(-1)!.value === committed[s] &&
        ![...acts.values()].some(a => a.writes.some(w => w.slot === s))
      ) {
        states.add("a tick's writes net to the committed value");
        netted.add(s);
      }
    }
  };
  const undecide = () => {
    states.add("a case no rule decides");
    undecided = Math.min(undecided, k);
  };
  const root = (a: Act): number => {
    let r = a;
    while (r.root !== r.id) r = acts.get(r.root)!;
    return r.id;
  };
  const touching = (s: number, except?: Act) =>
    [...acts.values()].filter(
      a => a !== except && (a.guesses.some(g => g.slot === s) || a.writes.some(w => w.slot === s))
    );
  const liveGuess = (s: number): { g: Logged; by: Act } | undefined => {
    let best: { g: Logged; by: Act } | undefined;
    for (const a of acts.values())
      for (const g of a.guesses)
        if (g.slot === s && (!best || g.seq > best.g.seq)) best = { g, by: a };
    return best;
  };
  const unite = (into: Act, others: Iterable<Act>) => {
    for (const o of others) {
      const r = root(o);
      if (r !== root(into)) acts.get(r)!.root = root(into);
    }
  };
  const join = (into: Act, others: Iterable<Act>) => {
    if (rules.merge) unite(into, others);
  };
  const display = () => [...committed, ...committed.map((c, i) => liveGuess(i)?.g.value ?? c)];
  const writer = (id: number, returned: boolean): Act => {
    const a: Act = {
      id,
      root: id,
      returned,
      failed: false,
      guesses: [],
      writes: [],
      readFrom: new Set()
    };
    acts.set(id, a);
    return a;
  };
  // F-10: an updater's prev is the writer's own newest write to that node in
  // its tick. Nothing else unflushed shows, so otherwise it is what the screen
  // showed when the tick began: a guess reads a live guess from an earlier
  // tick (and derives from it, D-33). Another writer's held plain write, or an
  // earlier unflushed write to the node from outside every action, as prev is
  // undecided.
  const valueOf = (o: PlanOp, by?: Act): string => {
    if (!o.upd) return o.value!;
    // Another writer's unflushed write to the node in this tick: whether
    // prev sees it is undecided (F-10 names only the writer's own channel).
    if (
      tickWriters.some(
        t => t.node === `${o.op}:${o.slot}` && (t.writer === undefined || t.writer !== by)
      )
    )
      undecide();
    const own =
      by &&
      (o.op === "guess" ? by.guesses : by.writes)
        .filter(x => x.slot === o.slot && x.tick === tick)
        .at(-1);
    let prev: string;
    if (own) {
      states.add("an updater composes on its own write");
      prev = own.value;
    } else {
      let live: { g: Logged; by: Act } | undefined;
      if (o.op === "guess")
        for (const a of acts.values())
          for (const g of a.guesses)
            if (g.slot === o.slot && g.tick < tick && (!live || g.seq > live.g.seq))
              live = { g, by: a };
      if (live) {
        states.add("an updater reads a live guess");
        if (by && live.by !== by) join(by, [live.by]);
        prev = live.g.value;
      } else {
        // A held plain write under the node, the writer's own from an
        // earlier tick included: whether prev reads it is undecided.
        if (
          [...acts.values()].some(a =>
            a.writes.some(w => w.slot === o.slot && (w.tick < tick || a !== by))
          )
        )
          undecide();
        prev = shownAtTick[o.op === "guess" ? o.slot + SLOTS : o.slot];
      }
    }
    return `${prev}'`;
  };
  // A guess by `a`. With no live guess on the slot, one equal to the shown
  // value is no proposal when nothing holds the slot (D-8); over an input
  // only a plain write holds, it is undecided.
  const guessBy = (a: Act, o: PlanOp) => {
    const value = valueOf(o, a);
    stepReturns.push(value);
    const others = touching(o.slot, a);
    if (!liveGuess(o.slot) && value === committed[o.slot]) {
      if (!others.length && !a.writes.some(w => w.slot === o.slot)) {
        states.add("an equal guess is no proposal");
        return;
      }
      undecide();
    }
    if (others.some(x => x.guesses.some(g => g.slot === o.slot)))
      states.add("two actions guess one memo");
    join(a, others);
    join(
      a,
      [...a.readFrom].map(id => acts.get(id)).filter((x): x is Act => !!x)
    );
    a.guesses.push({ slot: o.slot, value, seq: seq++, tick });
  };
  // A plain write by `a`, merging with every live hold it touches (L5). One
  // equal to the committed value on a slot nothing holds is no proposal (D-8).
  const plainBy = (a: Act, o: PlanOp) => {
    const value = valueOf(o, a);
    stepReturns.push(value);
    if (netted.has(o.slot)) return;
    const others = touching(o.slot, a);
    // An equal write stages nothing unless the signal already has a staged
    // write (D-8); a guess over it is not altered by it (D-33).
    const staged = [...acts.values()].some(x => x.writes.some(w => w.slot === o.slot));
    if (!staged && value === committed[o.slot]) {
      states.add("an equal write is no proposal");
      return;
    }
    join(a, others);
    a.writes.push({ slot: o.slot, value, seq: seq++, tick });
  };
  const readBy = (a: Act, s: number) => {
    for (const x of acts.values())
      if (x !== a && x.guesses.some(g => g.slot === s)) {
        states.add("a body reads a live guess");
        a.readFrom.add(x.id);
      }
  };
  const run = (a: Act, o: PlanOp) => {
    if (o.op === "read") return readBy(a, o.slot);
    o.op === "guess" ? guessBy(a, o) : plainBy(a, o);
    tickWriters.push({ node: `${o.op}:${o.slot}`, writer: a });
  };
  // A write from outside every action, or one D-7 lets escape its action.
  // Inside a tick that joins a hold it is that hold's (L8).
  const outside = (o: PlanOp, tickHold?: Act) => {
    const others = touching(o.slot);
    const record = () => tickWriters.push({ node: `plain:${o.slot}`, writer: undefined });
    if (netted.has(o.slot)) {
      stepReturns.push(valueOf(o));
      return record();
    }
    if (others.some(x => x.writes.some(w => w.slot === o.slot)))
      states.add("an outside write to a held signal");
    if (others.some(x => x.guesses.some(g => g.slot === o.slot)))
      states.add("an outside write under a guess");
    if ((rules.merge && others.length) || tickHold) {
      // The outside write is a writer of its own inside the hold it joins.
      const w = writer(-1 - seq++, true);
      plainBy(w, o);
      if (tickHold) unite(tickHold, [w]);
    } else {
      const value = valueOf(o);
      stepReturns.push(value);
      if (value === committed[o.slot]) states.add("an equal write is no proposal");
      committed[o.slot] = value;
    }
    record();
  };
  // A guess written outside every action: void unless a live hold owns its
  // slot (D-33) or its tick joins a hold (L8).
  const ambient = (o: PlanOp, tickHold?: Act) => {
    if (tickHold) {
      states.add("a guess in an action's tick");
      guessBy(tickHold, o);
    } else if (rules.merge && touching(o.slot).length) {
      states.add("an ambient guess joins a live hold");
      guessBy(writer(-1 - seq++, true), o);
    } else {
      states.add("an ambient guess");
      stepReturns.push(valueOf(o));
    }
    tickWriters.push({ node: `guess:${o.slot}`, writer: undefined });
  };
  const commitIfDone = (a: Act, failed: Set<number>) => {
    const r = root(a);
    const group = [...acts.values()].filter(x => root(x) === r);
    if (!group.every(x => x.returned)) return;
    for (let s = 0; s < SLOTS; s++) {
      const writes = group.flatMap(x => x.writes.filter(w => w.slot === s));
      if (writes.length) committed[s] = writes.reduce((p, w) => (w.seq > p.seq ? w : p)).value;
      if (new Set(group.filter(x => x.writes.some(w => w.slot === s))).size > 1)
        states.add("two writers in one hold write one signal");
      // L6 decides only the slots a failed action itself wrote or guessed.
      if (
        group.some(
          x => x.failed && (x.writes.some(w => w.slot === s) || x.guesses.some(g => g.slot === s))
        )
      ) {
        failed.add(s);
        failed.add(s + SLOTS);
      }
    }
    for (const x of group) for (const w of [...x.writes, ...x.guesses]) committing.add(w.slot);
    if (group.some(x => x.failed && x.writes.length))
      states.add("a failed action commits its writes");
    for (const x of group) acts.delete(x.id);
  };
  const afterOps = (a: Act, ops: PlanOp[]) => {
    for (const o of ops) {
      if (o.op === "guess") states.add("a guess after the yield");
      if (o.op === "plain") states.add("a plain write after the yield");
      run(a, o);
    }
  };
  const start = (step: StartStep, failed: Set<number>, tickHold?: Act) => {
    const a = writer(step.id, false);
    if (tickHold) unite(tickHold, [a]);
    for (const o of step.body) run(a, o);
    if (step.nested && step.nest === "before") {
      // An action called from the body is part of the caller's hold (L8).
      const b = writer(step.nested.id, false);
      if (rules.tick) unite(a, [b]);
      plainBy(b, step.nested.write);
      tickWriters.push({ node: `plain:${step.nested.write.slot}`, writer: b });
      states.add("an action is called from a body");
      if (step.nested.bare) states.add("a called action resumes inside its caller");
    }
    if (step.flushInBody) states.add("flush() is called inside a body");
    if (step.form === "async")
      states.add(step.fails ? "an async body that fails" : "an async body");
    if (step.ending === "caught" && !step.early) states.add("a body catches its rejection");
    if (step.gate === "twice") states.add("a thenable calls back twice");
    if (step.gate === "throwsThenCalls") states.add("a thenable throws, then calls back");
    if (step.early) {
      // The thenable's throw reaches the body inside the call (#2918): it
      // fails there, or goes on, finishes and returns before any flush.
      states.add("a body finishes inside its call");
      a.returned = true;
      if (step.fails) a.failed = true;
      else afterOps(a, step.after);
      commitIfDone(a, failed);
    }
    if (a.guesses.length && acts.has(a.id)) states.add("a guess is shown");
    if (new Set([...acts.values()].filter(x => x.guesses.length).map(root)).size > 1)
      states.add("two separate holds guess");
  };

  for (const step of plan) {
    const failed = new Set<number>();
    committing = new Set();
    stepReturns = [];
    tick++;
    shownAtTick = display();
    tickWriters = [];
    netting(tickOps(step));
    if (step.kind === "start") start(step, failed);
    else if (step.kind === "tick") {
      const starts = step.steps.filter(x => x.kind === "start").length;
      if (starts > 1) states.add("two actions start in one tick");
      else if (starts && step.steps.length > 1) states.add("a tick's other writes join its action");
      // A tick also joins a hold when one of its writes touches a live
      // hold's slot: then all of its writes are held with it (D-4, D-8).
      const writes = step.steps.filter(x => x.kind !== "start") as { write: PlanOp }[];
      // D-8: only a further plain write to a signal a live hold has a staged,
      // unrevealed write to brings its tick along; a guess on screen is revealed.
      const staged = (slot: number) =>
        [...acts.values()].some(a => a.writes.some(w => w.slot === slot));
      // D-34: so does a plain write that changes the input of a live guess
      // ("the frame that changed the input is held with the guess's hold").
      const underGuess = (o: PlanOp) =>
        [...acts.values()].some(a => a.guesses.some(g => g.slot === o.slot)) &&
        o.value !== committed[o.slot];
      const joins =
        !starts &&
        rules.merge &&
        writes.some(x => x.write.op === "plain" && (staged(x.write.slot) || underGuess(x.write)));
      if (joins && writes.some(x => !touching(x.write.slot).length))
        states.add("a free write is held with its tick");
      const hold = rules.tick && (starts || joins) ? writer(-1 - seq++, true) : undefined;
      for (const x of step.steps) {
        if (x.kind === "start") start(x, failed, hold);
        else if (x.kind === "outside") outside(x.write, hold);
        else ambient(x.write, hold);
      }
    } else if (step.kind === "end") {
      if (step.nestedAction) states.add("a called action ends");
      const a = acts.get(step.id);
      if (a && !step.early) {
        a.returned = true;
        if (step.fails) a.failed = true;
        else if (step.escapes) {
          // D-7: an async generator that catches a rejected yield goes on
          // outside its transaction, as a tick of its own. A write there to
          // a signal the action holds rejoins it, and then the whole tick
          // does (L8); one that lands under another live hold is undecided
          // (D-7 against D-34); any other escapes and commits on its own.
          const writes = step.after.filter(o => o.op !== "read");
          const rejoins = (o: PlanOp) => o.op === "plain" && a.writes.some(w => w.slot === o.slot);
          // How D-7's escape composes with D-33/D-34 is undecided, so a guess
          // there, or a write under a live hold, is too.
          if (writes.some(o => o.op === "guess" || (!rejoins(o) && touching(o.slot).length)))
            undecide();
          const holder = rules.tick && writes.some(rejoins) ? writer(-1 - seq++, true) : undefined;
          if (holder) unite(holder, [a]);
          for (const o of writes) {
            if (rejoins(o)) {
              states.add("an escaped write rejoins its action");
              plainBy(a, o);
            } else if (o.op === "plain") {
              states.add(
                holder ? "an escaped write is held with its tick" : "a write escapes its action"
              );
              outside(o, holder);
            } else ambient(o, holder);
          }
          mids.push(display());
        } else {
          afterOps(a, step.after);
          if (step.nestAfter) {
            const b = writer(step.nestAfter.id, false);
            if (rules.tick) unite(a, [b]);
            plainBy(b, step.nestAfter.write);
            tickWriters.push({ node: `plain:${step.nestAfter.write.slot}`, writer: b });
            states.add("an action is called after a yield");
          }
          // An async body's return settles a microtask after its last slice
          // drains: that drain is a frame over the still-open hold, and a
          // guess written there shows in it (D-33).
          if (step.form === "async" && step.after.some(o => o.op === "guess")) {
            states.add("an async body guesses after its yield");
            mids.push(display());
          }
        }
        commitIfDone(a, failed);
      }
      if (step.alongside) {
        // A write in the same microtask turn as the resume, after the resumed
        // slice drained: a tick of its own (D-4, D-7).
        // The resumed slice's drain is its own frame before the write lands.
        if (mids.length <= k) mids.push(display());
        tick++;
        shownAtTick = display();
        tickWriters = [];
        netted = new Set();
        states.add("an outside write lands beside a resume");
        outside(step.alongside);
      }
    } else if (step.kind === "outside") outside(step.write);
    else if (step.kind === "ambient") ambient(step.write);
    else states.add("an action is called inside a computation");
    screens.push(display());
    if (mids.length < screens.length) mids.push(undefined);
    failedCommit.push(failed);
    commits.push(committing);
    returns.push([...stepReturns].sort());
    k++;
  }
  return { screens, mids, failedCommit, commits, returns, undecided, states };
}

// A cell: its value, the law that decides it, and the value the worlds
// without merging or without tick membership would show.
type Cell = { value: string; law: string; unmerged: string; untick: string };
type Expected = {
  cells: Cell[][];
  mids: (string[] | undefined)[];
  midsWithout: { unmerged: (string[] | undefined)[]; untick: (string[] | undefined)[] };
  rests: boolean[][];
  commits: Set<number>[];
  returns: string[][];
  undecided: number;
  states: string[];
};

function model(plan: Plan): Expected {
  const full = simulate(plan, { merge: true, tick: true });
  const unmerged = simulate(plan, { merge: false, tick: true });
  const untick = simulate(plan, { merge: true, tick: false });
  const initial = CELLS.map((_, c) => `s${c % SLOTS}`);
  const cells = plan.map((step, k) => {
    const prev = k ? full.screens[k - 1] : initial;
    return full.screens[k].map((value, c): Cell => {
      const law =
        step.kind === "ambient"
          ? L3
          : full.failedCommit[k].has(c)
            ? L6
            : c >= SLOTS && (value !== full.screens[k][c - SLOTS] || prev[c] !== prev[c - SLOTS])
              ? L2
              : step.kind === "outside"
                ? L1
                : L4;
      return { value, law, unmerged: unmerged.screens[k][c], untick: untick.screens[k][c] };
    });
  });
  return {
    cells,
    mids: full.mids,
    midsWithout: { unmerged: unmerged.mids, untick: untick.mids },
    rests: full.screens.map(s => s.slice(0, SLOTS).map((v, i) => s[i + SLOTS] === v)),
    commits: full.commits,
    returns: full.returns,
    undecided: full.undecided,
    states: [...full.states]
  };
}

// --- Driver ----------------------------------------------------------------

// Cells a drain during the `action()` call may show before the flush: a
// bare yield's first-slice guesses, and everything an early-finishing body
// writes. Whether that drain is the flush that carries them is undecided.
function drainedCells(step: Step): Set<number> {
  const cells = new Set<number>();
  const starts =
    step.kind === "start"
      ? [step]
      : step.kind === "tick"
        ? step.steps.filter((x): x is StartStep => x.kind === "start")
        : [];
  for (const s of starts) {
    if (s.early)
      for (const o of [...s.body, ...s.after, ...(s.nested ? [s.nested.write] : [])])
        if (o.op !== "read") (cells.add(o.slot), cells.add(o.slot + SLOTS));
    if (s.bare) for (const o of s.body) if (o.op === "guess") cells.add(o.slot + SLOTS);
  }
  return cells;
}

const settle = async () => {
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    flush();
  }
};

type Gate = { promise: Promise<void>; resolve: () => void; reject: (e: Error) => void };

async function driver(plan: Plan, observe: (checkpoint: string, value: unknown) => void) {
  const warnings: string[] = [];
  const { warn, error } = console;
  const queue = globalThis.queueMicrotask;
  const frames: string[][] = [];
  let seen = 0;
  const gates = new Map<number, Gate>();
  const outcomes = new Map<number, unknown>();
  const diagnostics: Record<string, string | undefined>[] = [];
  let dispose = () => {};
  let unsubscribe = () => {};
  try {
    console.warn = console.error = (...args: unknown[]) =>
      void warnings.push(args.map(String).join(" "));
    // The scheduler flushes in a microtask; a throw there escapes every
    // step, so it is recorded here for L7.
    globalThis.queueMicrotask = cb =>
      queue(() => {
        try {
          cb();
        } catch (e) {
          observe("error", { step: "microtask", message: String((e as Error)?.message ?? e) });
        }
      });
    resetErrorHalt();
    unsubscribe =
      OBSERVE?.diagnostics.subscribe(
        e =>
          void diagnostics.push({
            code: e.code,
            kind: e.kind,
            severity: e.severity,
            message: e.message,
            ownerName: e.ownerName,
            ownerId: typeof e.ownerId
          })
      ) ?? unsubscribe;
    const w = createRoot(d => {
      dispose = d;
      const src = Array.from({ length: SLOTS }, (_, i) => createSignal(`s${i}`));
      const opt = src.map(([read]) => createOptimistic(() => read()));
      createRenderEffect(
        () => [...src.map(([read]) => read()), ...opt.map(([read]) => read())],
        v => void frames.push(v.map(String))
      );
      return { src, opt };
    });
    flush();
    const read = () =>
      untrack(() => [...w.src.map(([r]) => r()), ...w.opt.map(([r]) => r())]).map(String);
    const take = () => frames.slice(seen, (seen = frames.length));
    observe("initial", { frames: take(), untracked: read() });
    const returns: string[] = [];
    const catches = new Set<number>();
    const inside: string[][] = [];
    const guards: string[] = [];
    const write = (o: PlanOp) => {
      if (o.op === "read") return void w.opt[o.slot][0]();
      const set = (o.op === "guess" ? w.opt : w.src)[o.slot][1];
      returns.push(String(o.upd ? set((p: string) => `${p}'`) : set(o.value!)));
    };
    const gateFor = (id: number) => {
      const g = { resolve: () => {}, reject: () => {} } as unknown as Gate;
      g.promise = new Promise<void>(
        (resolve, reject) => ((g.resolve = resolve), (g.reject = reject))
      );
      gates.set(id, g);
      return g.promise;
    };
    const settleInto = (id: number, p: Promise<unknown>) =>
      void p.then(
        v => outcomes.set(id, { resolved: v }),
        () => outcomes.set(id, "rejected")
      );
    // A called action: one plain write, then it waits for its own gate.
    const call = (n: Nested) => {
      const gate = gateFor(n.id);
      settleInto(
        n.id,
        action(function* (tag: string) {
          write(n.write);
          // A bare yield resumes at once, inside the caller's body.
          if (n.bare) yield undefined;
          yield gate;
          return tag;
        })(`done ${n.id}`)
      );
    };
    const startAction = (step: StartStep) => {
      const promise = gateFor(step.id);
      const gate =
        step.gate === "promise"
          ? promise
          : step.gate === "thenable"
            ? { then: promise.then.bind(promise) }
            : step.gate === "twice"
              ? {
                  // A settled thenable's later calls are ignored (A+ 2.3.3.3.3, #2918).
                  then: (ok: (v: unknown) => void, fail: (e: unknown) => void) =>
                    void promise.then(
                      v => (ok(v), fail(new Error("late"))),
                      e => (fail(e), ok(undefined))
                    )
                }
              : step.gate === "throws"
                ? {
                    then: () => {
                      throw new Error("thenable threw");
                    }
                  }
                : step.gate === "throwsThenCalls"
                  ? {
                      // A call after `then` threw is ignored (A+ 2.3.3.3.4, 2.3.3.3.3).
                      then: (ok: (v: unknown) => void) => {
                        queue(() => ok(undefined));
                        throw new Error("thenable threw");
                      }
                    }
                  : {
                      // A throw after the thenable called back is ignored (A+ 2.3.3.3.4.1).
                      then: (ok: (v: unknown) => void) => {
                        ok(undefined);
                        throw new Error("late throw");
                      }
                    };
      const before = () => {
        for (const o of step.body) write(o);
        if (step.nest === "before") call(step.nested!);
        if (step.flushInBody)
          try {
            flush();
            guards.push("flush() returned");
          } catch (e) {
            guards.push(String((e as Error)?.message ?? e));
          }
      };
      const after = () => {
        for (const o of step.after) write(o);
        if (step.nest === "after") call(step.nested!);
        // F-10: nothing shows a write before its flush, not an untracked read.
        if (!(step.form === "async" && step.ending === "caught") && !step.early)
          inside.push(read());
      };
      const caught = (e: unknown) => {
        if (step.ending !== "caught") throw e;
        catches.add(step.id);
      };
      const run =
        step.form === "generator"
          ? action(function* (tag: string) {
              before();
              if (step.bare) yield undefined;
              try {
                yield gate;
              } catch (e) {
                caught(e);
              }
              after();
              return tag;
            })
          : action(async function* (tag: string) {
              before();
              if (step.bare) yield undefined;
              try {
                yield gate;
              } catch (e) {
                caught(e);
              }
              after();
              return tag;
            });
      settleInto(step.id, run(`done ${step.id}`));
    };
    const exec = (step: SingleStep) =>
      step.kind === "start" ? startAction(step) : write(step.write);
    for (const [k, step] of plan.entries()) {
      try {
        if (step.kind === "end") {
          const gate = gates.get(step.id)!;
          gates.delete(step.id);
          if (step.alongside) {
            const o = step.alongside;
            void gate.promise.then(
              () => write(o),
              () => write(o)
            );
          }
          if (step.rejects) gate.reject(new Error("action failed"));
          else gate.resolve();
        } else if (step.kind === "guard") {
          let message = "action() returned";
          const disposeGuard = createRoot(
            d => {
              createMemo(
                () => {
                  try {
                    action(function* () {})();
                  } catch (e) {
                    message = String((e as Error)?.message ?? e);
                  }
                },
                { name: "guarded" }
              );
              return d;
            },
            { id: "g" }
          );
          flush();
          disposeGuard();
          guards.push(message);
        } else if (step.kind === "tick") for (const x of step.steps) exec(x);
        else exec(step);
        if (step.kind !== "end" && step.kind !== "guard")
          observe("before flush", { step: k, frames: take(), untracked: read() });
        flush();
        await settle();
        const fresh = take();
        observe("after flush", {
          step: k,
          frames: fresh,
          screen: frames.at(-1) ?? null,
          untracked: read()
        });
        if (step.kind === "end") {
          observe("outcome", { step: k, outcome: outcomes.get(step.id) ?? "pending" });
          observe("caught", { step: k, caught: catches.has(step.id) });
        }
        observe("returns", { step: k, values: returns.splice(0).sort() });
        for (const u of inside.splice(0)) observe("inside", { step: k, untracked: u });
        for (const message of guards.splice(0)) observe("guard", { step: k, message });
        for (const d of diagnostics.splice(0)) observe("diagnostic", { step: k, ...d });
      } catch (e) {
        observe("error", { step: k, message: String((e as Error)?.message ?? e) });
      }
    }
  } catch (e) {
    observe("error", { step: "setup", message: String((e as Error)?.message ?? e) });
  } finally {
    for (const gate of gates.values()) gate.resolve();
    try {
      await settle();
      dispose();
    } catch (e) {
      observe("error", { step: "cleanup", message: String((e as Error)?.message ?? e) });
    }
    unsubscribe();
    globalThis.queueMicrotask = queue;
    console.warn = warn;
    console.error = error;
    observe("warnings", warnings);
  }
}

// --- Check -----------------------------------------------------------------

type Finding = {
  law: string;
  checkpoint: string;
  difference: string;
  actual: unknown;
  expected: unknown;
};

function judge(plan: Plan, trace: ReadonlyArray<Observation>, expected: Expected): Finding[] {
  const out: Finding[] = [];
  const add = (
    law: string,
    checkpoint: string,
    difference: string,
    actual: unknown,
    exp: unknown
  ) => out.push({ law, checkpoint, difference, actual, expected: exp });
  const byStep = (cp: string) => {
    const m = new Map<number, any[]>();
    for (const o of trace)
      if (o.checkpoint === cp) {
        const v = o.value as any;
        m.set(v.step, [...(m.get(v.step) ?? []), v]);
      }
    return m;
  };
  const before = byStep("before flush");
  const after = byStep("after flush");
  const outcome = byStep("outcome");
  const returns = byStep("returns");
  const inside = byStep("inside");
  const guards = byStep("guard");
  const diagnostics = byStep("diagnostic");
  const initial = trace.find(o => o.checkpoint === "initial")?.value as
    | { frames: string[][] }
    | undefined;
  // What the screen showed before step k: the last frame so far.
  const shownBefore = (k: number): string[] | undefined => {
    for (let j = k - 1; j >= 0; j--) if (after.get(j)?.[0]?.screen) return after.get(j)![0].screen;
    return initial?.frames.at(-1);
  };
  for (const o of trace)
    if (o.checkpoint === "error")
      add(L7, `step ${(o.value as any).step}`, "a call threw", o.value, null);
  const warnings = trace.find(o => o.checkpoint === "warnings")?.value as string[] | undefined;
  if (warnings?.length) add(L7, "warnings", "a warning was printed", warnings, []);
  // The law a wrong cell names: the rule whose world it shows, else the law
  // that decides the cell.
  // In a tick an action starts in, tick membership acts first; elsewhere a
  // merge does.
  const lawOf = (cell: Cell, v: string, tickFirst: boolean, unmerged?: string, untick?: string) => {
    const byTick = v === (untick ?? cell.untick) && cell.untick !== cell.value;
    const byMerge = v === (unmerged ?? cell.unmerged) && cell.unmerged !== cell.value;
    return tickFirst
      ? byTick
        ? L8
        : byMerge
          ? L5
          : cell.law
      : byMerge
        ? L5
        : byTick
          ? L8
          : cell.law;
  };
  // After the first step whose screen breaks a law, or one that reaches a
  // case no rule decides, later screens are not compared.
  let diverged = false;
  plan.forEach((step, k) => {
    const cp = `step ${k} (${step.kind})`;
    const judged = !diverged && k < expected.undecided;
    const shown = shownBefore(k);
    const flushes = (step.kind === "tick" ? step.steps : [step]).some(
      x => x.kind === "start" && x.flushInBody
    );
    const tickFirst = step.kind === "tick" && step.steps.some(x => x.kind === "start");
    const b = before.get(k)?.[0];
    if (step.kind !== "end" && step.kind !== "guard") {
      if (!b)
        add(
          L1,
          `${cp} before flush`,
          "no observation before the flush",
          undefined,
          "an observation"
        );
      else if (shown && judged) {
        const free = drainedCells(step);
        const same = (row: string[]) => row.every((v, c) => free.has(c) || v === shown[c]);
        for (const f of b.frames as string[][])
          if (!same(f))
            add(flushes ? L9 : L1, `${cp} before flush`, "a frame ran before the flush", b.frames, [
              shown
            ]);
        if (!same(b.untracked))
          add(
            L1,
            `${cp} before flush`,
            "an untracked read shows a write before its flush",
            b.untracked,
            shown
          );
      }
    }
    const a = after.get(k)?.[0];
    if (!a) return void add(L7, cp, "the step did not finish", undefined, "an observation");
    const cells = expected.cells[k];
    const screen: string[] = a.screen ?? shown ?? [];
    if (judged) {
      const wrong = screen.map((v, c) => ({ v, c })).filter(({ v, c }) => v !== cells[c].value);
      for (const { v, c } of wrong)
        add(
          lawOf(cells[c], v, tickFirst),
          `${cp} screen ${CELLS[c]}`,
          `${CELLS[c]} shows the wrong value`,
          v,
          cells[c].value
        );
      // A frame before the step's result may show unrelated changes apart
      // (F-1: "two unrelated changes" need not land together): each signal
      // and the memo over it show their values from before or after, and
      // the slots of a hold that commits in the step flip together (L4). A
      // D-7 escape or an async body's last slice may show its own frame, and
      // how often a reader runs is not judged.
      const mid = expected.mids[k];
      const pairOk = (f: string[]) => {
        const at = (row: string[] | undefined, i: number) =>
          row && f[i] === row[i] && f[i + SLOTS] === row[i + SLOTS];
        const side = (i: number) =>
          at(shown, i) ? "before" : at(screen, i) || at(mid, i) ? "after" : "neither";
        const sides = Array.from({ length: SLOTS }, (_, i) => side(i));
        const commit = [...expected.commits[k]].map(i => sides[i]);
        return !sides.includes("neither") && new Set(commit).size <= 1;
      };
      let reachedFinal = false;
      for (const f of a.frames as string[][]) {
        const final = f.join(" ") === screen.join(" ");
        reachedFinal ||= final;
        if (final || (!reachedFinal && ((mid && f.join(" ") === mid.join(" ")) || pairOk(f))))
          continue;
        const bad = f
          .map((_, c) => c)
          .filter(c => f[c] !== (mid ?? screen)[c] && f[c] !== shown?.[c]);
        const law = (c: number) =>
          lawOf(
            cells[c],
            f[c],
            tickFirst,
            expected.midsWithout.unmerged[k]?.[c],
            expected.midsWithout.untick[k]?.[c]
          );
        // Blame a cell that shows a world without one rule, if any does.
        const c = bad.find(c => law(c) !== cells[c].law) ?? bad[0] ?? 0;
        add(
          law(c),
          `${cp} frames`,
          "a step showed a frame that is neither its result nor an allowed step before it",
          a.frames,
          [screen]
        );
      }
      for (let s = 0; s < SLOTS; s++)
        if (expected.rests[k][s] && screen[s + SLOTS] !== screen[s])
          add(
            L2,
            `${cp} screen opt${s}`,
            `opt${s} has no guess but does not show src${s}`,
            screen[s + SLOTS],
            screen[s]
          );
      const got = returns.get(k)?.[0]?.values ?? [];
      if (JSON.stringify(got) !== JSON.stringify(expected.returns[k]))
        add(
          L7,
          `${cp} returns`,
          "a setter returned a value other than the one it wrote",
          got,
          expected.returns[k]
        );
      for (const u of inside.get(k) ?? [])
        if (shown && u.untracked.join(" ") !== shown.join(" "))
          add(
            L1,
            `${cp} inside`,
            "an untracked read in the body shows the body's own write",
            u.untracked,
            shown
          );
      diverged ||= out.some(
        f => f.checkpoint.startsWith(`${cp} screen`) || f.checkpoint.startsWith(`${cp} frames`)
      );
    }
    if (screen.length && a.untracked.join(" ") !== screen.join(" "))
      add(L1, `${cp} untracked`, "an untracked read differs from the screen", a.untracked, screen);
    // The diagnostics table owes ACTION_CALLED_IN_OWNED_SCOPE as a "write"
    // "error" with its message and the owner it occurred in; every other step emits none.
    const emitted = (diagnostics.get(k) ?? []).map(({ step: _s, ...d }) => d);
    const owedDiagnostic =
      step.kind === "guard"
        ? [
            {
              code: "ACTION_CALLED_IN_OWNED_SCOPE",
              kind: "write",
              severity: "error",
              message: ACTION_GUARD_MESSAGE,
              ownerName: "guarded",
              ownerId: "string"
            }
          ]
        : [];
    if (JSON.stringify(emitted) !== JSON.stringify(owedDiagnostic))
      add(
        step.kind === "guard" ? L9 : L7,
        `${cp} diagnostic`,
        "the diagnostics differ from the documented ones",
        emitted,
        owedDiagnostic
      );
    const owed = (step.kind === "guard" ? ["[ACTION_CALLED_IN_OWNED_SCOPE]"] : []).concat(
      (step.kind === "tick" ? step.steps : [step])
        .filter(x => x.kind === "start" && x.flushInBody)
        .map(() => (__DEV__ ? "[FLUSH_IN_ACTION]" : "flush() returned"))
    );
    const thrown = (guards.get(k) ?? []).map(g => g.message as string);
    if (thrown.length !== owed.length || owed.some((m, i) => !thrown[i].includes(m)))
      add(L9, `${cp} guard`, "a dev guard did not behave as documented", thrown, owed);
    if (step.kind === "end" && step.catches && byStep("caught").get(k)?.[0]?.caught !== true)
      add(L7, `${cp} caught`, "the body's catch did not run on the rejected yield", false, true);
    if (step.kind === "end") {
      const want = step.fails ? "rejected" : { resolved: `done ${step.id}` };
      const got = outcome.get(k)?.[0]?.outcome;
      if (JSON.stringify(got) !== JSON.stringify(want))
        add(
          step.fails ? L6 : L7,
          `${cp} outcome`,
          "the action settled the wrong way",
          got ?? "pending",
          want
        );
    }
  });
  return out;
}

const checkFor =
  (law: string) =>
  (plan: Plan, trace: ReadonlyArray<Observation>, expected: Expected): Verdict => {
    const f = judge(plan, trace, expected).find(x => x.law === law);
    return f
      ? violation(f.checkpoint, f.difference, f.law, { actual: f.actual, expected: f.expected })
      : pass;
  };

// --- Histories that enter each state -----------------------------------------

const start = (body: Op[], after: Op[] = [], shape: Partial<Shape> = {}): StartEvent => ({
  kind: "start",
  body,
  after,
  form: "generator",
  gate: "promise",
  bare: false,
  ending: "resolve",
  nest: "none",
  nestSlot: 1,
  nestBare: false,
  flushInBody: false,
  ...shape
});
const end = (pick = 0, alongside: number | null = null): Event => ({
  kind: "end",
  pick,
  alongside
});
const guess = (s: number, v: Val = "new"): Op => ({ op: "guess", slot: s, val: v });
const plain = (s: number, v: Val = "new"): Op => ({ op: "plain", slot: s, val: v });
const read = (s: number): Op => ({ op: "read", slot: s, val: "new" });
const outsideW = (s: number, v: Val = "new"): Single => ({ kind: "outside", slot: s, val: v });
const ambientG = (s: number, v: Val = "new"): Single => ({ kind: "ambient", slot: s, val: v });

const constructed = [
  {
    name: "guess beside a held write",
    enters: ["a guess is shown"],
    events: [start([guess(0), plain(1)]), end()]
  },
  { name: "ambient guess", enters: ["an ambient guess"], events: [ambientG(0)] },
  {
    name: "two actions guess one memo",
    enters: ["two actions guess one memo"],
    events: [start([guess(0)]), start([guess(0), plain(1)]), end(), end()]
  },
  {
    name: "outside write to a held signal",
    enters: ["an outside write to a held signal", "two writers in one hold write one signal"],
    events: [start([plain(0)]), outsideW(0), end()]
  },
  {
    name: "outside write under a guess",
    enters: ["an outside write under a guess"],
    events: [start([guess(0)]), outsideW(0), end()]
  },
  {
    name: "failed action",
    enters: ["a failed action commits its writes"],
    events: [start([guess(0), plain(1)], [], { ending: "reject" }), end()]
  },
  {
    name: "write after the yield",
    enters: ["a plain write after the yield"],
    events: [start([guess(0)], [plain(1)]), end()]
  },
  {
    name: "async body that catches its rejection",
    enters: ["an async body", "a body catches its rejection", "a case no rule decides"],
    events: [
      start([guess(0), plain(1)], [plain(0)], {
        form: "async",
        gate: "thenable",
        bare: true,
        ending: "caught"
      }),
      end()
    ]
  },
  {
    name: "async body escapes after catching",
    enters: ["a write escapes its action"],
    events: [start([plain(1)], [plain(0)], { form: "async", ending: "caught" }), end()]
  },
  {
    // The double callback lands while the second action holds the first's
    // hold open, so a second commit attempt would show (R3-7).
    name: "thenable that calls back twice",
    enters: ["a thenable calls back twice"],
    events: [
      {
        kind: "tick",
        events: [start([guess(0), plain(0)], [], { gate: "twice" }), start([plain(1)])]
      },
      end(),
      end()
    ]
  },
  {
    name: "escaped tick rejoins its action",
    enters: ["an escaped write is held with its tick", "an escaped write rejoins its action"],
    events: [start([plain(1)], [plain(1), plain(0)], { form: "async", ending: "caught" }), end()]
  },
  {
    name: "async body that fails",
    enters: ["an async body that fails"],
    events: [start([guess(1), plain(0)], [], { form: "async", ending: "reject" }), end()]
  },
  {
    name: "two actions in one tick",
    enters: ["two actions start in one tick"],
    events: [{ kind: "tick", events: [start([plain(0)]), start([plain(1)])] }, end(), end()]
  },
  {
    name: "outside write and guess in an action's tick",
    enters: ["a tick's other writes join its action", "a guess in an action's tick"],
    events: [{ kind: "tick", events: [outsideW(1), start([plain(0)]), ambientG(0)] }, end()]
  },
  {
    name: "free write held with its tick",
    enters: ["a free write is held with its tick"],
    events: [start([plain(0)]), { kind: "tick", events: [outsideW(1), outsideW(0)] }, end()]
  },
  {
    name: "action called from a body",
    enters: ["an action is called from a body", "a called action ends"],
    events: [start([plain(0)], [], { nest: "before" }), end(), end()]
  },
  {
    name: "action called after a yield",
    enters: ["an action is called after a yield"],
    events: [start([plain(0)], [], { nest: "after" }), end(), end()]
  },
  {
    name: "flush inside a body",
    enters: ["flush() is called inside a body"],
    events: [start([guess(0), plain(1)], [], { flushInBody: true }), end()]
  },
  ...(__DEV__
    ? [
        {
          name: "action inside a computation",
          enters: ["an action is called inside a computation"],
          events: [{ kind: "guard" } as Event]
        }
      ]
    : []),
  {
    name: "guess after the yield",
    enters: ["a guess after the yield"],
    events: [start([plain(1)], [guess(0)]), start([guess(1)]), end(), end()]
  },
  {
    name: "async body guesses after its yield",
    enters: ["an async body guesses after its yield"],
    events: [start([plain(1)], [guess(0)], { form: "async" }), end()]
  },
  {
    name: "called action resumes inside its caller",
    enters: ["a called action resumes inside its caller"],
    events: [start([guess(0), plain(0)], [], { nest: "before", nestBare: true }), end(), end()]
  },
  {
    name: "two separate holds",
    enters: ["two separate holds guess"],
    events: [start([guess(0)]), start([guess(1)]), end(), end()]
  },
  {
    name: "ambient guess joins a live hold",
    enters: ["an ambient guess joins a live hold"],
    events: [start([guess(0), plain(1)]), ambientG(0), end()]
  },
  {
    name: "equal writes are no proposal",
    enters: ["an equal write is no proposal", "an equal guess is no proposal"],
    events: [start([plain(0, "s0"), guess(1, "s1")]), outsideW(0), end()]
  },
  {
    name: "a tick's writes net to the committed value",
    enters: ["a tick's writes net to the committed value"],
    events: [start([plain(0), plain(0, "s0")]), outsideW(0), end()]
  },
  {
    name: "a body reads a live guess",
    enters: ["a body reads a live guess"],
    events: [start([guess(0)]), start([read(0), guess(1)]), end(), end()]
  },
  {
    name: "updaters",
    enters: ["an updater composes on its own write", "an updater reads a live guess"],
    events: [start([guess(0)]), start([plain(1), plain(1, "upd"), guess(0, "upd")]), end(), end()]
  },
  {
    // D-33: a read before the yield still derives the guess written after it.
    name: "a read retained across a yield",
    enters: ["a body reads a live guess", "a guess after the yield"],
    events: [start([guess(0)]), start([read(0)], [guess(1)]), end(1), end()]
  },
  {
    // F-10: an updater composes on its own write to that memo, not another's.
    name: "updater after interleaved guesses",
    enters: ["an updater composes on its own write"],
    events: [start([guess(0), guess(1), guess(0, "upd")]), end()]
  },
  {
    name: "body finishes inside its call",
    enters: ["a body finishes inside its call"],
    events: [
      start([guess(0), plain(1)], [plain(0)], { gate: "callsThenThrows" }),
      start([plain(0)], [], { gate: "throws" }),
      end(),
      end()
    ]
  },
  {
    name: "newest write wins",
    enters: ["two writers in one hold write one signal"],
    events: [{ kind: "tick", events: [start([plain(0)]), start([plain(0)])] }, end(), end()]
  },
  {
    name: "outside write beside a resume",
    enters: ["an outside write lands beside a resume"],
    events: [start([plain(0)]), start([plain(0)]), end(0, 1), end()]
  },
  {
    name: "a twice thenable in a shared hold",
    enters: ["a thenable calls back twice", "two actions guess one memo"],
    events: [start([guess(0)], [], { gate: "twice" }), start([guess(0)]), end(0), end()]
  },
  {
    name: "a twice thenable rejects in a shared hold",
    enters: ["a thenable calls back twice", "two actions guess one memo"],
    events: [
      start([guess(0)], [], { gate: "twice", ending: "reject" }),
      start([guess(0)]),
      end(0),
      end()
    ]
  },
  {
    name: "a thenable throws, then calls back, in a shared hold",
    enters: ["a thenable throws, then calls back"],
    events: [start([guess(0)]), start([guess(0)], [], { gate: "throwsThenCalls" }), end()]
  },
  {
    name: "a guess after another action's read",
    enters: ["a body reads a live guess"],
    events: [start([guess(0)]), start([read(0)]), start([guess(1)]), end(2), end(), end()]
  },
  {
    name: "an ambient guess after a body's read",
    enters: ["a body reads a live guess", "an ambient guess"],
    events: [start([guess(0)]), start([read(0)]), ambientG(1), end(), end()]
  },
  {
    name: "an ambient guess after a resumed read",
    enters: ["a body reads a live guess", "an ambient guess"],
    events: [start([guess(0)]), start([read(0)], [read(0)]), end(1), ambientG(1), end()]
  },
  {
    name: "a tick's guess after its action read a live guess",
    enters: ["a body reads a live guess", "a guess in an action's tick"],
    events: [
      start([guess(0)]),
      { kind: "tick", events: [start([read(0)]), ambientG(1)] },
      end(1),
      end()
    ]
  },
  {
    name: "a tick's guess after another action's resumed read",
    enters: ["a body reads a live guess", "a guess in an action's tick"],
    events: [
      start([guess(0)]),
      start([read(0)], [read(0)]),
      end(1),
      { kind: "tick", events: [start([read(1)]), ambientG(1)] },
      end(1),
      end()
    ]
  },
  {
    name: "an updater over the committed value",
    enters: ["a guess is shown"],
    events: [start([guess(1, "upd")]), end()]
  }
].map(c => ({
  name: c.name,
  enters: c.enters,
  build: (): History => ({ events: c.events as Event[] })
}));

const declared = constructed.flatMap(c => c.enters).filter((s, i, all) => all.indexOf(s) === i);
const histories = {
  arbitrary,
  // Each campaign runs about 650 tests across nine properties; 2 bases per
  // constructed history keeps a gap check run near 10 minutes.
  runs: 40,
  fixedSeeds: [20261203],
  bases: 2,
  states: declared,
  // Generated histories that once separated the model from production; each
  // was traced to a model rule (D-8 netting across writers, equal writes,
  // an updater after another writer) and is kept as a regression.
  fixed: [
    {
      name: "netted tick under a called action's hold",
      history: {
        events: [
          {
            kind: "tick",
            events: [
              {
                kind: "start",
                body: [{ op: "guess", slot: 0, val: "new" }],
                after: [],
                form: "generator",
                gate: "promise",
                bare: false,
                ending: "resolve",
                nest: "before",
                nestSlot: 1,
                nestBare: false,
                flushInBody: false
              },
              { kind: "outside", slot: 1, val: "s1" }
            ]
          },
          {
            kind: "tick",
            events: [
              { kind: "ambient", slot: 1, val: "new" },
              { kind: "ambient", slot: 0, val: "new" }
            ]
          },
          { kind: "outside", slot: 0, val: "new" }
        ]
      } as History
    },
    {
      name: "updater after a called action's write",
      history: {
        events: [
          {
            kind: "tick",
            events: [
              { kind: "ambient", slot: 1, val: "new" },
              {
                kind: "start",
                body: [{ op: "guess", slot: 0, val: "new" }],
                after: [],
                form: "generator",
                gate: "promise",
                bare: false,
                ending: "reject",
                nest: "none",
                nestSlot: 0,
                nestBare: false,
                flushInBody: false
              }
            ]
          },
          {
            kind: "start",
            body: [
              { op: "plain", slot: 0, val: "new" },
              { op: "guess", slot: 0, val: "new" }
            ],
            after: [{ op: "plain", slot: 0, val: "upd" }],
            form: "generator",
            gate: "callsThenThrows",
            bare: false,
            ending: "resolve",
            nest: "before",
            nestSlot: 0,
            nestBare: false,
            flushInBody: false
          }
        ]
      } as History
    },
    {
      name: "equal write under a guess",
      history: {
        events: [
          {
            kind: "tick",
            events: [
              {
                kind: "start",
                body: [{ op: "guess", slot: 1, val: "new" }],
                after: [],
                form: "generator",
                gate: "promise",
                bare: false,
                ending: "resolve",
                nest: "before",
                nestSlot: 1,
                nestBare: false,
                flushInBody: false
              },
              { kind: "ambient", slot: 0, val: "new" }
            ]
          },
          {
            kind: "tick",
            events: [
              {
                kind: "start",
                body: [
                  { op: "plain", slot: 0, val: "s0" },
                  { op: "read", slot: 0, val: "new" }
                ],
                after: [],
                form: "generator",
                gate: "promise",
                bare: false,
                ending: "resolve",
                nest: "none",
                nestSlot: 0,
                nestBare: false,
                flushInBody: false
              },
              {
                kind: "start",
                body: [{ op: "guess", slot: 0, val: "new" }],
                after: [],
                form: "generator",
                gate: "throws",
                bare: false,
                ending: "resolve",
                nest: "none",
                nestSlot: 0,
                nestBare: false,
                flushInBody: false
              }
            ]
          },
          { kind: "end", pick: 0, alongside: null }
        ]
      } as History
    },
    {
      name: "netted tick under a guess",
      history: {
        events: [
          {
            kind: "tick",
            events: [
              {
                kind: "start",
                body: [{ op: "guess", slot: 0, val: "new" }],
                after: [],
                form: "generator",
                gate: "promise",
                bare: false,
                ending: "resolve",
                nest: "none",
                nestSlot: 0,
                nestBare: false,
                flushInBody: false
              },
              { kind: "outside", slot: 0, val: "s0" },
              { kind: "ambient", slot: 0, val: "new" }
            ]
          },
          {
            kind: "tick",
            events: [
              {
                kind: "start",
                body: [{ op: "plain", slot: 0, val: "new" }],
                after: [],
                form: "generator",
                gate: "promise",
                bare: false,
                ending: "resolve",
                nest: "none",
                nestSlot: 0,
                nestBare: false,
                flushInBody: false
              },
              { kind: "outside", slot: 0, val: "s0" }
            ]
          },
          { kind: "guard" }
        ]
      } as History
    }
  ],
  measured: STATES.filter(s => !declared.includes(s)),
  constructed
};

const shared = {
  histories,
  resolve,
  model: (plan: Plan) => model(plan),
  reached: (_plan: Plan, _trace: ReadonlyArray<Observation>, expected: Expected) => expected.states,
  driver,
  timeout: 60_000
};

// --- Calibrations: a wrong answer each check path must reject ----------------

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
const insert = (trace: ReadonlyArray<Observation>, cp: string, value: unknown) => [
  ...trace,
  { checkpoint: cp, value }
];
const setCell = (v: any, c: number, value: string) => {
  v.screen[c] = value;
  v.untracked[c] = value;
  v.frames = [v.screen];
  return v;
};
const prependFrame = (v: any, frame: string[]) => ({ ...v, frames: [frame, ...v.frames] });

const LIMITS =
  "A drain during the action() call (a bare yield, or a body that finishes in its first slice) is not judged before the flush, and a tick never holds such an action. " +
  "From a step that reaches a case no rule decides (a guess, or a write under a live hold, after an async body caught its rejection: D-7 against D-33/D-34; a guess equal to the shown value, on a memo with no guess, over an input only a plain write holds (today it is no guess, so the holds stay apart; counted as a guess it would merge them under D-34; #3347 rules only a node that carries a guess); an updater reading another writer's held plain write or unflushed write in its tick) the screen is not judged. " +
  "How often a reader runs is not judged. After the first broken step later screens are not compared, so a red law hides what the rest of its history would show. " +
  "Sync optimistic memos over plain signals only; no stores, async derives, refresh, latest or isPending. The gap check runs the dev build.";

oracleProperty({
  id: "optimistic-action/L1-flush",
  law: {
    statement:
      "For every history, a write shows only at the flush that carries it, to every channel, an untracked read inside the writing body included; after each flush an untracked read of every value equals the screen; and an updater's prev is the writer's own newest write to that node in its tick, else the node's live guess or committed value.",
    authority:
      "RULES-FUNDAMENTALS.md F-10 (\"Between set(x) and the flush that carries it, nothing shows the write: not the screen, … not an untracked read … Only the writer's own composition channels see it — an updater function's prev\"); F-1 and F-11 (a live guess is the screen's value for untracked reads).",
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L1),
  calibrations: [
    {
      name: "a guess is visible to an untracked read before its flush",
      law: L1,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "before flush",
          v => v.step === 0,
          v => ({ ...v, untracked: ["s0", "s1", "g0.0", "s1"] })
        )
    },
    {
      name: "a frame runs before the flush",
      law: L1,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "before flush",
          v => v.step === 0,
          v => ({ ...v, frames: [["s0", "s1", "g0.0", "s1"]] })
        )
    },
    {
      name: "an untracked read after the flush differs from the screen",
      law: L1,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 0,
          v => ({ ...v, untracked: ["s0", "s1", "s0", "s1"] })
        )
    },
    {
      name: "a body sees its own write through an untracked read",
      law: L1,
      history: { constructed: "write after the yield" },
      corrupt: t =>
        edit(
          t,
          "inside",
          v => v.step === 1,
          v => ({ ...v, untracked: ["s0", "p0.a0", "g0.0", "p0.a0"] })
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L2-guess",
  law: {
    statement:
      "For every optimistic memo with a guess from a live hold, the screen shows the newest such guess from its flush until that hold commits; then it shows source().",
    authority:
      'RULES-FUNDAMENTALS.md F-11; RULES-DERIVED.md D-33 ("An override\'s lifetime is that of the hold it was made over"), D-34 ("A newer hold\'s guess on a slot wins").',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L2),
  calibrations: [
    {
      name: "the guess never shows",
      law: L2,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 0,
          v => setCell(v, 2, "s0")
        )
    },
    {
      name: "a memo with no guess leaves its source",
      law: L2,
      history: { constructed: "two separate holds" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 3,
          v => {
            v.screen[2] = v.untracked[2] = "s1";
            v.frames = [v.screen];
            return v;
          }
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L3-ambient",
  law: {
    statement:
      "For every guess written outside every action, with no live hold on its slot and no action starting in its tick, nothing ever shows it.",
    authority:
      'SCENARIOS.md S-32 row 1″ ("a guess outside a hold does not exist"); RULES-DERIVED.md D-33 ("one written in a frame that commits with nothing held is as if it never happened"); RULES-FUNDAMENTALS.md F-11 ("a guess over the hold of the frame it is made in").',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L3),
  calibrations: [
    {
      name: "the ambient guess shows",
      law: L3,
      history: { constructed: "ambient guess" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 0,
          v => setCell(v, 2, "g0")
        )
    },
    {
      name: "the ambient guess shows for one frame",
      law: L3,
      history: { constructed: "ambient guess" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 0,
          v => prependFrame(v, ["s0", "s1", "g0", "s1"])
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L4-held",
  law: {
    statement:
      "For every plain write an action makes inside its transaction, the screen shows it only when that action's hold commits, in the same frame as the hold's reverts, and the newest write to each slot is the one that lands; a write equal to the committed value on a slot nothing holds, or a tick whose writes net back to it, is no proposal. A write after an async generator catches a rejected yield runs outside the transaction: a fresh one commits on its own, in a frame of its own, unless the action already holds that signal, when it rejoins the hold.",
    authority:
      'RULES-FUNDAMENTALS.md F-2 ("An action is the explicit form: its writes are held until its body has returned"); RULES-DERIVED.md D-7 ("A write to a fresh signal between an await and the next yield escapes and commits ambiently … a signal the action already holds rejoins it"), D-8 ("a second write is still last-write-wins"; "A tick whose writes net to the slot\'s committed value made no proposal"); SCENARIOS.md S-32 row 3.',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L4),
  calibrations: [
    {
      name: "the held write leaks",
      law: L4,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 0,
          v => setCell(v, 1, "p0.1")
        )
    },
    {
      name: "the commit takes two frames",
      law: L4,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 1,
          v => prependFrame(v, ["s0", "p0.1", "g0.0", "p0.1"])
        )
    },
    {
      name: "the first writer's value lands",
      law: L4,
      history: { constructed: "newest write wins" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 2,
          v => setCell(setCell(v, 0, "p0.0.0"), 2, "p0.0.0")
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L5-merge",
  law: {
    statement:
      "For every write that touches a slot a live hold owns (the same memo guessed, the same signal written, an outside write to a held signal or to the input of a live guess, an ambient guess on a held slot), and every guess an action writes after reading another hold's live guess in its body or its setter, the write merges into that hold and lands when it commits.",
    authority:
      'RULES-DERIVED.md D-8 ("a further write to that slot … is a second suggestion for the same slot, and the two cannot finish at different times"), D-33 ("same-slot writes from two holds entangle … A change that would alter what a guess sits on merges with that guess\'s hold, whatever kind of write caused it"; "a guess an action writes after reading another hold\'s live guess — in its body or its setter — derives from that guess, and the two holds entangle"), D-34 ("the frame that changed the input is held with the guess\'s hold until it commits, whether a plain write or another hold\'s guess changed it").',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L5),
  calibrations: [
    {
      name: "the outside write skips the hold",
      law: L5,
      history: { constructed: "outside write to a held signal" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 1,
          v => setCell(setCell(v, 0, "p1"), 2, "p1")
        )
    },
    {
      name: "the outside write shows for one frame",
      law: L5,
      history: { constructed: "outside write to a held signal" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 1,
          v => prependFrame(v, ["p1", "s1", "p1", "s1"])
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L6-failure",
  law: {
    statement:
      "For every action that fails, its promise rejects, its guesses revert and its plain writes still commit with its hold.",
    authority:
      'action JSDoc (src/core/action.ts: "Guesses always revert when the action settles, whether it succeeded or failed; what stays is the source of truth the action writes"); tests/action.test.ts "should complete the transition when an async generator throws".',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L6),
  calibrations: [
    {
      name: "the failed action resolves",
      law: L6,
      history: { constructed: "failed action" },
      corrupt: t =>
        edit(
          t,
          "outcome",
          v => v.step === 1,
          v => ({ ...v, outcome: { resolved: "done 0" } })
        )
    },
    {
      name: "the failed action's write is dropped",
      law: L6,
      history: { constructed: "failed action" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 1,
          v => setCell(setCell(v, 1, "s1"), 3, "s1")
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L7-no-throw",
  law: {
    statement:
      "For every history, every setter returns the value it wrote, every action call and flush returns, no warning is printed and no diagnostic is emitted, and an action's promise resolves with its body's return value, rejecting only when its body fails.",
    authority:
      "createOptimistic, createSignal and action JSDoc (src/signals.ts, src/core/action.ts): each call returns its value, or a Promise that resolves with the generator's return value, or rejects if it throws; documentation/solid-2.0/08-dev-diagnostics.md lists the diagnostics.",
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L7),
  calibrations: [
    {
      name: "a warning is printed",
      law: L7,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "warnings",
          () => true,
          () => ["a warning"]
        )
    },
    {
      name: "the scheduler throws in a microtask",
      law: L7,
      history: { constructed: "guess beside a held write" },
      corrupt: t => insert(t, "error", { step: "microtask", message: "boom" })
    },
    {
      name: "an action that should resolve rejects",
      law: L7,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "outcome",
          v => v.step === 1,
          v => ({ ...v, outcome: "rejected" })
        )
    },
    {
      name: "an ordinary step emits a diagnostic",
      law: L7,
      history: { constructed: "guess beside a held write" },
      corrupt: t => insert(t, "diagnostic", { step: 0, code: "X", kind: "write", severity: "info" })
    },
    {
      name: "a setter returns another value",
      law: L7,
      history: { constructed: "guess beside a held write" },
      corrupt: t =>
        edit(
          t,
          "returns",
          v => v.step === 0,
          v => ({ ...v, values: ["wrong", "wrong"] })
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L8-tick",
  law: {
    statement:
      "For every tick (the writes between two flushes) that joins a hold, because an action starts in it, because one of its plain writes goes to a signal a live hold has a staged, unrevealed write to, or because one of its plain writes changes the input of a live guess, every write of the tick is part of that hold, and so is every action started in the tick or called from its body; nothing of the merged hold lands until all of it has ended.",
    authority:
      'RULES-DERIVED.md D-8 ("While a hold has a proposal for a slot (a staged, unrevealed value), a further write to that slot … the writer\'s tick joins the hold and reveals with it"), D-4 ("The synchronous work one flush settles is one frame … Membership in a hold is the tick\'s … The tick is defined by the flush"), D-34 ("the frame that changed the input is held with the guess\'s hold until it commits"), D-7 ("Ambient writes made earlier in the same tick as the action\'s start are the action\'s").',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L8),
  calibrations: [
    {
      name: "the first action of a tick lands alone",
      law: L8,
      history: { constructed: "two actions in one tick" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 1,
          v => setCell(setCell(v, 0, "p0.0.0"), 2, "p0.0.0")
        )
    },
    {
      name: "the first action of a tick shows for one frame",
      law: L8,
      history: { constructed: "two actions in one tick" },
      corrupt: t =>
        edit(
          t,
          "after flush",
          v => v.step === 1,
          v => prependFrame(v, ["p0.0.0", "s1", "p0.0.0", "s1"])
        )
    }
  ]
});

oracleProperty({
  id: "optimistic-action/L9-dev-guards",
  law: {
    statement:
      "For every action called inside a computation in a dev build, the call throws ACTION_CALLED_IN_OWNED_SCOPE and emits that diagnostic as a write error with its documented message and the owner it occurred in; for every flush() inside an action body, a dev build throws FLUSH_IN_ACTION and a production build returns; either way the body's writes stay held and no frame runs.",
    authority:
      'RULES-DERIVED.md D-7 ("flush() inside a body does not reveal the hold. The writes stay held until the body settles. Dev throws FLUSH_IN_ACTION. Production skips the drain"); documentation/solid-2.0/08-dev-diagnostics.md (ACTION_CALLED_IN_OWNED_SCOPE, error, write: "action() invoked from a component body or computation"; its Message; the payload table: ownerId "ID of the reactive owner where the diagnostic occurred", ownerName "Debug name of the owner"); tests/action.test.ts "throws synchronously when called inside a computation".',
    limits: LIMITS
  },
  owns: [
    "src/core/guesses.ts#optimisticWrite",
    "src/core/guesses.ts#applyGuesses",
    "src/core/guesses.ts#applyGuessesAt",
    "src/core/action.ts#action"
  ],
  ...shared,
  check: checkFor(L9),
  calibrations: [
    {
      name: "flush() in a body neither throws nor returns as documented",
      law: L9,
      history: { constructed: "flush inside a body" },
      corrupt: t =>
        edit(
          t,
          "guard",
          v => v.step === 0,
          v => ({ ...v, message: "something else" })
        )
    },
    {
      name: "flush() in a body reveals a frame",
      law: L9,
      history: { constructed: "flush inside a body" },
      corrupt: t =>
        edit(
          t,
          "before flush",
          v => v.step === 0,
          v => ({ ...v, frames: [["s0", "p0.1", "g0.0", "p0.1"]] })
        )
    },
    ...(__DEV__
      ? [
          {
            name: "the computation guard stays silent",
            law: L9,
            history: { constructed: "action inside a computation" },
            corrupt: (t: ReadonlyArray<Observation>) =>
              edit(
                t,
                "guard",
                () => true,
                v => ({ ...v, message: "action() returned" })
              )
          },
          {
            name: "the computation guard emits no diagnostic",
            law: L9,
            history: { constructed: "action inside a computation" },
            corrupt: (t: ReadonlyArray<Observation>) => t.filter(x => x.checkpoint !== "diagnostic")
          },
          {
            name: "the computation guard's diagnostic names no owner",
            law: L9,
            history: { constructed: "action inside a computation" },
            corrupt: (t: ReadonlyArray<Observation>) =>
              edit(
                t,
                "diagnostic",
                () => true,
                v => ({ ...v, ownerName: undefined, ownerId: "undefined" })
              )
          },
          {
            name: "the computation guard's diagnostic has another message",
            law: L9,
            history: { constructed: "action inside a computation" },
            corrupt: (t: ReadonlyArray<Observation>) =>
              edit(
                t,
                "diagnostic",
                () => true,
                v => ({ ...v, message: undefined })
              )
          }
        ]
      : [])
  ]
});
