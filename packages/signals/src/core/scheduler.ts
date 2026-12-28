import {
  CONFIG_FRAME,
  CONFIG_HELD,
  CONFIG_HELD_FRAME,
  CONFIG_IN_SNAPSHOT_SCOPE,
  CONFIG_INPUTS_PUBLISHED,
  CONFIG_REDERIVE,
  CONFIG_STAGED,
  CONFIG_STAGED_ERROR,
  EFFECT_RENDER,
  EFFECT_TRACKED,
  EFFECT_USER,
  NOT_PENDING,
  CONFIG_HAS_SNAPSHOT,
  REACTIVE_CHECK,
  REACTIVE_OWNER_READS,
  REACTIVE_DIRTY,
  REACTIVE_DISPOSED,
  REACTIVE_FRAME_READ,
  REACTIVE_MANUAL_WRITE,
  REACTIVE_MISSED_WAKE,
  REACTIVE_RECOMPUTING_DEPS,
  REACTIVE_SNAPSHOT_STALE,
  REACTIVE_ZOMBIE,
  STATUS_ERROR,
  STATUS_PENDING,
  STATUS_UNINITIALIZED,
  NewSet,
  CONFIG_DISPLAY
} from "./constants.js";
import { attrHooks } from "./attribution-hooks.js";
import { notifyStatus } from "./async.js";
import {
  dispatchingEvent,
  ext,
  isSame,
  markUnflushedStaged,
  recompute,
  resyncUnflushedCompanions,
  runWithOwner
} from "./core.js";
import {
  DEV,
  emitDiagnostic,
  GRAPH_SIZE_WARN_AT,
  locationLines,
  noteFanOut,
  reportDiagnostic,
  type DiagnosticSubject
} from "./dev.js";
import { sweepDormant, trimStaleDeps } from "./graph.js";
import { deleteFromHeap, enqueueSub, markNode, runHeap, type Heap } from "./heap.js";
import { devCheckQuiescent } from "./invariants.js";
import { disposeChildren, rethrowCleanupError } from "./owner.js";
import type { Computed, Owner, Signal } from "./types.js";
// Boundaries (boundaries.ts): the display consumers between an observer
// and the root. `catch` — status from a frame reader, nearest boundary
// first (true: caught, the root never hears of it; a clear — flags 0 —
// settles the reader there); `fresh` — a pass that read a hold (true: a
// first pass a loading boundary that has not shown content caught,
// `joinPass`; `held`: the flush's hold owns it, nothing catches it);
// `hidden` — a frame reader behind a fallback (the boundary showing it)
// is not on screen and holds nothing; `boundarySeam` — the seam's sweep (readers
// gone or settled without a pass reveal; an `on` re-arm resolves);
// `heldRun` — a queued run under a fallback-showing boundary waits for
// the reveal (true: held; the boundary re-queues it by type). The
// synchronous first render on creation builds the subtree, attached or
// not; its updates and the user effects wait.
export let catchHook: ((node: Computed<any>, flags: number, error: unknown) => unknown) | null =
  null;
export let freshHook: ((node: Computed<any>, held?: unknown) => unknown) | null = null;
export let hiddenHook: ((r: Computed<any>) => unknown) | null = null;
export let boundarySeamHook: (() => void) | null = null;
export let heldRunHook: ((node: Computed<any>) => boolean) | null = null;
export function installBoundaryHooks(
  caught: NonNullable<typeof catchHook>,
  fresh: NonNullable<typeof freshHook>,
  hidden: NonNullable<typeof hiddenHook>,
  seam: NonNullable<typeof boundarySeamHook>,
  heldRun: NonNullable<typeof heldRunHook>
): void {
  catchHook = caught;
  freshHook = fresh;
  hiddenHook = hidden;
  boundarySeamHook = seam;
  heldRunHook = heldRun;
}
/** `@solidjs/web`'s head registry: told when a boundary swaps between its
 * fallback and its content, and asks whether a registration's node is
 * behind a fallback — content there is not on screen (F-3), nor are its
 * head tags (#4873). Never set without the registry. */
export let swapHook: (() => void) | null = null;
export function setSwapHook(fn: () => void): void {
  swapHook = fn;
}
export function isHidden(node: object): boolean {
  return !!hiddenHook?.(node as Computed<any>);
}
/** Store (store/store.ts): `park` — the flush parked into `t`: the store
 * materializes and holds the container node of every staging that had none
 * (a staging needs the node as its home only when something can read the
 * frame through it; a hold can); `commit` — fold the pending backings whose
 * container nodes this flush committed (the owned-raw model's one mutation
 * point). */
export let storeParkHook: ((t: Transaction) => void) | null = null;
export let storeCommitHook: (() => void) | null = null;
export function installStoreHooks(
  park: NonNullable<typeof storeParkHook>,
  commit: NonNullable<typeof storeCommitHook>
): void {
  storeParkHook = park;
  storeCommitHook = commit;
}
/** `affects()` marks (affects.ts): the releases at a landing and at the seam
 * (ambient marks). */
export let releaseMarksHook: ((nodes: Signal<any>[]) => void) | null = null;
export let releaseAmbientMarksHook: ((parked: Transaction | null) => void) | null = null;
export function installMarkHooks(
  release: NonNullable<typeof releaseMarksHook>,
  releaseAmbient: NonNullable<typeof releaseAmbientMarksHook>
): void {
  releaseMarksHook = release;
  releaseAmbientMarksHook = releaseAmbient;
}
/** Display executions (forks.ts), installed with `isPending`, `latest` or
 * `createOptimistic`; a build without them folds every call away. */
export interface AheadHooks {
  /** The node to read; itself: `shown` is the value. */
  _redirect(el: any, c: Computed<any> | null): any;
  _shown?: unknown;
  _defer(el: Computed<any>): boolean;
  /** Before the frame's verdict: the hold it joins, `t` or one of its own. */
  _opening(t: Transaction | null): Transaction | null;
  /** The seam after it: lands what is ready and says what the screen shows ahead. */
  _display(
    t: Transaction | null,
    own: QueueItem[][],
    landReady: () => boolean
  ): QueueItem[][] | null;
  _run(el: Computed<any>, prev: unknown): any;
  _blocksHold(t: Transaction): boolean;
  /** What `n` gives changed without a value of its own: its status, its readers. */
  _touch(n: Signal<any>): void;
  /** `n` is being disposed. */
  _leaves(n: Computed<any>): void;
  /** `t` is judged at the next seam. */
  _judge(t: Transaction): void;
  /** `t` became part of `f`. */
  _merged(t: Transaction, f: Transaction): void;
  _withheld(node: Computed<any>, type: number): boolean;
  _window(c: Computed<any>, el: Signal<any> | Computed<any>, status: number): boolean;
  _differs(f: Signal<any> | Computed<any>): void;
  _parked(n: any): boolean;
  _planned(n: Computed<any>, t: Transaction | null): boolean;
  _landed(t: Transaction): void;
  /** `n` is an execution beside the base graph's. */
  _beside(n: any): boolean;
  /** The base graph's `n` is the screen's too. */
  _shared(n: any): boolean;
  /** The screen's execution of `n`. */
  _screen(n: Computed<any>): Computed<any>;
  /** `n`'s execution where `by`'s is; `make` one if there is none. */
  _execution(n: Computed<any>, by: any, make: boolean): Computed<any>;
  _cell(n: Computed<any>, by: any): Computed<any>;
  /** The fallback the screen's execution of `output` built, for the base graph. */
  _take(output: Computed<any>): Computed<any> | null;
  _adopt(n: Computed<any>, by: Computed<any>): void;
  /** `n` belongs to a hold's landing, not to the screen. */
  _landing(n: Computed<any>): boolean;
  /** Whether the running read asks if something is pending. */
  _asks(): unknown;
  /** Signal `s` is `v` where execution `x` of what writes it is. */
  _place(s: Signal<any>, x: any, v: unknown): void;
  /** What `s` is there. */
  _placed(s: Signal<any>, x: any): any;
  /** A node a hold removes missed a pass that the hold keeps. */
  _gone(n: Computed<any>): void;
  _pending(owner: Owner, fn: (n: Computed<any>) => void): void;
}
export let ahead: AheadHooks | null = null;
export function installAheadHooks(h: AheadHooks): void {
  ahead = h;
}
/** What lists ask of the engine. */
export interface ListEngine {
  /** The other executions of a list with an arrangement of their own. */
  _besides(n: Computed<any>): any[];
  _stood(x: any): boolean;
  /** Whether `n` missed a pass a hold did without; it no longer has. */
  _missed(n: Computed<any>): boolean;
  _subtree(n: Computed<any>): Computed<any>[];
  _place(s: Signal<any>, x: any, v: unknown): void;
  _landing(n: Computed<any>): boolean;
  /** Rows of `x` are disposed: only another pass has all it wants. */
  _spend(x: any): void;
}
/** What the engine asks of lists (rows.ts), where a bundle has both. */
export interface ListHooks {
  /** Before a list runs. */
  _use(e: ListEngine): void;
  /** The signals of list `n`'s rows. */
  _slots(n: Computed<any>): Computed<any>[];
  /** `n` commits: a row it let go stays where the screen has another execution. */
  _rescue(n: Computed<any>): void;
  /** The screen has `f`, a pass over list `n`: the rows it had besides go. */
  _shows(n: Computed<any>, f: any): void;
  /** The display phase is over. */
  _done(): void;
  _end(x: unknown): void;
}
export let lists: ListHooks | null = null;
export function installListHooks(h: ListHooks): void {
  lists = h;
}
/** External-source bridge (wired by enableExternalSource(); undefined while
 * no config is active — including after _resetExternalSourceConfig()). */
export let wireExternalSourceHook: ((self: Computed<any>) => void) | undefined = undefined;
export let externalUntrackHook: (<T>(fn: () => T) => T) | undefined = undefined;
export function setExternalHooks(
  wire: typeof wireExternalSourceHook,
  untrack: typeof externalUntrackHook
): void {
  wireExternalSourceHook = wire;
  externalUntrackHook = untrack;
}

// CARVE 3: transactions (Transition objects, the ambient batch, holds/parks,
// stashed effect queues, async reporters, actions, zombies, entanglement,
// origin/provenance) were removed on the measurement branch. Same-flush
// staging stays: writes land in `_pendingValue`, are queued here, and commit
// at the end of the flush that carried them.
//
// L2 (step 2): one seam on top of that — at the end of a flush's pure phase
// the flush either COMMITS its staged nodes or PARKS them. It parks when a
// pass joined a transaction: something went pending, or a pass touched a
// node already held (a write to it, a tracked read of it, a re-pass over
// it). Parked nodes are held by the transaction (flagged CONFIG_HELD,
// `_x._transaction`) and the flush's effect queues are stashed with them. The
// park decision is the pass's own (`joinFuture`), never a verdict computed
// after the fact.
//
// Step 3 — transactions are independent (A15: "writes on fully disjoint
// graphs keep independent transitions and settle independently";
// maintainer, 2026-10-01: "we only hold changes that trigger within the same
// synchronous frame as the async, or that come in later and would overlap
// along dependencies… if there isn't this overlap the change happens as its
// own transaction"). A flush that goes pending with nothing held opens a
// transaction; one that touches a held node joins the node's; one that
// touches two merges them (overlap along dependencies). Each lands — its
// held nodes commit, its stashed effects run — at the first seam where no
// frame derives from a flight it holds (`blocked`). A flight's landing
// resumes the frame that started it ("it resumes the sync frame"): the
// settle walk joins the held reader's transaction (async.ts).
//
// Rule 3 / A15's stale reader: render effects are the frame, not
// derivations. They are the only nodes that report participation
// (`notify`), and reading a held node does not make them part of its
// transaction: outside that transaction's own flush they see the committed
// value (`frameRead`, core.ts), publish mainline, and are re-derived after
// its landing (`_reruns`). A write that reaches a transaction only through
// a render effect is its own transaction (#3322, #3407, #3412).

export interface Transaction {
  /** Held staged nodes: committed at the landing. For a lane: its guesses
   * and its work (their values its staging, `_pendingValue`), revealed at
   * the seam. */
  _nodes: Signal<any>[];
  /** Stashed effect queues (render, user): run ahead of the landing flush's. */
  _queues: [QueueItem[], QueueItem[]];
  /** Render effects that read a held node as committed (A15's stale
   * readers): re-derived after the landing. One entry per pass. */
  _reruns: Computed<any>[];
  /** Merged into another (overlap): resolve through it (`txOf`). */
  _into: Transaction | null;
  /** Actions (action.ts) still running in it: held open — blocked — until
   * every one has returned. Summed when transactions merge. */
  _open: number;
  /** An action ran in it (action.ts). Its body ending (`_open` back to 0)
   * supersedes the guesses still in force whose own truth is not in flight
   * (A18 body-end corollary, #3427; lanes.ts). */
  _acted: boolean;
  /** `affects()` marks declared in it (affects.ts): released at the landing.
   * Not nodes — a mark holds nothing (`blocked` never sees one). */
  _marks: Signal<any>[] | null;
}
/** Live transactions — opened, unmerged, not landed. Scanned at every seam
 * while non-empty; nothing on the plain path. */
export const transactions: Transaction[] = [];
/** Observe tier: this flush parked its transaction (`holdStart` fired). */
let holding = false;
/** A transaction (listed here) or a lane (lanes.ts lists its own). */
export function newTransaction(): Transaction {
  const t: Transaction = {
    _nodes: [],
    _queues: [[], []],
    _reruns: [],
    _into: null,
    _open: 0,
    _acted: false,
    _marks: null
  };
  transactions.push(t);
  return t;
}
/** The transaction this flush parks into: set by the first join, merged
 * with every further one. Consumed at the seam. A join outside a flush (a
 * mount's pending observer, a write to a held node, an action opening)
 * schedules the seam that consumes it: membership is the tick's — the same
 * synchronous frame — and the next tick's writes are not this one's. */
export let flushTransaction: Transaction | null = null;
/** The transaction the passes running OUTSIDE a flush this tick derive from
 * (a mainline mount, a mainline re-pass): the passes' own (A29, creation-
 * time form — "the entry is the pass's alone"): their results are staged
 * into it, and nothing else in the tick is — a write made after the mount
 * is a mainline write, a render effect mounted beside it a stale reader.
 * Inside a flush, or in a tick that already has its transaction (an
 * action's body), the frame joins instead (`flushTransaction`) — except a
 * first pass a loading boundary that has not shown content catches (`own`,
 * A29's boundary exemption, #3540): it is the boundary's, not the tick's,
 * and a flush that has joined nothing keeps it pass-scoped as outside one.
 * Cleared by the flush the join schedules, and at the end of a flush that
 * set it. */
export function setFlushTransaction(t: Transaction | null): void {
  flushTransaction = t;
}
export let passTx: Transaction | null = null;
export function joinPassTx(t: Transaction, own?: unknown): void {
  if ((globalQueue._running && !own) || flushTransaction !== null) return joinFuture(t);
  if (passTx === null) passTx = resolveTx(t);
  else merge(resolveTx(t), passTx);
  schedule();
}
/** The transaction holding a node (CONFIG_HELD set), resolved through
 * merges; the path is compressed. */
export function txOf(n: Signal<any> | Computed<any>): Transaction {
  return (n._x!._transaction = resolveTx(n._x!._transaction!));
}
/** `t` resolved through merges while it is still parked or open; null once
 * it has landed. */
export function liveTx(t: Transaction): Transaction | null {
  t = resolveTx(t);
  return transactions.indexOf(t) !== -1 ? t : null;
}
export function resolveTx(t: Transaction): Transaction {
  while (t._into !== null) t = t._into;
  return t;
}
/** The flush joins transaction `t` — or needs one of its own (`null`: a pass
 * went pending with nothing held). Joining a second one merges it into the
 * flush's: the work that touched both entangles them (A15). */
export function joinFuture(t: Transaction | null): void {
  // A lane is never the flush's transaction (D-37, #4440).

  // A landed transaction holds nothing: a write to a node it still lists
  // (a cleanup its own landing ran) is the landing's, committed after it
  // (#4089). Joining it would park the flush in it, or merge it while it is
  // no longer in `transactions` (#5159). `liveTx` resolves the merges.
  const l = t && liveTx(t),
    f = flushTransaction;
  if (f === null) {
    if (t === null || l) flushTransaction = l || newTransaction();
  } else if (l) merge(l, f);
  if (!globalQueue._running) schedule();
}
/** An action started inside a flush whose slice staged nothing is its own
 * frame: the writes of this flush's effects and of the next tick do not join it
 * (D-4, D-9, #5251). Its guesses are judged over its own hold, void if it held
 * nothing (D-33, #5239). */
export function endSlice(): void {
  if (pendingNodes.length === 0) {
    flushTransaction = null;
    schedule();
  }
}
/** `t` merges into `f`: the work that touched both entangles them (A15).
 * A lane never merges: it is a sub-frame, not a peer — its work is routed
 * per pass (`passLane`). */
export function merge(t: Transaction, f: Transaction): void {
  // Both ends resolved: a stale pointer to a transaction already merged
  // into the other would close a cycle `resolveTx` never leaves.
  t = resolveTx(t);
  f = resolveTx(f);
  if (t === f) return;
  if (__OBSERVE__ && attrHooks !== null) attrHooks.transitionMerged(f, t);

  t._into = f;
  f._open += t._open;
  f._acted ||= t._acted;
  append(f._nodes, t._nodes);
  append(f._queues[0], t._queues[0]);
  append(f._queues[1], t._queues[1]);
  append(f._reruns, t._reruns);
  if (t._marks !== null) append((f._marks ??= []), t._marks);
  transactions.splice(transactions.indexOf(t), 1);
  if (ahead !== null) ahead._merged(t, f);
}
/** A15: a hold is a property of the async node — observed pending by a
 * render reader. A transaction is blocked while a node it holds, in flight,
 * has one: a pending render effect (the frame itself), or a pending held
 * node a render effect reads. A stale reader served the committed value
 * never went pending, but derives from the flight all the same (#3494) and
 * is still linked to it; a memo between them is pending, and held, too — so
 * one hop of `_subs` is the chain. Reads of the reader's LAST pass only (the
 * link's generation is the pass's): a tail kept for A30 — the committed
 * frame's dependency, awaiting the run that retires it — is not a read of
 * the flight, and a reader that stopped reading releases it (O3, #3494).
 * An errored pass (NotReady included) did not stop: it never got there, and
 * its full list stands (A30) — the reads it did not reach still observe. A
 * flight nobody renders holds nothing (A29). Only the nodes `t` still owns
 * count: one a lane took over since is the lane's to wait on. A guess whose
 * own truth is in flight blocks the lane's parent, not the lane — it stands
 * in for the flight (A17: "visible until its own fetch settles"). */
export function blocked(t: Transaction): boolean {
  // An action still running in it holds it open (action.ts). Its lanes
  // (lanes.ts): a lane under `t` blocks it while blocked itself.
  return t._open !== 0 || (ahead !== null && ahead._blocksHold(t)) || blockedBy(t._nodes, t);
}
/** Observe tier: the flights `t` waits on — its pending held sources a
 * frame reader observes (`blockedBy`'s predicate, collected; the readers
 * themselves are not sources). */
export function blockersOf(t: Transaction): Computed<any>[] {
  const out: Computed<any>[] = [];
  for (let i = 0; i < t._nodes.length; i++) {
    const n = t._nodes[i] as Computed<any>;
    if (
      !(n as any)._type &&
      n._statusFlags & STATUS_PENDING &&
      !(n._flags & REACTIVE_DISPOSED) &&
      (n._x!._transaction === null || txOf(n) === t) &&
      blockedBy([n], t)
    )
      out.push(n);
  }
  return out;
}
export function blockedBy(nodes: Signal<any>[], owner: Transaction): boolean {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i] as Computed<any>;
    if (
      !(n._statusFlags & STATUS_PENDING) ||
      n._flags & REACTIVE_DISPOSED ||
      (n._x!._transaction !== null && txOf(n) !== owner)
    )
      continue;
    // The frame's own pending observer (off screen: this one holds nothing;
    // the next listed node may).
    if ((n as any)._type === EFFECT_RENDER) {
      if (ahead !== null && ahead._planned(n, owner)) continue;
      // #4544 (F-6): a frame born into the hold that is pending on what a
      // settled verdict reader's display-ahead value asked for (`read`,
      // CONFIG_AHEAD) does not hold it; the reader re-derives at the
      // landing, and the frame with it. A lane's reveal still waits (S-29).
      if (onScreen(n, owner)) return true;
      continue;
    }
    for (let s = n._subs; s !== null; s = s._nextSub) {
      const r = s._sub;
      // A frame reader: a render effect, or a stale reader of the flight
      // (REACTIVE_FRAME_READ — a verdict reader, `observeFlight`; lane work,
      // `frameRead`): served committed instead of going pending, it derives
      // from the flight all the same and is re-derived at the landing — the
      // frame's observation survives its reader becoming a lane's (a guess
      // over a held window, V5/A17). A probe alone does not hold. A
      // boundary showing content forwards the pending (its output pending,
      // CONFIG_REDERIVE): transparent, its readers hold through it (A33; the
      // lane-membership ruling, 2026-10-05). An output that never committed
      // shows nothing — a mount the frame has not revealed — and holds
      // nothing.
      if (
        (((r as any)._type === EFFECT_RENDER && r._statusFlags & STATUS_PENDING) ||
          r._flags & REACTIVE_FRAME_READ ||
          (r._config & CONFIG_REDERIVE && r._statusFlags === STATUS_PENDING)) &&
        (s._gen === r._depGen || r._x?._error != null) &&
        !(r._flags & REACTIVE_DISPOSED) &&
        !(ahead !== null && ahead._planned(r, owner)) &&
        onScreen(r, owner)
      )
        return true;
    }
  }
  return false;
}
/** A frame reader whose say counts for `t`'s hold — `t` the transaction
 * being judged: not a zombie whose removal `t` stages (A15 #3463: a re-ask
 * in the unmount frame lands its pending on the zombie it unmounts — the
 * compiled <Show> of #3372; a zombie blocks every other judgment while it
 * is visible, a lane's reveal included: only the commit that disposes it
 * makes its say moot), and not behind a fallback (A33: a boundary showing its fallback is the display of
 * everything under it, so a reader there is not on screen and holds
 * nothing — boundaries.ts). */
export function onScreen(r: Computed<any>, t: Transaction): boolean {
  return !hiddenHook?.(r) && !(r._flags & REACTIVE_ZOMBIE && removalStagedBy(r, t));
}
/** A15 (#3463): a reader whose removal is staged — a zombie, parked by a
 * pass awaiting its commit — is still on screen and live for every hold,
 * except the transaction staging its removal: for that one its say is moot
 * (done, and the commit disposes it; not done, and it stays parked). The
 * staging transaction is the one holding the pass that parked the frame:
 * the nearest non-zombie ancestor. */
function removalStagedBy(o: any, t: Transaction): boolean {
  while (o?._flags & REACTIVE_ZOMBIE) o = o._parent;
  return ((o?._config as number) & CONFIG_HELD &&
    (o as any)._x?._transaction != null &&
    txOf(o as any) === resolveTx(t)) as boolean;
}
/** Unchanged passes this flush whose stale dependency tail awaits the
 * flush's verdict (A30, #3469): trimmed when the flush commits, kept when
 * it parks — the committed frame still derives from the previous pass's
 * dependencies, and a write to one of them must reach the node until a
 * committing pass replaces it. */
const heldTrims: Computed<any>[] = [];
export function heldTrim(el: Computed<any>): void {
  heldTrims.push(el);
}
/** Zombies popped from the dirty heap this flush (`deferZombie`). The seam
 * decides their fate: a park cancels them (the writes that dirtied them are
 * held with it); a commit runs the survivors — the ones whose owner is still
 * awaiting its commit — in height order, after the commits that would have
 * disposed them (#3546). No second heap: the list is the deferral. */
const deferredZombies: Computed<any>[] = [];
export function deferZombie(el: Computed<any>): void {
  deleteFromHeap(el, dirtyQueue);
  el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
  deferredZombies.push(el);
}

/** Put a staged node in a transaction: flagged, stamped, on its landing
 * list. */
export function holdNode(n: Signal<any>, t: Transaction): void {
  n._config |= CONFIG_HELD;
  list(n, t);
}

/** Put a node on a transaction's list, once: a node's `_transaction` is the
 * transaction whose `_nodes` it is on (every site that sets one does the
 * other), so a re-pass, a re-landing or a re-staging adds nothing. */
export function list(n: Signal<any>, t: Transaction): void {
  const x = ext(n);
  if (x._transaction === t) return;
  x._transaction = t;
  t._nodes.push(n);
  if (__OBSERVE__ && attrHooks !== null) attrHooks.staged(n);
}

/** Hold the (uncommitted) frame under a held pass: every computed in the
 * live child chain, recursively. Plain owners are walked through, not held
 * — nothing reads or re-passes them. Once per park, over the parked frames
 * only; recomputes pay nothing for it. A lane's node in the frame (listed on
 * a lane: a verdict reader broken out of this very hold — display-ahead — or
 * a derivation of a guess, CONFIG_OVERRIDE; a lane pass's effect) is the
 * lane's, as the seam's own loop has it: "lane work never makes its node
 * transaction work" (A15, #3698). Re-listed here it would carry the lane's
 * value on the transaction's list, where the landing nulls its transaction
 * and `dissolveLane` no longer finds it — a lane node with no lane, which the
 * next read of it trips over (`laneRead` → `txOf`). Its frame is the lane's
 * too (ruling A: a lane pass's children are the lane's), revealed and
 * retired at the lane's seam. */
export function holdFrame(owner: Owner, t: Transaction): void {
  for (let c = owner._firstChild; c !== null; c = c._nextSibling) {
    if ((c as Computed<any>)._fn !== undefined) {
      if (!(c._config & CONFIG_HELD)) holdNode(c as unknown as Signal<any>, t);
      c._config |= CONFIG_HELD_FRAME;
    }
    holdFrame(c, t);
  }
}

/** The nodes under `owner` a transaction other than `t` holds (boundaries.ts:
 * what an earlier hold staged under a re-armed boundary). */
export function heldUnder(
  owner: Owner,
  t: Transaction | null,
  fn: (n: Computed<any>) => void
): void {
  for (let c = owner._firstChild; c !== null; c = c._nextSibling) {
    if ((c._config & CONFIG_HELD) === CONFIG_HELD && txOf(c as any) !== t) fn(c as Computed<any>);
    heldUnder(c, t, fn);
  }
}

/** `n` leaves the hold it was staged in: its next pass publishes mainline. */
export function unhold(n: Signal<any>): void {
  n._x!._transaction = null;
  n._config &= ~CONFIG_HELD;
}

export const dirtyQueue: Heap = {
  _heap: new Array(2000).fill(undefined),
  _marked: false,
  _min: 0,
  _max: 0
};

export let clock = 0;
let scheduled = false;
let halted = false;
let haltNotified = false;
// Dev: where the halt happened (the owner path and source lines of its
// diagnostic), repeated on the "Update ignored" notice so a frozen interaction
// points back at the computation that threw (#4178).
let haltedAt = "";
// Dev: the computation the halt in progress is located at (haltReactivityAt).
let haltSubject: DiagnosticSubject | undefined;
let syncDepth = 0;
let inTrackedQueueCallback = false;

let _enforceLoadingBoundary = false;
export let _hitUnhandledAsync = false;
// Once per enforcement window: the ASYNC_OUTSIDE_LOADING_BOUNDARY finding is a
// fact about the MOUNT ("the root mount will be deferred"), not about each
// pending render effect — N async siblings at mount used to produce N copies.
let _reportedUnhandledAsync = false;
// Dev: render effects that hit root while a flush is mid-heap (`globalQueue._running`);
// a higher-height `on` in the same flush may still arm its boundary and catch
// them before the pass settles (#5203). Checked after `settle()`.
let _unhandledAsync: Computed<any>[] | null = null;

/**
 * Consume the unhandled-async hit. Returns whether this is the first report
 * of the current enforcement window — the caller warns only then.
 */
export function resetUnhandledAsync(): boolean {
  _hitUnhandledAsync = false;
  if (_reportedUnhandledAsync) return false;
  _reportedUnhandledAsync = true;
  return true;
}

export function reportOutsideLoadingBoundary(node: Computed<any>): void {
  const message =
    "[ASYNC_OUTSIDE_LOADING_BOUNDARY] An async value was read outside a Loading boundary. The root mount will be deferred until all pending async settles.";
  reportDiagnostic(
    emitDiagnostic(
      {
        code: "ASYNC_OUTSIDE_LOADING_BOUNDARY",
        kind: "async",
        severity: "warn",
        message,
        ownerId: node.id,
        ownerName: node._name
      },
      node
    )
  );
}

/**
 * Toggles the dev-mode "must be inside a `<Loading>` boundary" enforcement
 * window. Only `render()` calls this — wrapping the initial mount so that a
 * top-level uncaught async read surfaces the diagnostic. Not part of the
 * user-facing API.
 *
 * @internal
 */
export function enforceLoadingBoundary(enabled: boolean): void {
  _enforceLoadingBoundary = enabled;
  if (enabled) _reportedUnhandledAsync = false;
  if (__DEV__) {
    _hitUnhandledAsync = false;
    if (_unhandledAsync !== null) _unhandledAsync.length = 0;
  }
}

export function setTrackedQueueCallback(value: boolean) {
  if (__DEV__) inTrackedQueueCallback = value;
}

// Dev-only marker for the effect half of createEffect/createRenderEffect, so
// flush() can report the no-op instead of failing silently (React parity).
/** @internal Action bodies on the stack (action.ts): `flush()` is refused
 * inside one — the body's writes are its transaction's and commit when it
 * settles; a drain mid-step cannot reveal them, and dev says so. Read live
 * by `@solidjs/web`'s server function transport: a call made while it is
 * nonzero is the action's mutation (#4913). */
export let actionDepth = 0;
export function enterAction(): void {
  actionDepth++;
}
export function exitAction(): void {
  actionDepth--;
}

/** Provenance (A18, #3331): the question being asked — an action's
 * sequence while a slice of its body and the flush that carries it run, 0
 * otherwise. A guess is stamped with it (lanes.ts; a mainline guess takes a
 * fresh sequence: the newest intent), a flight with the question that
 * started it (async.ts; mainline is always the current question). An
 * answer from an older question than the guess it lands on is stale: held
 * silently, it does not move the graph. */
export let question = 0;
let questions = 0;
export function setQuestion(q: number): void {
  question = q;
}
export function nextQuestion(): number {
  return ++questions;
}
export const MAINLINE_QUESTION = 0x7fffffff;

export let inEffectCallback = false;
/** Dev-only: matches no event, so a window or phase holding it applies
 * whatever event is current (see `strictReadEvent`, core.ts). */
export const ANY_EVENT = {};
/** Dev-only: the DOM event current when the effect phase was entered. A
 * handler dispatched synchronously from that phase (`el.focus()`) runs under
 * a different event and is not in it (#4235). */
export let effectCallbackEvent: unknown = ANY_EVENT;
/** Dev-only: the context a callback scope runs in — null for an effect
 * callback, the creating pass's for a ref callback (`runRefCallback`, #4761).
 * A primitive created in that context is created in the callback; one
 * created by a computation the callback pulls is that computation's. */
export let effectCallbackOwner: Owner | null = null;

export function setEffectCallback(
  value: boolean,
  event: unknown = ANY_EVENT,
  owner: Owner | null = null
) {
  if (__DEV__) {
    inEffectCallback = value;
    effectCallbackEvent = event;
    effectCallbackOwner = owner;
  }
}

export type QueueCallback = (type: number) => void;
/** A queued run: a callback, or an effect node `runQueue` hands to `_runEffect`. */
export type QueueItem = QueueCallback | Computed<any>;

export function schedule() {
  if (halted) {
    notifyHalted();
    return;
  }
  if (scheduled) return;
  scheduled = true;
  if (!syncDepth && !globalQueue._running) {
    queueMicrotask(flush);
  }
}

/**
 * Permanently halts the reactive system. Called when a user error escapes
 * every boundary — app state is undefined at that point, so scheduling stops
 * entirely rather than limping along with a half-applied update.
 */
/**
 * The key a root owner carries its client error hook under (`render`'s
 * `onError`) — registered, so a runtime writes it with no import of the hook
 * module (core/error-hooks.ts) and no property mangling in the way. Defined
 * HERE, not there: a runtime that only writes the key must not retain the
 * hook machinery (pay-for-use).
 */
export const ROOT_ERROR_HOOK: unique symbol = Symbol.for("solid-js/root-error-hook") as any;

const HALTED = "[REACTIVITY_HALTED]";

export function haltReactivity(cause?: unknown): void {
  if (halted) return;
  halted = true;
  // A cleanup error collected before the halt is dropped (owner.ts).
  rethrowCleanupError(true);
  let message = HALTED;
  if (__DEV__) {
    message +=
      " An uncaught error halted the reactive system. No further updates will be processed. Handle errors with <Errored> or treat this as a crash.";
    // Located at the computation the error escaped from when the call site
    // named it (haltReactivityAt), so the console says where it happened
    // (`in <App> › <Composer>`), not only that it did (#4178). Otherwise the
    // ambient owner, as every other diagnostic.
    const entry = emitDiagnostic(
      {
        code: "REACTIVITY_HALTED",
        kind: "error",
        severity: "error",
        message
      },
      haltSubject
    );
    haltedAt = locationLines(entry);
    message += haltedAt;
  }
  // Surface the cause here too: callers rethrow it, but a creation-time throw
  // unwinds through ancestor recomputes that convert it to status instead of
  // surfacing it (#2884), so the rethrow alone cannot guarantee visibility.
  // Where the platform has one, hand the cause to its uncaught-error channel
  // (`reportError` → `error` event → window.onerror / error monitoring): a
  // halt that only reaches console.error leaves a page that LOOKS alive with
  // nothing an app or its telemetry can act on (#3338 — an uncaught throw
  // during the hydration render). The rethrow may reach the top as well in
  // the non-swallowed cases; a duplicate report beats a silent one.
  const report = cause !== undefined && globalThis.reportError;
  report || cause === undefined ? console.error(message) : console.error(message, cause);
  report && report(cause);
}

/**
 * Dev: `haltReactivity`, located at `subject` — the computation the uncaught
 * error escaped from — for the REACTIVITY_HALTED message's owner path. Call
 * sites pick it in dev builds only (`haltReactivity(e)` in production), so
 * production keeps the one-argument halt and its bytes unchanged.
 */
export function haltReactivityAt(cause: unknown, subject: DiagnosticSubject): void {
  haltSubject = subject;
  haltReactivity(cause);
  haltSubject = undefined;
}

// Logs on the first write after a halt so a frozen interaction is traceable.
function notifyHalted(): void {
  if (haltNotified) return;
  haltNotified = true;
  console.error(
    __DEV__
      ? "[REACTIVITY_HALTED] Update ignored: the reactive system was halted by an earlier uncaught error." +
          haltedAt
      : HALTED
  );
}

/** @internal Test/dev-reload hook. Revives scheduling after a halt. */
export function resetErrorHalt(): void {
  halted = false;
  haltNotified = false;
  if (__DEV__) haltedAt = "";
  // A throw out of the pure phase skips the `scheduled` recompute; re-arm it.
  if (scheduled) {
    scheduled = false;
    schedule();
  }
}

// CARVE 4: the queue tree (boundary CollectionQueues as children of the
// global queue, status notifications forwarded up the chain, the commit's
// boundary sweep, `on` re-arms) went with the boundaries. One queue remains,
// so owners no longer carry a `_queue` pointer: effects enqueue and notify
// `globalQueue` directly. `IQueue` stays as the (public) type.
export interface IQueue {
  enqueue(type: number, fn: QueueCallback): void;
  run(type: number): boolean | void;
  notify(node: Computed<any>, mask: number, flags: number, error?: any): boolean;
}

export class GlobalQueue implements IQueue {
  _queues: [QueueItem[], QueueItem[]] = [[], []];
  _running: boolean = false;
  declare static _update: (el: Computed<unknown>) => void;
  declare static _runEffect: (el: Computed<any>, type: number) => void;
  /** A slot node's truth is in flight (its family's derive — store/store.ts). */
  declare static _slotFlight: ((n: Signal<any>) => boolean) | undefined;
  /** A store guess written by a derive re-asking in another hold's lane:
   * the two holds merge (D-33; store/optimistic.ts). */
  declare static _slotMerge: ((n: Signal<any>) => void) | undefined;
  /** The store's row judgment for a guessed slot (optimistic.ts): the truth
   * is the guess's echo when reconcile would write nothing into it. */
  declare static _echoes: ((guess: unknown, truth: unknown) => boolean) | undefined;
  /** Truth readers (lanes.ts `truthRead`/`truthConfirmed`), installed by the
   * first `until`/`refresh` (signals.ts `watch`). */
  declare static _truth: ((el: any) => unknown) | undefined;
  declare static _confirmed: ((l: Transaction) => void) | undefined;
  /** `affects()` on a store (store/affects.ts): a store's node for a key
   * (store/store.ts `_storeEngine`); a bare registration (birth inheritance); a
   * witnessed mark on an untracked probe (verdict.ts). */
  declare static _storeEngine:
    | {
        node(t: any, key: PropertyKey): Signal<any>;
        target(v: any, fam: any): any;
        keys(t: any): PropertyKey[];
        value(t: any, k: PropertyKey): any;
        sub(t: any): Iterable<any>;
        view(on: boolean): void;
      }
    | undefined;
  declare static _mark: ((node: Signal<any> | Computed<any>) => void) | undefined;
  declare static _witnessMark: (() => void) | undefined;
  /** A truth landing on a guess (lanes.ts `laneWrite`), `older` when it
   * answers an older question: the store re-bases an arrangement guess over
   * it; a current one differing from a shown keyed arrangement guess folds
   * beneath it instead of voiding it (D-34) — true: the lane stages it
   * beneath (store/optimistic.ts). */
  declare static _laneRebase:
    | ((el: Signal<any>, truth: unknown, older: boolean) => boolean | void)
    | undefined;
  /** `createDeferred` (deferred.ts): a deferred node with a flight up that
   * `c` derives from, if any — a truth reader waits on it. */
  declare static _lagging: ((c: Computed<any>) => Computed<any> | undefined) | undefined;
  // `affects()` marks (affects.ts): the probe's coverage test.
  declare static _marked: ((el: Signal<any> | Computed<any>) => boolean) | undefined;

  flush() {
    if (this._running) return;
    this._running = true;
    // A28: companions of nodes written since the last flush mirror the
    // flushed world — re-synced inside the running window (the write is
    // "flushed" from here on).
    resyncUnflushedCompanions();
    passTx = null;
    if (next !== null) {
      // Its held runs come before the re-derivations' (it may have merged since).
      joinFuture(next);
      next = null;
      if (ahead !== null) ahead._judge(flushTransaction!);
      releaseQueues(flushTransaction!);
    }
    try {
      // Sweep before the heap: unobserved() pulls swept nodes out of it, so
      // a dormant memo dirtied in the same tick is reclaimed instead of
      // recomputed; late subscribers (an effect reading a swept memo this
      // flush) revive it, which is the pay-for-use contract.
      sweepDormant();

      runHeap(dirtyQueue, GlobalQueue._update);
      this.settle();
      clock++;
      if (__DEV__ && _unhandledAsync !== null) {
        for (let i = 0; i < _unhandledAsync.length; i++) {
          const n = _unhandledAsync[i];
          if (
            n._statusFlags & STATUS_PENDING &&
            !(n._flags & REACTIVE_DISPOSED) &&
            !hiddenHook?.(n) &&
            resetUnhandledAsync()
          ) {
            reportOutsideLoadingBoundary(n);
            break;
          }
        }
        _unhandledAsync.length = 0;
      }
      // A write the commit sweep staged with no subscriber to dirty is work
      // too — the next round commits it.
      scheduled = dirtyQueue._max >= dirtyQueue._min || pendingNodes.length !== 0;
      this.run(EFFECT_RENDER);
      this.run(EFFECT_USER);
      if (__OBSERVE__ && holding) {
        holding = false;
        attrHooks!.holdEnd();
      }
      if (__DEV__ && !scheduled) {
        // Fully drained: no staged value may survive this point unqueued or
        // unheld.
        devCheckQuiescent(
          n => pendingNodes.includes(n) || (n._config & CONFIG_HELD) !== 0 || !!ahead?._parked(n)
        );
      }
      if (__DEV__) DEV.hooks.onUpdate?.();
    } finally {
      this._running = false;
      passTx = null;
    }
  }
  /** L2 — the seam: end of the pure phase. Commit this flush's staged nodes,
   * or park them with the transaction the flush joined; then land every
   * transaction no frame is waiting on. The landing flush is an ordinary
   * flush: the settle walk (async.ts) re-ran the parked readers in its pure
   * phase, and here no flight the transaction holds has a frame deriving
   * from it (`blocked`). */
  settle(): void {
    // Lanes: an ended action body judges its guesses now that their passes
    // have run (lanes.ts); a correction's re-derivations run in one more
    // pure round — the parent's flights before the parent is judged below.

    const joined = flushTransaction;
    flushTransaction = null;
    // The frame's verdict is in: the guesses written since the last seam
    // open their lane under the frame's transaction, or are dropped — the
    // frame commits, and there is nothing to be optimistic over. (A lane is
    // never the flush's transaction, D-37: lanes do not nest.) Their passes run next round;
    // a parent landing at this very seam ends the lane before they do.

    // A lane's own flush (its flight landing, its reveal) parks nothing: the
    // lane's work reached it per pass; the frame's plain writes commit.
    // (Resolved: a guess over another transaction's guess merged them.)
    let t = joined !== null ? resolveTx(joined) : null;
    if (ahead !== null) t = ahead._opening(t);
    if (t !== null) {
      // `t._nodes` grows under the walk (holdFrame pushes); the bound is
      // this flush's list, which does not.
      const count = pendingNodes.length;
      for (let i = 0; i < count; i++) {
        const n = pendingNodes[i];
        // Already held: the pass that re-staged it joined its transaction,
        // which is `t` (or merged into it). Lane work is the lane's (a
        // pending mark propagated onto it queued it here too).
        if (!(n._config & CONFIG_HELD)) {
          // A loading source — pending with nothing staged and no committed
          // value (A16, A19 exc. 1: uninitialized is loading, not pending)
          // that is not an observer — is nobody's frame: not held. Its
          // first landing is commit #0, not a resumption of this frame, and
          // a write that reaches it later overlaps nothing (#2937: the
          // stale stamp was the bridge that entangled unrelated updates
          // with a never-resolving flight). Its observers are held and
          // wait on its flight (`blocked`); a user effect waits without
          // blocking (D-6, D-25, #5330).
          if (
            n._pendingValue === NOT_PENDING &&
            (n as Computed<any>)._statusFlags & STATUS_UNINITIALIZED &&
            !(n as any)._type
          )
            continue;
          // A34 (2): a tick whose writes net to the committed value made no
          // proposal (`setShow(false); setShow(true)` on a committed true) —
          // not staged, not held, pends nothing; a later write to it is
          // plain mainline. (A node already held stays held when written
          // back: A34 (1).)
          if (
            n._pendingValue !== NOT_PENDING &&
            !((n as Computed<any>)._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) &&
            n._x?._pendingFirstChild == null &&
            n._x?._pendingDisposal == null &&
            // A recovery to the last good value is a change of answer
            // (D-41): the error it replaces stays the display until it
            // commits, so it is held, not netted.
            !n._x?._shownError &&
            // The comparator last: a pass that created children (an object
            // owning a fresh async memo, #4111) must not have it read them.
            // A NotReady read there is a change (`isSame`).
            isSame(n, n._value, n._pendingValue)
          ) {
            if (n._x) n._x._reask = false;
            n._pendingValue = NOT_PENDING;
            n._config &= ~CONFIG_STAGED;
            continue;
          }
          holdNode(n, t);
        }
        // A held pass's frame is held with it (ruling A, O2): the children it
        // created are the transaction's — they compute, and a pass over them
        // or a write that reaches them joins; they effect at the landing.
        if (n._config & CONFIG_STAGED) holdFrame(n as unknown as Owner, t);
      }
      pendingNodes.length = 0;
      storeParkHook?.(t);

      // (This flush's runs are stashed with `t` below — after the landings,
      // so a `t` that lands at this very seam runs them first, ahead of
      // the runs it held from earlier flushes.)
      // The batch joins: the writes that dirtied these are held with it — a
      // zombie never displays that world. A verdict reader among them does
      // (#3444: `latest()` inside a branch a held Show is removing peers
      // through like the same read outside): it re-runs now, as the
      // holder's verdict lane's work — before the lane seams, which reveal
      // it (nothing commits this seam that could dispose it).
      // (Verdict readers exist only with the verdict engine installed.)
      if (ahead !== null) deferredZombies.forEach(ahead._gone);
      deferredZombies.length = 0;
      // A zombie only its own owner reads is not on screen: the owner's pass
      // replaced it (a lowered `<Show>`'s condition memo, #5327). Re-running
      // it would wake that owner to make another, without end.

      // The unchanged passes' tails stay linked (A30, #3469): their inputs
      // are held, and the committed frame still derives from them — no trim.
    } else {
      commitPendingNodes();
      // The flush committed: an unchanged pass's stale tail goes now. Not
      // after a later pass this flush that threw (NotReady included — it
      // keeps its full list, `_depsTail` marking where it stopped) or that
      // left an effect owing a run (`runEffect` trims when the run applies):
      // `recompute`'s own gates.
      for (let i = 0; i < heldTrims.length; i++) {
        const t = heldTrims[i];
        if (t._x?._error == null && !(t as any)._modified) trimStaleDeps(t);
      }
    }
    // The list is the flush's either way. Reset only when there is something
    // to reset (`stagedReaders` below likewise): `length = 0` is a runtime
    // call even on an empty array, and the plain flush — no unchanged pass,
    // no lane work — has nothing in either.
    if (heldTrims.length) heldTrims.length = 0;
    // Lanes: a blocked one parks its frame (its own flight is up); an
    // unblocked one reveals this round's work. Then land every transaction
    // no frame is waiting on — its lanes end with it. Backwards: a landing
    // removes its entry.
    // This flush's own runs, the lanes' reveals, and the landings' held runs
    // are collected apart and ordered below.
    const own = this._queues;
    // The passes that read this frame's stagings as the screen read held
    // writes if it parked: the lane seam re-derives them on the committed
    // world (a lane's runs wait this round).

    this._queues = [[], []];
    let shown: QueueItem[][] | null = null;
    if (ahead === null) landReady();
    else shown = ahead._display(t, own, landReady);
    // The store folds the pending backings whose container nodes committed
    // — this flush's, or a landing's (store/store.ts installs it).
    storeCommitHook?.();
    // Marks declared outside a transaction: the flush that carried them
    // parked (something async below) — the window is the frame's, the marks
    // are its transaction's; else they release at the seam, verdict-only,
    // nothing to show (affects.ts).
    const live = t && liveTx(t);
    releaseAmbientMarksHook?.(live);
    // The effect phase: lane work first (displayed ahead of the frame), then
    // this flush's runs, then the runs the landings held from earlier
    // flushes — as one pass would have queued them (#3540: a shell
    // re-derived at the landing before a boundary swap held since the
    // write; #3528: a display-ahead swap before the count it is shown
    // beside). A parked frame's runs wait with its transaction instead: the
    // effect phase applies a committed frame.
    const parked = live !== null;
    // Attribution hook: this flush found its transaction incomplete — its
    // writes stay staged, its runs are stashed below. Before the effect
    // phase (the lanes' display-ahead runs are the visible acknowledgers);
    // `holdEnd` fires after it (`flush`).
    if (__OBSERVE__ && parked && attrHooks !== null) {
      attrHooks.holdStart(live!);
      holding = true;
    }
    for (let i = 0; i < 2; i++) {
      if (parked) append(live!._queues[i], own[i]);
      // The plain flush — no reveal, no landing, not parked — has nothing to
      // order around its own runs: they are the queue as they stand (the
      // same array, not a copy; `run` takes it whole). Every other seam
      // builds the ordered queue above.
      this._queues[i] =
        parked || shown !== null || this._queues[i].length
          ? (shown !== null ? shown[i] : []).concat(parked ? [] : own[i], this._queues[i])
          : own[i];
    }
    if (deferredZombies.length !== 0) {
      // Survivors are the displayed frame of a held pass: they rerun for the
      // live write, parents before children.
      const zombies = deferredZombies.splice(0).sort((a, b) => a._height - b._height);
      for (let i = 0; i < zombies.length; i++) {
        if (!(zombies[i]._flags & REACTIVE_DISPOSED)) recompute(zombies[i]);
      }
    }
    // Boundaries: readers that settled, landed or died this flush are
    // dropped; a fallback with none left reveals next round.
    boundarySeamHook?.();
  }
  run(type: number) {
    const effects = this._queues[type - 1];
    if (effects.length) {
      this._queues[type - 1] = [];
      runQueue(effects, type);
    }
  }
  enqueue(type: number, fn: QueueItem): void {
    // Lane work's runs are the lane's: they run at its reveal, not with
    // the frame (which may park). A lane pass that read the frame's own
    // staging is the frame's (`recompute` passes null): its run waits with
    // the frame. So is a run given a transaction that is not a lane (a
    // first run born held, `effect()`).
    if (type) this._queues[type - 1].push(fn);
    schedule();
  }
  /** Status reaching the root: pending is absorbed (the root mount defers —
   * dev records it for the ASYNC_OUTSIDE_LOADING_BOUNDARY FYI); an error is
   * unhandled (`false` → the caller halts).
   *
   * L2: this is where a transaction is registered. Pending that reaches an
   * observer (a render effect: the frame) is a frame that cannot show — the
   * flush parks, and the transaction waits on the flight while a frame
   * derives from it (`blocked`). Pending nobody observes holds nothing: a
   * memo in flight that no frame reads is not a frame waiting. (Base: the
   * queue's `_asyncReporters`, INV-3's one registration site.)
   *
   * A boundary between the observer and the root (boundaries.ts) is asked
   * first: a fallback catches what is not ready under it, and the root
   * never hears of it. */
  notify(node: Computed<any>, mask: number, flags: number, error?: any): boolean {
    if (ahead !== null && ahead._planned(node, null)) return true;
    if (catchHook?.(node, flags & mask, error)) return true;
    if (mask & STATUS_PENDING) {
      if (flags & STATUS_PENDING) {
        if (__DEV__ && _enforceLoadingBoundary && !_reportedUnhandledAsync) {
          if (this._running) (_unhandledAsync ??= []).push(node);
          else _hitUnhandledAsync = true;
        }
        // A pass that went pending holds its frame: the async's own
        // synchronous frame is not ready (A15 reveal corollary: a reveal
        // that discovers a flight whose inputs are visible holds and joins
        // it; one whose inputs are held is a stale reader and never gets
        // here — `read` serves it the committed value). The frame's, not the
        // observer's: a render effect belongs to whoever dirtied its pass
        // (A15 shared-hole, #3407) — one held by T1 and re-run by T2's write
        // pends for T2's flight, and the two stay parallel; a frame that is
        // T1's already joined T1 through the write or the memo that made it
        // so. Outside a flush — root setup, a mount — the frame is the
        // mount's: its pending observers are one transaction, and a flight
        // started in it resumes it when it lands (maintainer, #3461: "part
        // of the same one"); what the mount published synchronously stays
        // published. Lane work going pending holds the lane, not the frame:
        // `blocked(lane)` finds it in the lane's staging ("if further async
        // downstream is hit it holds like its own transition").
        joinFuture(null);
      }
      return true;
    }
    return false;
  }
}

/** A15's stale readers: a frame whose LAST pass read a held node as
 * committed re-derives on the landed world. A frame reader (`seat`) does so in
 * the hold, before it lands (`next`); any other, a display copy included, next
 * round, after the commits.
 * One re-derived since (any later pass cleared the bit: in the transaction,
 * or without the held read) owes nothing. A run this transaction stashed
 * for it is void (#3322: an effect has one value slot, and the stale pass
 * overwrote the value that run was for) — the re-derivation's run replaces
 * it. Truthy when an effect re-derives (`land`). */
export function reruns(u: Transaction, seat: boolean): unknown {
  let frame: unknown;
  for (const r of u._reruns.splice(0)) {
    // Read by the frame: prepared in the hold. Any other waits for its commit.
    if (((r._config & (CONFIG_FRAME | CONFIG_DISPLAY)) === CONFIG_FRAME) !== seat) {
      u._reruns.push(r);
      continue;
    }
    // An errored reader's display is its error (D-39): the landing gives it
    // nothing to re-derive, and a re-run would be a read that retries the
    // errored source (#3945) — unless that source is errored no longer: the
    // reader was served a shown error the landing replaces (`throwShown`).
    // Nor is the reader's own error: its pass threw over the committed value
    // of what the landing carries, served as the screen (A10; a lane's node
    // reading its parent's hold, or a pass with no value yet reading a
    // staging, `stagedScreen`) — the landing is the new answer, and the
    // reader re-derives on it (A15; D-39). A first load read so has no other
    // run: its error would stay the screen (async-gen 91501 #1158, #119).
    // A boundary's structure (its tree, its output: CONFIG_FRAME, no effect
    // type) re-derives all the same: what it read as the screen is the
    // content the landing replaces, and only its pass links the new content
    // whose recovery must reach it (D-3, D-39, #4405).
    const s = (r._x?._error as any)?.source;
    if (
      r._flags & REACTIVE_DISPOSED ||
      (r._statusFlags & STATUS_ERROR &&
        ((r as any)._type || !(r._config & CONFIG_FRAME)) &&
        s !== r &&
        (s?._statusFlags ?? STATUS_ERROR) & STATUS_ERROR)
    )
      continue;
    if (r._flags & REACTIVE_FRAME_READ) {
      // A memo re-deriving its own error holds the release as an effect
      // does (`land`): run first, the held runs showed that error beside a
      // frame about to replace it (#4407; #4284: the grouping never changes
      // the screen). So does a memo the landing holds (CONFIG_HELD: its
      // staged value is in this frame): the held runs read it, so shown
      // first they showed the stale pass the re-derivation replaces — one
      // frame reveals the change (F-1, A15; #4648). And any other: a memo
      // that asks, or one over it (D-25: a memo over a verdict memo is a
      // verdict reader), was served the screen and asked the screen's
      // question (F-6, S-51); it asks the landed world's now — the held
      // runs park with that flight, never shown beside the answer it
      // replaces.
      frame = 1;
      // A lane's reveal leaves the mark to the transaction: a reader that
      // also read a held node as committed (`staleReader`) still observes
      // that flight until it re-runs — cleared here, the transaction landed
      // at this seam with the flight up and voided the reveal's run (#4397).
      r._flags &= ~REACTIVE_FRAME_READ;
      if (ahead !== null) (r as any)._modified = false;
      // Its frame is replaced by the re-derivation: a run one of its
      // children queued this flush (re-run by the same landing) is for the
      // frame being replaced — void too (#3404).
      // A frame flight the seam parked (verdict.ts `r5`, R5) asked the
      // question this landing would: adopted, it is asked once (F-9).

      enqueueSub(r);
    }
  }
  return frame;
}

/** A hold whose next round is its own: the readers its landing would replace
 * run in it first, and one landing commits all of it. */
let next: Transaction | null = null;

/** Lands every transaction no frame is waiting on. */
function landReady(): boolean {
  let any = false;
  for (let k = transactions.length - 1; next === null && k >= 0; k--) {
    const u = transactions[k];
    if (blocked(u)) continue;
    // What it served the screen is prepared in it before it lands (`next`).
    if (reruns(u, true)) {
      next = u;
      break;
    }
    // A landed transaction holds nothing (#5161): the flush stops calling
    // `u` its own before its lanes end and its commits run. A cleanup an
    // earlier landing ran can have opened it; a callback either step runs
    // (a cleanup, a guess's `equals`) that starts an action must start a
    // transaction of its own, not merge into `u` (#5233).
    if (flushTransaction && resolveTx(flushTransaction) === u) flushTransaction = null;
    transactions.splice(k, 1);

    land(u);
    any = true;
    // A landing's commits can dispose a zombie a transaction judged above
    // was blocked on (#3463: live "until the commit that disposes it") —
    // judge them again.
    k = transactions.length;
  }
  return any;
}

/** The landing: the held frame becomes the frame. */
function land(u: Transaction): void {
  // Attribution hook: judged complete — its held writes commit next
  // (`_nodes` still lists them).
  if (__OBSERVE__ && attrHooks !== null) attrHooks.transitionSettled(u);
  if (ahead !== null) ahead._landed(u);
  const frame = reruns(u, false);
  if (releaseMarksHook && u._marks !== null) releaseMarksHook(u._marks);
  // Old children die in the commits (cleanups first), then the stashed
  // effects run ahead of this flush's own. A node a lane took over since
  // (a guess written over the staged truth) is the lane's to land.
  for (let i = 0; i < u._nodes.length; i++) {
    const n = u._nodes[i];
    if (n._x!._transaction === null || txOf(n) !== u) continue;
    n._x!._transaction = null;
    commitPendingNode(n);
  }
  // The frame's readers ran in the hold (`next`), so its runs show now. A
  // display copy re-derives next round, on what landed: the held runs wait for
  // it (D-9, #4071), ahead of its own, and park with it if it asks again.
  if (ahead !== null && frame) globalQueue._queues[1].push(() => releaseQueues(u));
  else releaseQueues(u);
}

/** The held runs join this flush's effect phase after its own runs (the
 * landing's re-passes, in height order): the frame's effects run as one
 * pass would have queued them — a shell re-derived at the landing before a
 * boundary swap held since the write (#3540's log order). */
export function releaseQueues(u: Transaction): void {
  for (let i = 0; i < 2; i++) {
    append(globalQueue._queues[i], u._queues[i]);
    u._queues[i] = [];
  }
}

/** `a.push(...b)` without the argument-count limit. */
function append<T>(a: T[], b: T[]): void {
  for (let i = 0; i < b.length; i++) a.push(b[i]);
}

/** Nodes staged this flush (`_pendingValue` set), committed at its end. */
export const pendingNodes: Signal<any>[] = [];
/** A15's stale reader: `c` was served the committed value of a node `t`
 * holds (a render effect, a verdict reader, lane work) and is re-derived
 * after `t`'s landing (`_reruns`). Called per read of a held node, so `t`'s
 * list holds one entry per such read, not one per pass: `reruns` re-runs the
 * reader at its first entry and skips the rest by the cleared flag. (A dedupe
 * here costs ~17-30 B minified in every client bundle, which the 10 KB
 * compiled floor cannot take; the repeats are inert and short-lived — the
 * list empties at the landing.) */
export function staleReader(c: Computed<any>, t: Transaction): void {
  // On each hold the pass reads committed from: one pass can read two (a memo
  // the flush's hold stages, a row another action's hold keeps), and each
  // landing re-runs it. Guarded by the flag alone, the reader was listed on
  // the first hold only and missed the second's landing (#4932).
  t._reruns.push(c);
  c._flags |= REACTIVE_FRAME_READ;
}

export function queuePendingNode(node: Signal<any>): void {
  if (__DEV__) lastStagedNodeName = (node as any)._name ?? null;
  pendingNodes.push(node);
  if (!globalQueue._running) markUnflushedStaged(); // A28
  if (__OBSERVE__ && attrHooks !== null) attrHooks.staged(node);
}

// Dev-only attribution for the flush loop guard (#3140): when the guard
// trips, naming what the loop kept chewing on lets the app author attribute
// the runaway without patching dist.
let lastStagedNodeName: string | null = null;

/** §12d: bumped by every recompute and every new subscriber edge. A node's
 * staged-rewrite skip is sound only while NOTHING recomputed or linked since
 * its last notify — a mid-batch pull can clean a marked subscriber, and a
 * skipped re-write would leave it stale. */
export let notifyEpoch = 0;
export function bumpNotifyEpoch(): void {
  notifyEpoch++;
}

export function insertSubs(node: Signal<any> | Computed<any>): void {
  // §12d: stamp before walking — setSignal's staged-rewrite fast path skips
  // the next walk for this node while the epoch holds (marking is idempotent).
  node._notifiedAt = notifyEpoch;
  if (ahead !== null && node._config & CONFIG_DISPLAY) ahead._differs(node);
  // Presence bits gate the optional-slot probes (see constants.ts): one
  // masked read of the always-present _config instead of missing-property
  // lookups in the hottest notify loop.
  const cfg = (node as any)._config as number;
  const hasSnapshot =
    (cfg & CONFIG_HAS_SNAPSHOT) !== 0 && (node as any)._x?._snapshotValue !== undefined;

  // Observe-tier fan-out: this walk visits every subscriber edge anyway, so
  // the graph-size count is one local increment here and no field anywhere.
  let fanOut = 0;
  for (let s = node._subs; s !== null; s = s._nextSub) {
    const sub = s._sub;
    if (__OBSERVE__) fanOut++;
    // Missed-wake latch (#3037): this write is landing while the subscriber
    // is mid-recompute (a nested pull committing beneath its reads), and the
    // heap refuses RECOMPUTING nodes. A gen-current link means the pass
    // already validated this dep — the value it read is now stale — so latch
    // for recompute's tail to reschedule. Untouched links need no latch (the
    // pass either re-reads them fresh or trims them), and neither does the
    // tail link: it is the read IN FLIGHT — read() links before it pulls, so
    // this very commit is what that read returns.
    // A signal's read returned before any write to it — the pass's own
    // owned write to what it just read is a missed wake too (F-10).
    if (
      sub._flags & REACTIVE_RECOMPUTING_DEPS &&
      s._gen === sub._depGen &&
      (s !== sub._depsTail || !(node as Computed<any>)._fn)
    )
      sub._flags |= REACTIVE_MISSED_WAKE;
    if (hasSnapshot && sub._config & CONFIG_IN_SNAPSHOT_SCOPE) {
      sub._flags |= REACTIVE_SNAPSHOT_STALE;
      continue;
    }
    enqueueSub(sub);
    if (sub._flags & REACTIVE_OWNER_READS) markNode(sub._parent as Computed<any>, REACTIVE_CHECK);
  }
  if (__OBSERVE__ && fanOut >= GRAPH_SIZE_WARN_AT) noteFanOut(node, fanOut);
}

/** Every flight `c` waits on is a `refresh()` re-ask (`_reask`): its own,
 * with no sources, or each source's, through a source that waits on
 * another's flight (a projection over the re-asked memo, #4824). The
 * propagated copies can form a cycle: two keyed projections whose derives
 * each read a row lent from the other's store are each pending on the
 * other's derive (D-1, D-9: a read of a pending leaf is pending on it), and
 * both on the real flight (#4969). A source already walked adds no flight of
 * its own; the flights at the ends of the walk decide. */
export function reasks(c: Computed<any>, seen: Set<Computed<any>> = new NewSet()): boolean {
  return [...(c._x!._pendingSources ?? [c])].every(p =>
    p === c ? p._x!._reask : seen.has(p) || (seen.add(p), reasks(p, seen))
  );
}

/** An effect owes a run: marked, and queued in its phase. */
export function queueEffectRun(node: any): void {
  node._modified = true;
  globalQueue.enqueue(node._type, node);
}

/** A staged value becomes the node's value: truthy when one was staged. */
export function applyStaged(n: Signal<any>): unknown {
  return (
    n._pendingValue !== NOT_PENDING &&
    ((n._value = n._pendingValue), (n._pendingValue = NOT_PENDING))
  );
}

function superseded(n: Computed<unknown>): boolean {
  return (
    !(n._statusFlags & STATUS_UNINITIALIZED) &&
    !!n._x?._inFlight &&
    !n._x._reask &&
    ((n._pendingValue = NOT_PENDING), true)
  );
}
export function commitPendingNode(n: Signal<any> & Partial<Computed<unknown>>): void {
  // L2: the commit is where a pass, held or not, stops being uncommitted —
  // unless it has no answer yet. A pass still in flight (pending, nothing
  // staged) stays uncommitted: a re-pass disposes its children on the spot,
  // and the frame it parked stays the frame until a pass of this node
  // commits a value.
  if (!n._fn) {
    n._config &= ~(CONFIG_STAGED | CONFIG_HELD);
    applyStaged(n);
    return;
  }
  // Computeds only from here (`_statusFlags` is not a signal field). A
  // commit beneath a flight publishes its inputs (A15 reveal corollary,
  // #3305): a reveal of it must observe, not show the pre-flight value.
  // A staged answer to a question a later pass of this hold replaced, its
  // own flight up for the new one, is not the frame's: the hold lands on the
  // answer to its own question (F-2, 2026-11-12) — the node stays in flight
  // on the committed value, and the stale staging goes.
  // (A cold helper: inline, the arm cost the commit loop its inlining.)
  const inFlight =
    (n._statusFlags! & STATUS_PENDING) !== 0 &&
    (n._pendingValue === NOT_PENDING || superseded(n as Computed<unknown>));
  const err = n._config & CONFIG_STAGED_ERROR;
  // An answer commits: the error it replaces leaves the display (D-41).
  if (!inFlight && n._x) n._x._shownError = null;
  n._config = inFlight
    ? (n._config & ~(CONFIG_HELD | CONFIG_HELD_FRAME)) | CONFIG_INPUTS_PUBLISHED
    : n._config &
      ~(
        CONFIG_HELD |
        CONFIG_HELD_FRAME |
        CONFIG_STAGED |
        CONFIG_INPUTS_PUBLISHED |
        CONFIG_STAGED_ERROR
      );
  // D-41: the staged answer is an error — published now, when a value would
  // show, through the ordinary error path (`stageError`).
  if (err) {
    const e = n._pendingValue;
    n._pendingValue = NOT_PENDING;
    notifyStatus(n as Computed<unknown>, STATUS_ERROR, e);
  } else if (applyStaged(n)) {
    // A node born staged (recompute) initializes at this commit.
    n._statusFlags! &= ~STATUS_UNINITIALIZED;
    // The A28 stash goes with the landed value's commit.
    if (n._x != null) n._x._flushed = NOT_PENDING;
    // An effect with a staged value was born held (L2): its first run is
    // this commit's, not its creation's (A29) — queue it now.
    if ((n as any)._type && (n as any)._type !== EFFECT_TRACKED) queueEffectRun(n);
  }
  // The committed value is the first observable answer for a loading-window
  // node — the window closes here, not at compute time (#2990). Unconditional
  // store to an always-present computed slot.
  n._loading = false;
  // A quiet re-ask's classification survives its landing and dies with its
  // commit (#3178): verdict-quiet through the reveal. (The sweep of a node
  // still in flight is not a landing.) Staged value or not: a store derive's
  // landing stages nothing on the node (the leaves took it), and a flag left
  // set read the next new question as a re-ask (F-9, D-34, #5253).
  if (!inFlight && n._x) n._x._reask = false;
  n._flags! &= ~REACTIVE_MANUAL_WRITE;
  // The dependencies of the pass that produced the value are the frame's now:
  // the previous frame's tail goes (A30, #3410; `recompute` left it for a
  // staged pass). Only after a clean pass: `_error` is cleared by a clean
  // pass or by the node's own landing (whose pass was clean), so a set
  // `_error` means the last pass threw, kept its full list, and `_depsTail`
  // marks where it stopped.
  if (n._x?._error == null) trimStaleDeps(n as Computed<unknown>);
  if (!(n._statusFlags! & STATUS_PENDING)) n._statusFlags! &= ~STATUS_UNINITIALIZED;
  // L2: the children this commit publishes are the frame's now — the frame
  // they replace, parked by the pass (`recompute`), goes.
  if (!inFlight && n._x && (n._x._pendingFirstChild !== null || n._x._pendingDisposal !== null))
    // Under its node, as the cleanups would have run inside the pass that
    // replaced them (#4165, #5459).
    runWithOwner(n as Computed<unknown>, () =>
      disposeChildren(n as Computed<unknown>, false, true)
    );
}

function commitPendingNodes() {
  for (let i = 0; i < pendingNodes.length; i++) {
    const n = pendingNodes[i];
    // A node a lane pass re-staged this round is the lane's to reveal; one
    // a transaction holds (born held by a mainline pass, `passTx`) is that
    // transaction's to commit, at its landing.
    if (!(n._config & CONFIG_HELD)) commitPendingNode(n);
  }
  pendingNodes.length = 0;
}

export const globalQueue = new GlobalQueue();

/**
 * Synchronously processes the pending reactive queue, or runs `fn` in a synchronous
 * flush scope before draining the queue.
 *
 * Reactive updates are normally batched onto the microtask queue, so multiple
 * writes in a row collapse into a single update pass. Call `flush()` when you
 * need to *observe* the result of those writes synchronously — most commonly
 * in tests, but also at the boundary of imperative integration code. Pass a
 * callback when the writes themselves should bypass microtask scheduling and
 * drain synchronously when the callback returns.
 *
 * @example
 * ```ts
 * const [count, setCount] = createSignal(0);
 * const doubled = createMemo(() => count() * 2);
 *
 * setCount(5);
 * flush();
 * expect(doubled()).toBe(10);
 *
 * flush(() => setCount(6));
 * expect(doubled()).toBe(12);
 *
 * // Nested flushes drain at each level:
 * flush(() => {
 *   setCount(7);
 *   flush(() => setCount(8)); // inner drain — effects fire here
 *   // outer continues with up-to-date state
 * });
 * ```
 */
export function flush(): void;
export function flush<T>(fn: () => T): T;
export function flush<T>(fn?: () => T): T | void {
  if (actionDepth > 0) {
    if (__DEV__) {
      throw new Error(
        "[FLUSH_IN_ACTION] flush() inside an action body is not allowed. An action's writes are held in its " +
          "transaction and commit when the action settles: flush() cannot reveal them, and draining here would " +
          "detach the writes that follow from the transaction. Remove the flush(); to observe the result, read " +
          "after the action resolves."
      );
    }
    return fn ? fn() : undefined;
  }
  if (fn) {
    syncDepth++;
    try {
      return fn();
    } finally {
      // Decrement even if the drain throws (a throwing effect): a leaked
      // syncDepth would stop `schedule()` from ever queuing a microtask again.
      try {
        flush();
      } finally {
        syncDepth--;
      }
    }
  }
  if (globalQueue._running) {
    if (__DEV__ && inTrackedQueueCallback) {
      throw new Error(
        "Cannot call flush() from inside onSettled or createTrackedEffect. flush() is not reentrant there. " +
          "Writes made here are processed in the same flush's continuation; to force a drain afterwards, defer it: queueMicrotask(() => flush())."
      );
    }
    if (__DEV__ && inEffectCallback) {
      const message =
        "[FLUSH_IN_EFFECT_CALLBACK] flush() called from inside an effect callback is a no-op: the flush that runs effects is already in progress. " +
        "Writes made here are processed in the same flush's continuation; to force a drain afterwards, defer it: queueMicrotask(() => flush()).";
      reportDiagnostic(
        emitDiagnostic({
          code: "FLUSH_IN_EFFECT_CALLBACK",
          kind: "lifecycle",
          severity: "warn",
          message
        })
      );
    }
    return;
  }
  if (halted) return;
  let count = 0;
  // Attribution: whether this call drained anything, so `flushEnd` fires once
  // per real drain and never for a no-op call. The declaration is dead in
  // prod (its only write is behind __OBSERVE__) and rollup drops it.
  let drained = false;
  // The drain's opening instant, under the loop's own condition so it fires
  // exactly when `flushEnd` below will. Outside every try (see the rule in
  // attribution-hooks.ts).
  if (__OBSERVE__ && attrHooks !== null && scheduled) attrHooks.flushStart();
  while (scheduled) {
    if (__DEV__ && ++count === 1e5) {
      rethrowCleanupError(true);
      // Attribution beats a bare guard (#3140): say what kept the loop alive.
      throw new Error(
        `Potential Infinite Loop Detected. Kept alive by scheduled work${
          lastStagedNodeName ? `; last staged node: ${lastStagedNodeName}` : ""
        }`
      );
    }
    globalQueue.flush();
    if (__OBSERVE__) drained = true;
  }
  // Outside every try in this function (see the rule in attribution-hooks.ts):
  // the drain loop above is the one place all scheduled work funnels through,
  // so this is the "committed and effects ran" instant for everything the
  // loop processed.
  if (__OBSERVE__ && drained && attrHooks !== null) attrHooks.flushEnd();
  // A cleanup that threw during the drain, now that the drain is complete
  // (owner.ts).
  rethrowCleanupError();
}

/** Dev-only: the DOM event current when the running effect queue started,
 * or `ANY_EVENT` outside one. Read once per queue rather than once per
 * effect (the getter is costly under jsdom); no event starts or ends between
 * two effects of one synchronous queue (#4235). */
export let queueEvent: unknown = ANY_EVENT;

function runQueue(queue: QueueItem[], type: number): void {
  if (__DEV__) {
    const prev = queueEvent;
    queueEvent = dispatchingEvent();
    try {
      for (let i = 0; i < queue.length; i++) runItem(queue[i], type);
    } finally {
      queueEvent = prev;
    }
    return;
  }
  for (const item of queue) runItem(item, type);
}
function runItem(item: QueueItem, type: number): void {
  typeof item === "function" ? item(type) : GlobalQueue._runEffect(item, type);
}
