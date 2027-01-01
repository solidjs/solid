// A line-for-line port of the repository's CategoryDisplay pin, including its direct reads:
// packages/signals/tests/createOptimistic.test.ts, "should NOT double-flicker isPending on rapid actions when
// background resolves". Only the imports differ. Every expect of the original is kept, in order.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "./engine.mjs";

const countFalseToTrue = xs => { let n = 0; for (let i = 1; i < xs.length; i++) if (!xs[i - 1] && xs[i]) n++; return n; };
for (const screenFirst of [false, true]) test(`CategoryDisplay pin, complete${screenFirst ? " [screen-first counterfactual]" : ""}`, async () => {
  const { createMemo, createOptimistic, createRoot, createRenderEffect, isPending, action, refresh, flush } = createEngine({ screenFirst });
  const expect = v => ({ toBe: x => assert.equal(v, x), toEqual: x => assert.deepEqual(v, x) });
  const categoryItems = { News: ["Daily Brief", "World Report"], Finance: ["Stock Ticker", "Market Analysis", "Crypto Watch"], Sports: ["Live Scores", "Transfer Rumors", "Match Highlights"] };
  let resolveUserPref = null, resolveUpdate1 = null, resolveUpdate2 = null, resolveDetails = null;
  const userCategory = createMemo(() => new Promise(res => { resolveUserPref = res; }));
  const [optimisticCategory, setOptimisticCategory] = createOptimistic(() => userCategory());
  const categoryData = createMemo(() => { const cat = optimisticCategory(); return new Promise(res => { resolveDetails = res; }); });
  const displayedCategory = [], displayedItems = [], pendingValues = [], pendingComputes = [];
  createRoot(() => {
    createRenderEffect(optimisticCategory, v => { displayedCategory.push(v); });
    createRenderEffect(categoryData, v => { displayedItems.push(v); });
    createRenderEffect(() => { const pending = isPending(categoryData); pendingComputes.push(pending); return pending; }, v => { pendingValues.push(v); });
  });
  flush();
  // --- Initial load ---
  resolveUserPref("News"); await Promise.resolve(); flush();
  resolveDetails(categoryItems.News); await Promise.resolve(); flush();
  expect(displayedCategory).toEqual(["News"]);
  expect(displayedItems).toEqual([["Daily Brief", "World Report"]]);
  expect(pendingValues.at(-1)).toBe(false);
  // --- ACTION 1: News → Finance ---
  const handleSelect = action(function* (cat) {
    setOptimisticCategory(cat);
    yield new Promise(r => { if (!resolveUpdate1) resolveUpdate1 = r; else resolveUpdate2 = r; });
    refresh(userCategory);
  });
  handleSelect("Finance"); flush();
  expect(optimisticCategory()).toBe("Finance");
  expect(isPending(categoryData)).toBe(true);
  resolveDetails(categoryItems.Finance); await Promise.resolve(); flush();
  expect(displayedCategory.at(-1)).toBe("Finance");
  expect(pendingComputes.at(-1)).toBe(false);
  // --- ACTION 2: Finance → Sports (before action 1's background completes) ---
  handleSelect("Sports"); flush();
  expect(optimisticCategory()).toBe("Sports");
  expect(isPending(categoryData)).toBe(true);
  resolveDetails(categoryItems.Sports); await Promise.resolve(); flush();
  expect(displayedCategory.at(-1)).toBe("Sports");
  expect(pendingComputes.at(-1)).toBe(false);
  const pendingBeforeBackground = [...pendingValues];
  const flickersBeforeBackground = countFalseToTrue(pendingValues);
  // --- ACTION 1 background completes → refresh(userCategory) ---
  resolveUpdate1(); await Promise.resolve(); flush();
  resolveUserPref("Finance"); await Promise.resolve(); flush();
  expect(countFalseToTrue(pendingValues)).toBe(flickersBeforeBackground);
  expect(pendingBeforeBackground.at(-1)).toBe(false);
  resolveDetails(categoryItems.Sports); await Promise.resolve(); flush();
  // --- ACTION 2 background completes → refresh(userCategory) ---
  resolveUpdate2(); await Promise.resolve(); flush();
  resolveUserPref("Sports"); await Promise.resolve(); flush();
  resolveDetails(categoryItems.Sports); await Promise.resolve(); flush();
  expect(optimisticCategory()).toBe("Sports");
  expect(displayedCategory.at(-1)).toBe("Sports");
  expect(pendingComputes.at(-1)).toBe(false);
  expect(countFalseToTrue(pendingValues)).toBe(flickersBeforeBackground);
});
