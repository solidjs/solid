// The prototype behind the signatures of @solidjs/signals, for code written against that package:
// the other thread's random harness (/mnt/project-files/random-harness-2027-01-01) and the repository's own tests.
// One engine for the module (TURNS_ENGINE_PER_ROOT=1: a new one at every top-level createRoot).
// Modelling choices, all stated in the reports:
// - mapArray rows are keyed by value.
// - createEffect is a render effect (the prototype has no separate user-effect phase).
// - An effect callback's returned cleanup runs before the next callback and at disposal.
// - Everything else that @solidjs/signals exports and the prototype lacks throws Unsupported when called.
import { createEngine } from "../engine.mjs";
const env = typeof process !== "undefined" ? process.env : {};
const make = () => createEngine({ autoFlush: true });
let e = make();
export class Unsupported extends Error { constructor(name) { super("UNSUPPORTED by the prototype: " + name); this.unsupported = true; } }
const missing = name => (...a) => { throw new Unsupported(name); };
const opts = o => (o && typeof o === "object" ? o : {});
let depth = 0;
export const createRoot = fn => {
  if (env.TURNS_ENGINE_PER_ROOT && !depth) e = make();
  let r; depth++;
  try { r = e.createRoot(() => fn(() => r.dispose())); } finally { depth--; }
  return r.value;
};
export const createSignal = (v, o) => { if (typeof v === "function") throw new Unsupported("createSignal(fn)"); return e.createSignal(v, opts(o).name); };
export const createMemo = (fn, o) => e.createMemo(fn, opts(o).name, opts(o).equals === false ? () => false : opts(o).equals);
const effect = (fn, cb, name) => {
  if (typeof cb !== "function") return e.createRenderEffect(fn, null, name);
  let clean, prev;
  e.onCleanup(() => { if (clean) { const c = clean; clean = undefined; c(); } });
  e.createRenderEffect(fn, v => { if (clean) { const c = clean; clean = undefined; c(); } const r = cb(v, prev); prev = v; if (typeof r === "function") clean = r; }, name);
};
export const createRenderEffect = (fn, cb, o) => (env.LEAF ? e.createEffect(fn, cb) : effect(fn, cb, opts(o).name));
export const createEffect = (fn, cb, o) => { if (cb && typeof cb === "object") throw new Unsupported("createEffect with an error handler"); return effect(fn, cb, opts(o).name); };
export const flush = () => e.flush();
export const onCleanup = f => e.onCleanup(f);
export const createOptimistic = (v, o) => e.createOptimistic(v, opts(o).name, opts(o).equals);
export const action = g => (...a) => e.action(g)(...a).finished;
export const mapArray = (list, fn, o) => { if (o && (o.keyed === false || o.fallback)) throw new Unsupported("mapArray options"); return e.mapList(list, fn, x => x); };
export const latest = f => e.latest(f);
export const isPending = f => e.isPending(f);
export const refresh = f => { if (typeof f !== "function" || !f.node) throw new Unsupported("refresh of something that is not an accessor"); return e.refresh(f); };
export const untrack = f => e.untrack(f);
export const debugOwed = () => e.debug.owed();
export const debug = () => e.debug;
export class NotReadyError extends Error {}
for (const name of []) ;
const names = "ContextNotFoundError DEV MergeView NoOwnerError OBSERVE OmitView TimeoutError actionDepth affects checkForeignOwnerless clearSnapshots clock configureClientErrors createContext createDeferred createErrorBoundary createLoadingBoundary createOptimisticStore createOwner createProjection createReaction createRevealOrder createStore createTrackedEffect deep enableExternalSource enforceLoadingBoundary flatten forgetThrownRead from getContext getNextChildId getObserver getOwner hasStaticKeys heldRead isDisposed isEqual isHidden isStatic isWrappable markRaw markSnapshotScope merge mergeSources mergeView omit omitView onFlush onSettled peekNextChildId reconcile releaseSnapshotScope repeat resetErrorHalt resolve resolvedTable runAsSolidCopy runRefCallback runWithOwner setConsoleFooter setContext setReadWatch setSignalIdentities setSnapshotCapture setSwapHook setWriteHook signalName snapshot sourceGet sourceHas sourceKeys sourceOwners storeHasFamily storeHasOptimisticFamily storeIsShallow storeName storePath strictReadTracked until verdict viewOf";
export const unsupportedNames = names.split(" ");

export const ContextNotFoundError = missing("ContextNotFoundError");
export const DEV = undefined;
export const MergeView = missing("MergeView");
export const NoOwnerError = missing("NoOwnerError");
export const OBSERVE = undefined;
export const OmitView = missing("OmitView");
export const TimeoutError = missing("TimeoutError");
export const actionDepth = missing("actionDepth");
export const affects = missing("affects");
export const checkForeignOwnerless = missing("checkForeignOwnerless");
export const clearSnapshots = missing("clearSnapshots");
export const clock = missing("clock");
export const configureClientErrors = missing("configureClientErrors");
export const createContext = missing("createContext");
export const createDeferred = missing("createDeferred");
export const createErrorBoundary = missing("createErrorBoundary");
export const createLoadingBoundary = missing("createLoadingBoundary");
export const createOptimisticStore = missing("createOptimisticStore");
export const createOwner = missing("createOwner");
export const createProjection = missing("createProjection");
export const createReaction = missing("createReaction");
export const createRevealOrder = missing("createRevealOrder");
export const createStore = missing("createStore");
export const createTrackedEffect = missing("createTrackedEffect");
export const deep = missing("deep");
export const enableExternalSource = missing("enableExternalSource");
export const enforceLoadingBoundary = missing("enforceLoadingBoundary");
export const flatten = missing("flatten");
export const forgetThrownRead = missing("forgetThrownRead");
export const from = missing("from");
export const getContext = missing("getContext");
export const getNextChildId = missing("getNextChildId");
export const getObserver = missing("getObserver");
export const getOwner = missing("getOwner");
export const hasStaticKeys = missing("hasStaticKeys");
export const heldRead = missing("heldRead");
export const isDisposed = missing("isDisposed");
export const isEqual = missing("isEqual");
export const isHidden = missing("isHidden");
export const isStatic = missing("isStatic");
export const isWrappable = missing("isWrappable");
export const markRaw = missing("markRaw");
export const markSnapshotScope = missing("markSnapshotScope");
export const merge = missing("merge");
export const mergeSources = missing("mergeSources");
export const mergeView = missing("mergeView");
export const omit = missing("omit");
export const omitView = missing("omitView");
export const onFlush = missing("onFlush");
export const onSettled = missing("onSettled");
export const peekNextChildId = missing("peekNextChildId");
export const reconcile = missing("reconcile");
export const releaseSnapshotScope = missing("releaseSnapshotScope");
export const repeat = missing("repeat");
export const resetErrorHalt = missing("resetErrorHalt");
export const resolve = missing("resolve");
export const resolvedTable = missing("resolvedTable");
export const runAsSolidCopy = missing("runAsSolidCopy");
export const runRefCallback = missing("runRefCallback");
export const runWithOwner = missing("runWithOwner");
export const setConsoleFooter = missing("setConsoleFooter");
export const setContext = missing("setContext");
export const setReadWatch = missing("setReadWatch");
export const setSignalIdentities = missing("setSignalIdentities");
export const setSnapshotCapture = missing("setSnapshotCapture");
export const setSwapHook = missing("setSwapHook");
export const setWriteHook = missing("setWriteHook");
export const signalName = missing("signalName");
export const snapshot = missing("snapshot");
export const sourceGet = missing("sourceGet");
export const sourceHas = missing("sourceHas");
export const sourceKeys = missing("sourceKeys");
export const sourceOwners = missing("sourceOwners");
export const storeHasFamily = missing("storeHasFamily");
export const storeHasOptimisticFamily = missing("storeHasOptimisticFamily");
export const storeIsShallow = missing("storeIsShallow");
export const storeName = missing("storeName");
export const storePath = missing("storePath");
export const strictReadTracked = missing("strictReadTracked");
export const until = missing("until");
export const verdict = missing("verdict");
export const viewOf = missing("viewOf");
