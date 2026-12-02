/**
 * A18 body-end corollary (#3427) — visibility during the correction window.
 *
 * When the action bodies have ended and nothing authoritative is in flight,
 * each override is superseded by the truth at hand — here the COMMITTED value,
 * since no landing staged anything. The window that follows must look like a
 * landing supersession to every reader: the display keeps the override until
 * the commit (A18 c), a fresh derivation is held (A29), and the verdict says
 * the truth differs (A18 d). Found by the visibility oracle: with nothing
 * staged the node carried no `_transition` stamp (an override written inside
 * an action never passes the adoption loop), so `supersededRead` served the
 * committed truth to a stale reader beside a display still showing the
 * override, a fresh memo published it, and `isPending` read false while
 * `latest` read the truth. Ownership for an override node is `_overrideOwner`
 * (#2912); the read path and the verdict now resolve it.
 */
import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest
} from "../src/index.js";

const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flush();
};

describe("A18 body-end supersession: the correction window", () => {
  // Lanes (2026-10-01/02, §16/§21; the visibility oracle's "body ended"
  // row): the guess was never shown — its lane was blocked on the
  // downstream flight — and a correction while blocked voids the never-shown
  // guess. From the body-end supersession on there is no override for any
  // reader to keep: the display, a stale re-run and the verdicts say the
  // truth (0), and a fresh derivation shows it now: the screen already has
  // downstream(0)'s answer, so nothing re-asks and nothing holds (G2,
  // re-pinned 2026-12-02). (Was pinned to `next`'s override slot, which
  // outlived the supersession.)
  it("a never-shown guess is void at the body-end correction: display, stale re-run and verdicts say the truth; a fresh derivation shows the truth", async () => {
    const flights: Array<() => void> = [];
    const [u, setU] = createSignal(0);
    const staleLog: number[] = [];
    let x!: () => number;
    let setX!: (v: number) => void;
    createRoot(() => {
      [x, setX] = createOptimistic(0);
      const downstream = createMemo(() => {
        const n = x();
        return new Promise<string>(r => flights.push(() => r(`${n}!`)));
      });
      createRenderEffect(downstream, () => {});
    });
    flush();
    flights.shift()!(); // prime downstream(0)
    await settle();
    // A pre-existing reader in another root (a sibling component), also
    // tracking an unrelated signal so it can be re-run mainline.
    createRoot(() => {
      createRenderEffect(
        () => {
          u();
          return x();
        },
        v => {
          staleLog.push(v);
        }
      );
    });
    flush();
    staleLog.length = 0;

    action(function* () {
      setX(1);
      yield Promise.resolve(); // the body ends; downstream(1) is still up
    })();
    flush();
    await settle();
    await settle();
    // Body-end: the never-shown guess (1) is void, superseded by the
    // committed truth (0). The screen already has downstream(0)'s answer, so
    // nothing asks it again (G2, 2026-12-02): only the guess's flight is up.
    expect(flights.length).toBe(1);
    expect(x()).toBe(0); // display: the guess never showed
    expect(latest(x)).toBe(0); // truth
    expect(isPending(x)).toBe(false); // nothing differs (A24)
    // (Reading the verdicts here is deliberate: a latest() pull once entered
    // the owning transaction ambiently and the two checks below depended on
    // whether latest() had been called first.)

    // A stale reader re-run by an unrelated write sees the truth (the guess
    // it never showed is void).
    setU(1);
    flush();
    expect(staleLog).toEqual([0]);

    // A fresh mainline derivation derives from the truth. With no re-ask
    // there is nothing left to hold it, so it shows the truth now.
    const fresh: number[] = [];
    createRoot(() => {
      const m = createMemo(() => x());
      createRenderEffect(m, v => {
        fresh.push(v);
      });
    });
    flush();
    expect(fresh).toEqual([0]);

    // The guess's own flight lands: nothing changes.
    for (const f of flights.splice(0)) f();
    await settle();
    await settle();
    expect(x()).toBe(0);
    expect(isPending(x)).toBe(false);
    expect(fresh).toEqual([0]);
    expect(staleLog.at(-1)).toBe(0);
  });
});
