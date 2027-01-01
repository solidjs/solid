// COUNTERFACTUAL to S-12 / D-10: plain writes scheduled screen-first, like guesses.
// Each shape is a pinned test of the repository. "contract" asserts the pinned screens (engine default).
// "screen-first" RECORDS what the counterfactual shows; those expectations are not contract and are not
// proposed here. Nothing in the repository's pins is changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, tick } from "./h.mjs";

const modes = [["contract", false], ["screen-first", true]];
const run = (name, body, expected) => { for (const [mode, screenFirst] of modes) test(`${name} [${mode}]`, async () => {
  const t = setup({ screenFirst }); const frames = [];
  const snap = label => frames.push(`${label}: ${t.screen()}`);
  await body(t, snap);
  frames.push("asked: " + t.asked.join(","));
  assert.deepEqual(frames, expected[mode]);
}); };

// tests/held-conditional-memo.test.ts, A30 / #3410 (S-12 memo arm)
run("#3410 conditional memo whose held pass trimmed an input", async (t, snap) => {
  const [count, setCount] = t.createSignal(0), [fixed, setFixed] = t.createSignal(false);
  t.createRoot(() => {
    const selected = t.createMemo(() => (fixed() ? 2 : count()));
    const details = t.createMemo(() => t.ask("details" + selected(), selected()));
    t.show(() => `Fixed ${fixed()}`); t.show(() => `Count ${count()}`); t.show(() => `Selected ${selected()}`); t.show(() => `Details ${details()}`);
  });
  await t.answer(); t.asked.length = 0;
  await t.step(() => setFixed(true)); snap("setFixed");
  await t.step(() => setCount(1)); snap("setCount");
  await t.answer("details2"); snap("details2 lands");
  await t.answer(); snap("all land");
}, {
  contract: ["setFixed: Fixed false | Count 0 | Selected 0 | Details 0", "setCount: Fixed false | Count 0 | Selected 0 | Details 0",
    "details2 lands: Fixed true | Count 1 | Selected 2 | Details 2", "all land: Fixed true | Count 1 | Selected 2 | Details 2", "asked: details2"],
  "screen-first": ["setFixed: Fixed false | Count 0 | Selected 0 | Details 0", "setCount: Fixed false | Count 0 | Selected 0 | Details 0",
    "details2 lands: Fixed true | Count 1 | Selected 2 | Details 2", "all land: Fixed true | Count 1 | Selected 2 | Details 2", "asked: details2,details1"],
});

// docs/SCENARIOS.md S-12: the same memo, the request beside it instead of beneath it
run("S-12 memo arm", async (t, snap) => {
  const [count, setCount] = t.createSignal(0), [fixed, setFixed] = t.createSignal(false);
  t.createRoot(() => {
    const slow = t.createMemo(() => t.ask("slow" + fixed(), fixed() ? 1 : 0));
    const selected = t.createMemo(() => (fixed() ? 2 : count()));
    t.show(() => `${fixed()} ${count()} ${selected()} ${slow()}`);
  });
  await t.answer(); t.asked.length = 0;
  await t.step(() => setFixed(true)); snap("setFixed");
  await t.step(() => setCount(1)); snap("setCount");
  await t.answer(); snap("slow lands");
}, {
  contract: ["setFixed: false 0 0 0", "setCount: false 0 0 0", "slow lands: true 1 2 1", "asked: slowtrue"],
  "screen-first": ["setFixed: false 0 0 0", "setCount: false 1 1 0", "slow lands: true 1 2 1", "asked: slowtrue"],
});

// tests/held-frame-dependencies.test.ts (#3461): the held pass computed the same value
run("#3461 memo whose held pass computed the same value", async (t, snap) => {
  const [a, setA] = t.createSignal(1), [b, setB] = t.createSignal(0);
  t.createRoot(() => {
    const slow = t.createMemo(() => t.ask("slow" + b(), b()));
    const selected = t.createMemo(() => (b() ? b() : a()));
    t.show(() => `A ${a()}`); t.show(() => `B ${b()}`); t.show(() => `Loaded ${slow()}`); t.show(() => `Selected ${selected()}`);
  });
  await t.answer(); t.asked.length = 0;
  await t.step(() => setB(1)); snap("setB");
  await t.step(() => setA(2)); snap("setA");
  await t.answer(); snap("slow lands");
}, {
  contract: ["setB: A 1 | B 0 | Loaded 0 | Selected 1", "setA: A 1 | B 0 | Loaded 0 | Selected 1", "slow lands: A 2 | B 1 | Loaded 1 | Selected 1", "asked: slow1"],
  "screen-first": ["setB: A 1 | B 0 | Loaded 0 | Selected 1", "setA: A 2 | B 0 | Loaded 0 | Selected 2", "slow lands: A 2 | B 1 | Loaded 1 | Selected 1", "asked: slow1"],
});

// #3443: two requests feed one sum, written one after the other
run("#3443 sum of two requests", async (t, snap) => {
  const [a, setA] = t.createSignal(0), [b, setB] = t.createSignal(0);
  t.createRoot(() => {
    const A = t.createMemo(() => t.ask("a" + a(), a())), B = t.createMemo(() => t.ask("b" + b(), b()));
    const sum = t.createMemo(() => A() + B());
    t.show(() => `A ${A()}`); t.show(() => `B ${B()}`); t.show(() => `Sum ${sum()}`);
  });
  await t.answer(); t.asked.length = 0;
  await t.step(() => setA(1)); await t.step(() => setB(1)); snap("both written");
  await t.answer("a1"); snap("a lands");
  await t.answer("b1"); snap("b lands");
}, {
  contract: ["both written: A 0 | B 0 | Sum 0", "a lands: A 0 | B 0 | Sum 0", "b lands: A 1 | B 1 | Sum 2", "asked: a1,b1"],
  "screen-first": ["both written: A 0 | B 0 | Sum 0", "a lands: A 0 | B 0 | Sum 0", "b lands: A 1 | B 1 | Sum 2", "asked: a1,b1"],
});

// a write with nothing of its own to wait for, whose only reader is another change's unfinished content
run("plain write read only by content another change is building (limitation 5 shape)", async (t, snap) => {
  const [page, setPage] = t.createSignal(1), [label, setLabel] = t.createSignal("x");
  t.createRoot(() => {
    const content = t.keyed(page, k => { const d = t.Detail("page" + k); const l = t.text(() => label()); return { render: () => `${k}:${l.render()}${d.render()}` }; }, "content");
    t.slot(() => content()); t.show(() => `label ${label()}`);
  });
  await t.answer(); t.asked.length = 0;
  await t.step(() => setPage(2)); snap("setPage");
  await t.step(() => setLabel("y")); snap("setLabel");
  await t.answer(); snap("page lands");
}, {
  contract: ["setPage: 1:x[datapage1] | label x", "setLabel: 1:x[datapage1] | label x", "page lands: 2:y[datapage2] | label y", "asked: page2"],
  "screen-first": ["setPage: 1:x[datapage1] | label x", "setLabel: 1:y[datapage1] | label y", "page lands: 2:y[datapage2] | label y", "asked: page2"],
});
