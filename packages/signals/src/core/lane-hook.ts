import type { Transaction } from "./scheduler.js";
import {
  CONFIG_STAGED_ERROR,
  REACTIVE_RECOMPUTING_DEPS,
  STATUS_ERROR,
  STATUS_PENDING
} from "./constants.js";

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
/** A pass read ahead (`latest`/`isPending`): a status reaching it re-derives it,
 * for what its reads wait on is not its own wait (D-23). Recorded on the link
 * it read through (`_ahead`, its pass's `_depGen`); a pass that threw, or is
 * running, keeps its last pass's marks (A30). Null until verdicts install. */
/** A pass that reads ahead would be served what its last pass over the screen was (verdict.ts). */
export let stillHook: ((c: any) => unknown) | null = null;
export function installProbe(
  hook: NonNullable<typeof probeHook>,
  still: NonNullable<typeof stillHook>
): void {
  probeHook = hook;
  stillHook = still;
}

/** A node stopped showing a lane's value: its hold landed, or its guess went
 * (rows.ts). Null without optimistic writes. */
export let leftHook: ((n: any) => void) | null = null;
export const installLeftHook = (fn: NonNullable<typeof leftHook>): void => void (leftHook = fn);

/** `c`'s link `d` was read ahead in its last pass, or the one before when that
 * one is still running or threw (A30: a pass that threw keeps its reads). */
/** `c`'s last pass asked a verdict through a derivation of its own (verdict.ts). */
export let askedHook: ((c: any) => unknown) | null = null;
export const installAsked = (fn: NonNullable<typeof askedHook>): void => void (askedHook = fn);
export function readsAhead(c: any): boolean {
  if (askedHook && askedHook(c)) return true;
  const kept =
    c._flags & REACTIVE_RECOMPUTING_DEPS ||
    c._statusFlags & (STATUS_PENDING | STATUS_ERROR) ||
    c._x?._error != null ||
    c._config & CONFIG_STAGED_ERROR;
  for (let d = c._deps; d; d = d._nextDep)
    if (
      d._ahead === c._depGen ||
      (kept && d._ahead >= c._depGen - 1) ||
      // (A derivation its own pass made and read: what that one reads ahead, the pass does.)
      ((d._dep._parent === c || d._dep.$of === c) &&
        d._gen >= c._depGen - (kept ? 1 : 0) &&
        readsAhead(d._dep))
    )
      return true;
  return false;
}
