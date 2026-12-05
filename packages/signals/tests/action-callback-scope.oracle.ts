/**
 * This oracle owns the scope an action's body runs in when the action is
 * called from a scope the dev build checks: an effect callback, where
 * creating a root is an error, and an async computation's continuation after
 * an `await`, where a first read is blamed on that computation. It owns
 * `action` (`src/core/action.ts`); the transactions it opens belong to
 * `optimistic-action.oracle.ts`.
 *
 * ```ts
 * createEffect(() => s(), () => { act(); createRoot(...) }) // act's body: createRoot works; after it: PRIMITIVE_IN_EFFECT_CALLBACK
 * createMemo(async () => { a(); await p; act(); return b() }) // act's body reads c: no warning; b(): UNTRACKED_READ_AFTER_AWAIT
 * ```
 *
 * Why may the body create a root when its caller may not? Because an action
 * body is an imperative scope of its own: a root it creates (`until`,
 * `resolve`) is deliberate, and its reads are its own, not the post-await
 * reads of the continuation that called it. The caller's scope is back as
 * it was once each step returns, whether the body returned, threw or yielded.
 *
 * L12: in a dev build, an action body called from an effect callback or a
 * post-await continuation creates a root without `PRIMITIVE_IN_EFFECT_CALLBACK`
 * and reads without `UNTRACKED_READ_AFTER_AWAIT`, in its first slice and
 * after a resume; once the call returns, the effect callback still throws
 * `PRIMITIVE_IN_EFFECT_CALLBACK` for a root, and a first read after an
 * `await` still warns `UNTRACKED_READ_AFTER_AWAIT`, in the calling
 * continuation and in a later async computation; a production build checks
 * neither (the dev diagnostics table; the comment on `action`'s step).
 *
 * The model is a table of the cases. Limits: one call per history; only
 * `createRoot` stands for the primitives the check covers; V8 only, as the
 * post-await check is; whether a read in the body of an action called from
 * an effect callback warns `STRICT_READ_UNTRACKED` is undecided and not judged.
 */
import { oracleProperty, pass, violation, type Observation, type Verdict } from "@tanstack/oracles";
import {
  action,
  createEffect,
  createMemo,
  createRoot,
  createSignal,
  flush,
  OBSERVE,
  resetErrorHalt
} from "../src/index.js";

type History = {
  from: "effect" | "continuation";
  body: "returns" | "throws" | "yields";
  read: boolean;
};

const enumerated: History[] = [];
for (const from of ["effect", "continuation"] as const)
  for (const body of ["returns", "throws", "yields"] as const)
    for (const read of [false, true]) enumerated.push({ from, body, read });

const settle = async () => {
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) await Promise.resolve();
    flush();
  }
};

const ROOT_ERROR = "[PRIMITIVE_IN_EFFECT_CALLBACK]";
const tryRoot = () => {
  try {
    createRoot(d => d)();
    return "root";
  } catch (e) {
    const m = String((e as Error)?.message ?? e);
    return m.startsWith(ROOT_ERROR) ? ROOT_ERROR : m;
  }
};

type Expected = { results: Record<string, string>; diagnostics: string[]; outcome: string };

function model(h: History): Expected {
  const results: Record<string, string> = { body: "root" };
  if (h.body === "yields") results.resumed = "root";
  if (h.from === "effect") results.after = __DEV__ ? ROOT_ERROR : "root";
  const diagnostics: string[] = [];
  if (__DEV__) {
    if (h.from === "effect") diagnostics.push("PRIMITIVE_IN_EFFECT_CALLBACK");
    // The caller's own first read after the await, then a later computation's.
    if (h.from === "continuation") diagnostics.push("UNTRACKED_READ_AFTER_AWAIT afterCall");
    diagnostics.push("UNTRACKED_READ_AFTER_AWAIT later");
  }
  return { results, diagnostics, outcome: h.body === "throws" ? "rejected" : "resolved" };
}

async function driver(h: History, observe: (checkpoint: string, value: unknown) => void) {
  const warnings: string[] = [];
  const { warn, error } = console;
  const diagnostics: string[] = [];
  const unsubscribe =
    OBSERVE?.diagnostics.subscribe(
      e =>
        // Whether the body of an action called from an effect callback is that callback for the strict-read check is undecided.
        void (
          !(e.code === "STRICT_READ_UNTRACKED" && e.nodeName === "bodyRead") &&
          diagnostics.push(e.nodeName ? `${e.code} ${e.nodeName}` : e.code)
        )
    ) ?? (() => {});
  const results: Record<string, string> = {};
  let outcome = "pending";
  const disposers: (() => void)[] = [];
  try {
    console.warn = console.error = (...args: unknown[]) =>
      void warnings.push(args.map(String).join(" "));
    resetErrorHalt();
    const [bodyRead] = createSignal(0, { name: "bodyRead" });
    const [afterCall] = createSignal(0, { name: "afterCall" });
    const [laterRead] = createSignal(0, { name: "later" });
    const act = action(function* () {
      results.body = tryRoot();
      if (h.read) bodyRead();
      if (h.body === "throws") throw new Error("body threw");
      if (h.body === "yields") {
        yield Promise.resolve();
        results.resumed = tryRoot();
        if (h.read) bodyRead();
      }
    });
    const call = () =>
      void act().then(
        () => void (outcome = "resolved"),
        () => void (outcome = "rejected")
      );
    if (h.from === "effect") {
      const [s, setS] = createSignal(0);
      disposers.push(
        createRoot(d => {
          createEffect(
            () => s(),
            v => {
              if (!v) return;
              call();
              results.after = tryRoot();
            }
          );
          return d;
        })
      );
      flush();
      setS(1);
      flush();
    } else {
      let open!: () => void;
      disposers.push(
        createRoot(d => {
          const m = createMemo(async () => {
            await new Promise<void>(r => (open = r));
            call();
            return afterCall();
          });
          createEffect(m, () => {});
          return d;
        })
      );
      flush();
      open();
    }
    await settle();
    // A later async computation: its first read after an await is still blamed.
    let release!: () => void;
    disposers.push(
      createRoot(d => {
        const m = createMemo(async () => {
          await new Promise<void>(r => (release = r));
          return laterRead();
        });
        createEffect(m, () => {});
        return d;
      })
    );
    flush();
    release();
    await settle();
  } catch (e) {
    observe("error", { message: String((e as Error)?.message ?? e) });
  } finally {
    for (const d of disposers) d();
    unsubscribe();
    console.warn = warn;
    console.error = error;
    observe("results", results);
    observe("outcome", outcome);
    observe("diagnostics", diagnostics);
    observe(
      "warnings",
      warnings.filter(m => !m.startsWith("[") || !/^\[[A-Z_]+\]/.test(m))
    );
  }
}

const LAW = "action-callback-scope/L12-callback-scope";
const o = (x: Observation) => x.value as any;
const sorted = (v: unknown): unknown =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
    : v;
const same = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));

function check(_h: History, trace: ReadonlyArray<Observation>, expected: Expected): Verdict {
  const get = (cp: string) => trace.find(x => x.checkpoint === cp);
  const err = get("error");
  if (err)
    return violation("error", "a call threw outside the body", LAW, {
      actual: o(err),
      expected: "no throw"
    });
  const results = o(get("results")!);
  if (!same(results, expected.results))
    return violation("results", "a root's outcome differs", LAW, {
      actual: results,
      expected: expected.results
    });
  const outcome = o(get("outcome")!);
  if (outcome !== expected.outcome)
    return violation("outcome", "the action's promise settled differently", LAW, {
      actual: outcome,
      expected: expected.outcome
    });
  const diagnostics = o(get("diagnostics")!);
  if (!same(diagnostics, expected.diagnostics))
    return violation("diagnostics", "the diagnostics differ", LAW, {
      actual: diagnostics,
      expected: expected.diagnostics
    });
  const warnings = o(get("warnings")!);
  if (warnings.length !== 0)
    return violation("warnings", "a warning appeared", LAW, { actual: warnings, expected: [] });
  return pass;
}

const replace = (trace: ReadonlyArray<Observation>, cp: string, change: (v: any) => any) =>
  trace.map(x =>
    x.checkpoint === cp ? { checkpoint: cp, value: change(structuredClone(o(x))) } : x
  );
const nameOf = (h: History) => `${h.from}, body ${h.body}${h.read ? ", reads" : ""}`;

oracleProperty({
  id: LAW,
  law: {
    statement:
      "For every action called from an effect callback or from an async computation's continuation after an await, in a dev build its body creates a root and reads, in its first slice and after a resume, with no PRIMITIVE_IN_EFFECT_CALLBACK and no UNTRACKED_READ_AFTER_AWAIT; once the call returns, a root created in the effect callback throws PRIMITIVE_IN_EFFECT_CALLBACK and a first read after an await warns UNTRACKED_READ_AFTER_AWAIT, in the calling continuation and in a later async computation, whether the body returned, threw or yielded; a production build reports neither.",
    authority:
      'documentation/solid-2.0/08-dev-diagnostics.md (PRIMITIVE_IN_EFFECT_CALLBACK: "Memo, effect, or root created inside an effect callback … (throws)"; UNTRACKED_READ_AFTER_AWAIT: "Async computation first read a signal/memo/store key after an `await`"); src/core/action.ts, `action`\'s step ("the body\'s reads are imperative, not post-await reads of the continuation that invoked the action; and it is an imperative scope of its own, not the effect callback it may have been called from — a root created in it (`until`, `resolve`) is deliberate"); core.ts `callbackDepth` ("> 0 while user code that is imperative by construction runs (effect callback, action slice)").',
    limits:
      "One call per history; createRoot stands for every primitive the effect-callback check covers; the post-await check runs on V8 engines only. Whether a read in the body of an action called from an effect callback warns STRICT_READ_UNTRACKED is undecided (the table names effect callbacks; the step's comment calls the body an imperative scope of its own) and is not judged."
  },
  owns: ["src/core/action.ts#action"],
  histories: { enumerated },
  label: nameOf,
  model: (h: History) => model(h),
  driver,
  check,
  timeout: 30_000,
  calibrations: [
    {
      name: "the body cannot create a root",
      law: LAW,
      history: { enumerated: 0 },
      corrupt: t => replace(t, "results", v => ({ ...v, body: ROOT_ERROR }))
    },
    ...(__DEV__
      ? [
          {
            name: "the effect callback's check is off after the call",
            law: LAW,
            history: { enumerated: 2 },
            corrupt: t => replace(t, "results", v => ({ ...v, after: "root" }))
          },
          {
            name: "the body's read is blamed on its caller",
            law: LAW,
            history: { enumerated: 7 },
            corrupt: t =>
              replace(t, "diagnostics", v => ["UNTRACKED_READ_AFTER_AWAIT bodyRead", ...v])
          },
          {
            name: "a later computation's post-await read is not blamed",
            law: LAW,
            history: { enumerated: 3 },
            corrupt: t =>
              replace(t, "diagnostics", v => v.filter((d: string) => !d.endsWith("later")))
          }
        ]
      : [
          {
            name: "a production build reports a diagnostic",
            law: LAW,
            history: { enumerated: 0 },
            corrupt: (t: ReadonlyArray<Observation>) =>
              replace(t, "diagnostics", () => ["PRIMITIVE_IN_EFFECT_CALLBACK"])
          }
        ])
  ]
});
