// examples/sierpinski/ as an acceptance test (round 11). The number propagates through a chain of requests, one per
// level of triangles; the scale animates on every frame; each dot decorates its number on hover.
//  - the animation shows on every frame while the number propagates,
//  - hover decorates the number that is on screen at once,
//  - neither sends a request again or delays the propagation,
//  - the new number shows on every dot at the same time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./h.mjs";

function app(t, depth) {
  const [elapsed, setElapsed] = t.createSignal(0, "elapsed"), [seconds, setSeconds] = t.createSignal(0, "seconds");
  const dots = [], screen = { scale: "", dots: [] }; let level = 0;
  const Triangle = (children, d, path) => {
    if (d === 0) {
      const i = dots.length; const [hover, setHover] = t.createSignal(false, "hover" + i);
      dots.push(setHover);
      t.createRenderEffect(() => (hover() ? "**" + children() + "**" : children()), v => { screen.dots[i] = String(v); screen.paints++; }, "dot" + i);
      return;
    }
    const slow = t.createMemo(() => { const s = children(); return t.ask(`L${depth - d}${path}:${s}`, s); }, "slow" + path);
    for (const k of [0, 1, 2]) Triangle(slow, d - 1, path + k);
  };
  t.createRoot(() => {
    const scale = t.createMemo(() => { const e = (elapsed() / 1000) % 10; return 1 + (e > 5 ? 10 - e : e) / 10; }, "scale");
    t.createRenderEffect(scale, v => { screen.scale = v.toFixed(3); }, "container");
    Triangle(seconds, depth, "");
  });
  screen.paints = 0;
  return { setElapsed, setSeconds, dots, screen };
}
const all = (screen, v) => screen.dots.every(d => d === v);

test("sierpinski: animation and hover pass through while the number propagates", async () => {
  const t = setup(); const depth = 3;
  const a = app(t, depth);
  for (let l = 0; l < depth; l++) await t.answer(k => k.startsWith("L" + l));
  assert.equal(a.screen.dots.length, 27); assert.ok(all(a.screen, "0"));
  t.asked.length = 0; a.screen.paints = 0;

  await t.step(() => a.setSeconds(1));
  assert.deepEqual(t.asked, ["L0:1"]);
  let frame = 0, evals = t.stats.evals;
  const animate = async () => { const before = a.screen.scale; await t.step(() => a.setElapsed(++frame * 400)); assert.notEqual(a.screen.scale, before, "frame " + frame + " shows"); };
  await animate();
  assert.equal(t.stats.evals - evals, 2, "a frame evaluates the scale and its effect, nothing of the pending number");

  // hover while level 0 is out
  await t.step(() => a.dots[4](true));
  assert.equal(a.screen.dots[4], "**0**", "hover decorates the number on screen at once");
  assert.deepEqual(t.asked, ["L0:1"], "and sends nothing again");
  await animate();

  // the number moves one level down; still nothing of it on screen
  await t.answer("L0:1");
  assert.deepEqual(t.asked, ["L0:1", "L1" + "0:1", "L1" + "1:1", "L1" + "2:1"]);
  assert.ok(a.screen.dots.every((d, i) => d === (i === 4 ? "**0**" : "0")));
  await animate();
  await t.step(() => a.dots[20](true)); await t.step(() => a.dots[4](false));
  assert.equal(a.screen.dots[20], "**0**"); assert.equal(a.screen.dots[4], "0");
  const askedBefore = t.asked.length;
  await t.answer("L10:1"); await animate(); await t.answer("L12:1"); await t.answer("L11:1");
  assert.equal(t.asked.length, askedBefore + 9, "each level is asked once");
  assert.ok(a.screen.dots.every((d, i) => d === (i === 20 ? "**0**" : "0")), "no dot shows the new number before all can");
  await animate();
  await t.step(() => a.dots[13](true));
  assert.equal(a.screen.dots[13], "**0**");

  // the last level answers in any order: every dot shows 1 in the same frame
  const keys = t.open().slice();
  for (let i = 0; i < keys.length - 1; i++) { await t.answer(keys[(i * 5) % keys.length === 0 ? i : i]); assert.ok(!a.screen.dots.some(d => d.includes("1")), "still whole"); }
  await t.answer();
  assert.ok(a.screen.dots.every((d, i) => d === (i === 20 || i === 13 ? "**1**" : "1")), "all dots show the new number together, hover kept");
  assert.equal(t.asked.length, 1 + 3 + 9, "13 requests for one number: nothing was restarted");
  assert.equal(t.stats.merges, 0, "no change joined another");
  assert.equal(t.debug.owed() + t.debug.open(), 0);
  await t.step(() => a.dots[13](false)); assert.equal(a.screen.dots[13], "1");
});

test("sierpinski: the next number arrives while the last one is still propagating", async () => {
  const t = setup(); const depth = 2;
  const a = app(t, depth);
  for (let l = 0; l < depth; l++) await t.answer(k => k.startsWith("L" + l));
  t.asked.length = 0;
  await t.step(() => a.setSeconds(1));
  await t.answer("L0:1");
  await t.step(() => a.dots[2](true));
  await t.step(() => a.setSeconds(2));
  await t.step(() => a.setElapsed(700));
  assert.equal(a.screen.scale, "1.070");
  assert.equal(a.screen.dots[2], "**0**");
  for (let i = 0; i < 6 && t.open().length; i++) await t.answer();
  assert.ok(a.screen.dots.every((d, i) => d === (i === 2 ? "**2**" : "2")), a.screen.dots.join(","));
  assert.ok(!t.asked.some(k => k.endsWith(":0")), "nothing asks for the old number again");
  assert.equal(t.debug.owed() + t.debug.open(), 0);
});
