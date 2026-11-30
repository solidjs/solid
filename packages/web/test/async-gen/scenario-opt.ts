/**
 * The generator's optimistic scenarios: the same small apps as `scenarioArb`,
 * with optimistic signals (`createOptimistic(v)`), optimistic memos
 * (`createOptimistic(fn)`), guesses written inside and outside actions,
 * actions that write before and after their await, and `refresh()`.
 * A separate arbitrary, so `scenarioArb`'s cases keep their indices.
 */
import fc from "fast-check";
import {
  memoArb,
  treeArb,
  type MemoDef,
  type Scenario,
  type SrcRef,
  type Step,
  type Write
} from "./scenario.js";

const VALUES = 4;
const value = fc.nat(VALUES - 1);

function stepArb(truths: number[], sources: SrcRef[], memos: number): fc.Arbitrary<Step> {
  const guess = fc.record({ o: fc.constantFrom(...sources), v: value }) as fc.Arbitrary<Write>;
  const write: fc.Arbitrary<Write> = truths.length
    ? fc.oneof(
        { weight: 2, arbitrary: guess },
        { weight: 1, arbitrary: fc.record({ s: fc.constantFrom(...truths), v: value }) }
      )
    : guess;
  const refresh = memos ? fc.array(fc.nat(memos - 1), { maxLength: 1 }) : fc.constant([]);
  const steps: fc.WeightedArbitrary<Step>[] = [
    { weight: 4, arbitrary: fc.record({ t: fc.constant("settle" as const), pick: fc.nat(7) }) },
    {
      weight: 3,
      arbitrary: fc
        .record({
          t: fc.constant("action" as const),
          before: fc.array(write, { minLength: 1, maxLength: 2 }),
          after: fc.array(write, { maxLength: 1 }),
          refresh,
          sync: fc.nat(7)
        })
        .map(({ sync, ...a }) => (sync === 0 ? { ...a, sync: true as const } : a))
    },
    {
      weight: 1,
      arbitrary: fc.record({
        t: fc.constant("guess" as const),
        o: fc.constantFrom(...sources),
        v: value
      })
    },
    { weight: 1, arbitrary: fc.constant({ t: "flush" as const }) },
    { weight: 1, arbitrary: fc.constant({ t: "micro" as const }) },
    { weight: 2, arbitrary: fc.constant({ t: "task" as const }) }
  ];
  if (truths.length)
    steps.push({
      weight: 3,
      arbitrary: fc.record({
        t: fc.constant("write" as const),
        s: fc.constantFrom(...truths),
        v: value
      })
    });
  if (memos)
    steps.push({
      weight: 1,
      arbitrary: fc.record({ t: fc.constant("refresh" as const), m: fc.nat(memos - 1) })
    });
  return fc.oneof(...steps);
}

const guessesMemo = (w: Write): boolean => "o" in w && w.o.k === "m";
/** A guess before its memo's first answer is refused (S-56): a scenario that
 * guesses a memo starts with everything loaded. The steps after are the ones
 * generated, so a case keeps its index. `PRIME=0` leaves it as generated. */
function primed(sc: Scenario): Scenario {
  if (
    process.env.PRIME === "0" ||
    !sc.steps.some(
      st =>
        (st.t === "guess" && st.o.k === "m") ||
        (st.t === "action" &&
          "before" in st &&
          [...st.before, ...(st.after ?? [])].some(guessesMemo))
    )
  )
    return sc;
  const load: Step[] = [];
  for (let i = 0; i <= sc.memos.length * 2; i++) load.push({ t: "settle", pick: 0 }, { t: "task" });
  return { ...sc, steps: [...load, ...sc.steps] };
}

export function optScenarioArb(): fc.Arbitrary<Scenario> {
  return fc.integer({ min: 1, max: 2 }).chain(ns =>
    fc.integer({ min: 0, max: 3 }).chain(nm =>
      fc
        .record({
          signals: fc.array(value, { minLength: ns, maxLength: ns }),
          // Which signals and memos are optimistic (one in three, one in four).
          optS: fc.array(fc.nat(2), { minLength: ns, maxLength: ns }),
          optM: fc.array(fc.nat(3), { minLength: nm, maxLength: nm }),
          memos: fc.tuple(...Array.from({ length: nm }, (_, i) => memoArb(ns, i))) as fc.Arbitrary<
            MemoDef[]
          >,
          tree: treeArb(ns, nm)
        })
        .chain(({ signals, optS, optM, memos, tree }) => {
          let optimistic = optS.flatMap((k, i) => (k === 0 ? [i] : []));
          // With two signals one stays a plain one, so truth still changes.
          if (optimistic.length === 2) optimistic = [1];
          const ms = memos.map((m, i) => (optM[i] === 0 ? { ...m, optimistic: true as const } : m));
          // Every scenario has something to guess.
          if (!optimistic.length && !ms.some(m => m.optimistic))
            if (ms.length) ms[ms.length - 1] = { ...ms[ms.length - 1], optimistic: true };
            else optimistic = [ns - 1];
          const truths = signals.flatMap((_, i) => (optimistic.includes(i) ? [] : [i]));
          const sources: SrcRef[] = [
            ...optimistic.map(i => ({ k: "s" as const, i })),
            ...ms.flatMap((m, i) => (m.optimistic ? [{ k: "m" as const, i }] : []))
          ];
          return fc
            .array(stepArb(truths, sources, nm), { minLength: 1, maxLength: 12 })
            .map(steps => primed({ signals, memos: ms, tree, steps, optimistic }));
        })
    )
  );
}
