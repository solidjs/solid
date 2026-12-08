import type { Transaction } from "./scheduler.js";

/** The lane's seam (guesses.ts): guesses are covered, their readers run over
 * the screen, and a lane whose requests have answered is revealed.
 * Phase 1: before the flush's passes; none: the seam, before the hold
 * decision; 2: after it; 3: whether hold `t` waits on a lane's request (S-57);
 * 4, 5, 6, 7: see guesses.ts.
 * Null without optimistic writes. */
export let aheadHook: ((phase?: number, t?: Transaction) => unknown) | null = null;
export function installAheadHook(hook: NonNullable<typeof aheadHook>): void {
  aheadHook = hook;
}

/** A keyed list map's rows while a guess is out (rows.ts): which table this
 * pass diffs, and how a table lets a row go. Null without optimistic writes. */
export let mapHook: ((data: any) => any) | null = null;
export let dropHook: ((row: any) => void) | null = null;
/** What the running pass's mapper and rows.ts hand each other for one row: the
 * item and position being mapped; the row and index signals of a row another
 * world's table lent. */
export const lent: { item: any; j: number; r: any; i: any } = {
  item: null,
  j: 0,
  r: null,
  i: null
};
export function installMapHooks(
  table: NonNullable<typeof mapHook>,
  drop: NonNullable<typeof dropHook>
): void {
  mapHook = table;
  dropHook = drop;
}

/** The running thunk is `latest`'s (1) or `isPending`'s (2), and what a read
 * inside it is served (verdict.ts); NOT_PENDING: as any read. Zero and null
 * without those two. */
export let probe = 0;
export let probeHook: ((el: any, c: any, screen: boolean) => unknown) | null = null;
export function setProbe(p: number): number {
  const was = probe;
  probe = p;
  return was;
}
/** Passes that have read inside either: a status reaching one re-derives it,
 * for what its reads wait on is not its own wait (D-23). */
export let probed: WeakSet<object> | null = null;
/** Passes that read ahead a newer value, with the pass (`_depGen`) that did. */
export let newer: WeakMap<object, number> | null = null;
/** A pass that reads ahead would be served what its last pass over the screen was (verdict.ts). */
export let stillHook: ((c: any) => unknown) | null = null;
export function installProbe(
  hook: NonNullable<typeof probeHook>,
  still: NonNullable<typeof stillHook>
): void {
  probeHook = hook;
  stillHook = still;
  const real = new WeakSet<object>();
  probed = {
    add(c: any) { real.add(c); addSite.set(c, (new Error().stack || "").split("\n")[2]?.trim().replace(/.*\/src\//, "").replace(/\)$/, "")); return this; },
    delete(c: any) { return real.delete(c); },
    has(c: any) {
      const a = real.has(c), b = edgeAhead(c);
      if (a !== b) {
        let any = "none";
        for (let d = c && c._deps; d; d = d._nextDep) if (d._ahead !== undefined) any = "stale" + (d._gen - d._ahead);
        zzLog((a ? "pass-only" : "edge-only") + ":" + any + ":" + (addSite.get(c) || "-"));
      }
      return process.env.ZZ_EDGE ? b : a;
    }
  } as any;
  newer = new WeakMap();
}

/** A node stopped showing a lane's value: its hold landed, or its guess went
 * (rows.ts). Null without optimistic writes. */
export let leftHook: ((n: any) => void) | null = null;
export const installLeftHook = (fn: NonNullable<typeof leftHook>): void => void (leftHook = fn);

/** ZZ spike: the pass's current links read ahead. */
export const edgeAheadLink = (c: any, d: any): unknown =>
  d._ahead === d._gen || ((c._flags & 1 << 2 || c._statusFlags & 3 || c._x?._error != null || c._config & 1 << 21) && d._ahead >= d._gen - 1);
export function edgeAhead(c: any): boolean {
  for (let d = c && c._deps; d; d = d._nextDep) if (d._ahead === d._gen || ((c._flags & 1 << 2 || c._statusFlags & 3 || c._x?._error != null || c._config & 1 << 21) && d._ahead >= d._gen - 1)) return true;
  return false;
}
const addSite = new WeakMap<object, string>();
const zzSeen = new Set<string>();
export function zzLog(kind: string): void {
  const st = (new Error().stack || "").split("\n")[3]?.trim().replace(/.*\/src\//, "").replace(/\)$/, "") || "?";
  let t = "?";
  try { t = (globalThis as any).expect?.getState().currentTestPath?.replace(/.*\//, "") + " > " + (globalThis as any).expect?.getState().currentTestName; } catch {}
  const k = kind + " " + st + " " + t;
  if (zzSeen.has(k)) return;
  zzSeen.add(k);
  (globalThis as any).process.getBuiltinModule("fs").appendFileSync("/tmp/claude-0/edge.log", k + "\n");
}
