// src/core/error.ts
var NotReadyError = class extends Error {
  constructor(source) {
    const ErrorCtor = Error;
    const limit = ErrorCtor.stackTraceLimit;
    if (limit) ErrorCtor.stackTraceLimit = 0;
    super();
    if (limit) ErrorCtor.stackTraceLimit = limit;
    this.source = source;
  }
};
var StatusError = class extends Error {
  constructor(source, original) {
    try {
      var message = String(
        original instanceof Error ? original.message : original
      );
    } catch {
    }
    super(message, { cause: original });
    this.source = source;
  }
};
function unwrapStatusError(error) {
  return error instanceof StatusError ? error.cause : error;
}
var TimeoutError = class extends Error {
  constructor(message = "Timed out waiting for condition") {
    super(message);
    this.name = "TimeoutError";
  }
};
var NoOwnerError = class extends Error {
  constructor() {
    super(false ? "Context can only be accessed under a reactive root." : "");
  }
};
var ContextNotFoundError = class extends Error {
  constructor() {
    super(false ? contextNotFoundMessage(arguments[0], arguments[1]) : "");
  }
};

// src/core/constants.ts
var REACTIVE_NONE = 0;
var REACTIVE_CHECK = 1 << 0;
var REACTIVE_DIRTY = 1 << 1;
var REACTIVE_RECOMPUTING_DEPS = 1 << 2;
var REACTIVE_IN_HEAP = 1 << 3;
var REACTIVE_IN_HEAP_HEIGHT = 1 << 4;
var REACTIVE_ZOMBIE = 1 << 5;
var REACTIVE_DISPOSED = 1 << 6;
var REACTIVE_JOINED = 1 << 7;
var REACTIVE_SNAPSHOT_STALE = 1 << 8;
var REACTIVE_LAZY = 1 << 9;
var REACTIVE_MANUAL_WRITE = 1 << 10;
var REACTIVE_FRAME_READ = 1 << 11;
var REACTIVE_MISSED_WAKE = 1 << 12;
var REACTIVE_REASK = 1 << 13;
var REACTIVE_STAGED_READ = 1 << 14;
var REACTIVE_PROBED = 1 << 15;
var REACTIVE_LANE_DIRTY = 1 << 16;
var REACTIVE_LANE_READ = 1 << 17;
var REACTIVE_SCREEN_READ = 1 << 18;
var REACTIVE_PROBE_UNANSWERED = 1 << 19;
var REACTIVE_WINDOW = 1 << 21;
var REACTIVE_AHEAD = 1 << 20;
var REACTIVE_RELEASE_AFTER = 1 << 22;
var REACTIVE_OWNER_READS = 1 << 23;
var WINDOW_KINDS = 24;
var CONFIG_OWNED_WRITE = 1 << 0;
var CONFIG_NO_SNAPSHOT = 1 << 1;
var CONFIG_TRANSPARENT = 1 << 2;
var CONFIG_IN_SNAPSHOT_SCOPE = 1 << 3;
var CONFIG_CHILDREN_FORBIDDEN = 1 << 4;
var CONFIG_AUTO_DISPOSE = 1 << 5;
var CONFIG_SYNC = 1 << 6;
var CONFIG_STAGED = 1 << 7;
var CONFIG_HELD = 1 << 8;
var CONFIG_HELD_FRAME = 1 << 20;
var CONFIG_INPUTS_PUBLISHED = 1 << 10;
var CONFIG_OVERRIDE = 1 << 11;
var CONFIG_SLOT_NODE = 1 << 12;
var CONFIG_MANUAL_WRITE = 1 << 18;
var CONFIG_STAGED_ERROR = 1 << 21;
var CONFIG_GUESS = 1 << 13;
var CONFIG_VERDICT = 1 << 15;
var CONFIG_REDERIVE = 1 << 14;
var CONFIG_LAGS = 1 << 19;
var CONFIG_AUTHORITATIVE = 1 << 17;
var CONFIG_HAS_SNAPSHOT = 1 << 9;
var CONFIG_FRESH_READ = 1 << 16;
var CONFIG_PROMOTED = 1 << 22;
var CONFIG_PLUMBING = 1 << 25;
var CONFIG_WIDE = 1 << 26;
var CONFIG_SUPERSEDES = 1 << 27;
var CONFIG_KEY_BAG = 1 << 28;
var CONFIG_FRAME = 1 << 23;
var CONFIG_MOUNT_AHEAD = 1 << 24;
var CONFIG_ASYNC = 1 << 29;
var CONFIG_OWN_PROBE = REACTIVE_WINDOW << 9;
var CONFIG_AHEAD = REACTIVE_AHEAD << 11;
var STATUS_NONE = 0;
var STATUS_PENDING = 1 << 0;
var STATUS_ERROR = 1 << 1;
var STATUS_UNINITIALIZED = 1 << 2;
var STATUS_NO_VALUE = 1 << 3;
var CAUGHT_REARMED = 2;
var EFFECT_RENDER = 1;
var EFFECT_USER = 2;
var EFFECT_TRACKED = 3;
var NOT_PENDING = {};
var NO_SNAPSHOT = {};
var SUPPORTS_PROXY = typeof Proxy === "function";
var defaultContext = {};
var $REFRESH = Symbol("refresh");
var NewSet = Set;
var EVENT_HANDLER_READ = "an event handler expression";

// src/core/copies.ts
var COPY = { rooted: false };
var warned = false;
var shared;
if (false) {
  shared = globalThis.Solid$$copies ||= { copies: 0, running: void 0 };
  shared.copies++;
}
function warnOnce(detail) {
  if (warned) return;
  warned = true;
  console.warn(
    `You appear to have multiple instances of Solid: ${detail} Make sure every package resolves the same solid-js (e.g. \`resolve.dedupe\` in Vite) and that libraries keep solid-js external.`
  );
}
function enterCopy() {
  if (true) return COPY;
  const prev = shared.running;
  if (prev !== COPY) shared.running = COPY;
  return prev;
}
function exitCopy(prev) {
  if (prev !== COPY) shared.running = prev;
}
function runAsSolidCopy(fn) {
  if (true) return fn();
  const prev = enterCopy();
  try {
    return fn();
  } finally {
    exitCopy(prev);
  }
}
function checkForeignOwnerless() {
  if (true) return;
  const running = shared.running;
  if (running && running !== COPY)
    warnOnce(
      "a component or useContext() from one copy ran inside a component rendered by another, so it has no owner and will not react or find its providers."
    );
}

// src/core/attribution-hooks.ts
var attrHooks = null;
var INSTALLED = Symbol.for("@solidjs/signals/observe/attribution");

// src/core/dev.ts
if (false)
  throw new Error("@solidjs/signals: __DEV__ requires __OBSERVE__ (dev is a superset of observe)");
var consoleFooter;
var footeredCodes = /* @__PURE__ */ new Set();
function setConsoleFooter(footer) {
  if (true) return;
  consoleFooter = footer;
  footeredCodes.clear();
}
var RECORDS = Symbol.for("@solidjs/signals/observe/records");
var OBSERVE = false ? {
  diagnostics,
  records: recordsChannel(),
  attribution: attributionSlot,
  // Replaced by solid-js's server entry (see `ServerObserve`); on the
  // client the slot stays this placeholder. The cast: the interface is
  // empty HERE and gains its members by augmentation downstream.
  server: {},
  exclude(owner) {
    markedOwners.set(owner, true);
    hasExclusions = true;
  },
  include(owner) {
    markedOwners.set(owner, false);
  },
  isExcluded,
  ownerPath
} : void 0;
var rootReaper = false ? new FinalizationRegistry((ref) => liveRoots.delete(ref)) : null;
var thrownReads = /* @__PURE__ */ new WeakMap();
function runningPass() {
  const c = context;
  return c?._root ? c._parentComputed : c;
}
function forgetThrownRead() {
  if (true) return;
  const c = runningPass();
  if (c !== null) thrownReads.delete(c);
}

// src/core/owner.ts
function markDisposal(el) {
  let child2 = el._firstChild;
  while (child2) {
    child2._flags |= REACTIVE_ZOMBIE;
    markDisposal(child2);
    child2 = child2._nextSibling;
  }
}
function dispose(node) {
  node._config &= ~CONFIG_AUTO_DISPOSE;
  unobserved(node);
}
var cleanupError;
function runCleanup(fn) {
  try {
    fn();
  } catch (e) {
    if (false) forgetThrownRead();
    cleanupError ||= [e];
    schedule();
  }
}
function rethrowCleanupError(drop) {
  const error = cleanupError;
  cleanupError = void 0;
  if (error && !drop) throw error[0];
}
function unlink(node) {
  const prev = node._prevSibling;
  const next = node._nextSibling;
  if (false)
    assertInvariant(
      prev !== null || node._parent._firstChild === node,
      "owner-chain-head",
      "head node is not parent._firstChild \u2014 a node was spliced while flagged live but not in the chain (see #3543)"
    );
  if (prev !== null) prev._nextSibling = next;
  else node._parent._firstChild = next;
  if (next !== null) next._prevSibling = prev;
  node._prevSibling = null;
}
function disposeChildren(node, self = false, zombie) {
  const flags = node._flags;
  if (flags & REACTIVE_DISPOSED) return;
  if (self) {
    if (!zombie && node._x !== null && (node._x._pendingFirstChild !== null || node._x._pendingDisposal !== null))
      disposeChildren(node, false, true);
    node._flags = flags | REACTIVE_DISPOSED;
    if (false) unregisterRoot(node);
    if (false) clearSignals(node);
    if (node._fn) {
      clearInFlight(node);
      if (node._statusFlags & STATUS_PENDING && node._x?._transaction != null || flags & REACTIVE_FRAME_READ || pendingNodes.length)
        schedule();
    }
  }
  let child2 = zombie ? node._x._pendingFirstChild : node._firstChild;
  if (zombie) node._x._pendingFirstChild = null;
  else node._firstChild = null;
  while (child2) {
    child2._config &= ~CONFIG_AUTO_DISPOSE;
    deleteFromHeap(child2, dirtyQueue);
    clearDeps(child2);
    child2._prevSibling = child2;
    disposeChildren(child2, true);
    child2 = child2._nextSibling;
  }
  if (!zombie) node._childCount = 0;
  if (self && !zombie && !(flags & REACTIVE_ZOMBIE) && node._parent !== null && !(node._parent._flags & REACTIVE_DISPOSED)) {
    unlink(node);
  }
  runDisposal(node, zombie);
  if (self && node._cleanup) {
    const effectCleanup = node._cleanup;
    node._cleanup = void 0;
    const was = false ? enterDisposal(false) : null;
    runCleanup(effectCleanup);
    if (false) exitDisposal(was);
  }
}
function linkChild(parent, node) {
  const head = parent._firstChild;
  node._prevSibling = null;
  node._nextSibling = head;
  if (head !== null) head._prevSibling = node;
  parent._firstChild = node;
}
function runDisposal(node, zombie) {
  const disposal = zombie ? node._x._pendingDisposal : node._disposal;
  if (!disposal) return;
  if (zombie) node._x._pendingDisposal = null;
  else node._disposal = null;
  const was = false ? enterDisposal(node) : null;
  if (Array.isArray(disposal)) {
    for (let i = disposal.length - 1; i >= 0; i--) {
      runCleanup(disposal[i]);
    }
  } else {
    runCleanup(disposal);
  }
  if (false) exitDisposal(was);
}
function childId(counter, consume) {
  while (counter._config & CONFIG_TRANSPARENT && counter._parent) counter = counter._parent;
  if (counter.id != null)
    return formatId(counter.id, consume ? counter._childCount++ : counter._childCount);
  throw false ? new Error("Cannot get child id from owner without an id") : new Error();
}
function getNextChildId(owner) {
  return childId(owner, true);
}
function inheritId(options, transparent, parent) {
  if (false) {
    ancestorEntry = null;
    reportDiagnostic(
      emitDiagnostic(
        {
          code: "RUN_WITH_ANCESTOR_OWNER",
          kind: "owner",
          severity: "warn",
          message: "[RUN_WITH_ANCESTOR_OWNER] runWithOwner created a computation on an ancestor of the code that is running. It is not disposed with that code, and its place among the ancestor's children depends on when it ran, which shifts hydration ids. Make the owner up front (const scope = createRoot(() => getOwner())) and run the lazy work under it.",
          ownerId: parent.id,
          ownerName: parent._name
        },
        parent
      )
    );
  }
  return options?.id ?? (transparent ? parent?.id : parent?.id != null ? getNextChildId(parent) : void 0);
}
function peekNextChildId(owner) {
  return childId(owner, false);
}
function formatId(prefix, id) {
  const num = id.toString(36), len = num.length - 1;
  return prefix + (len ? String.fromCharCode(64 + len) : "") + num;
}
function getObserver() {
  return tracking ? context : null;
}
function getOwner() {
  return context;
}
function cleanup(fn, owner = context) {
  if (!owner) return fn;
  if (!owner._disposal) owner._disposal = fn;
  else if (Array.isArray(owner._disposal)) owner._disposal.push(fn);
  else owner._disposal = [owner._disposal, fn];
  return fn;
}
function isDisposed(node) {
  return !!(node._flags & REACTIVE_DISPOSED);
}
function park(r) {
  const c = r._parentComputed, x = c?._flags & REACTIVE_RECOMPUTING_DEPS && !(r._flags & REACTIVE_DISPOSED) && ext(c);
  if (x) {
    unlink(r);
    r._flags |= REACTIVE_ZOMBIE;
    r._parent = c;
    markDisposal(r);
    r._nextSibling = x._pendingFirstChild;
    return x._pendingFirstChild = r;
  }
}
function disposeRootSelf(self = true) {
  if (self && park(this)) return;
  disposeChildren(this, self);
  if (cleanupError && !globalQueue._running) rethrowCleanupError();
}
function createOwner(options) {
  const parent = context;
  const transparent = options?.transparent ?? false;
  const owner = false ? {
    id: inheritId(options, transparent, parent),
    _config: transparent ? CONFIG_TRANSPARENT : 0,
    // Present from birth: disposeChildren marks death here on roots too, and
    // a first store of a missing property is a shape transition plus a
    // properties-store allocation per root — on a 100×4 table teardown that
    // was 12 KB and most of disposal's time.
    _flags: REACTIVE_NONE,
    _root: true,
    _parentComputed: creatorPass(parent),
    _firstChild: null,
    _nextSibling: null,
    _prevSibling: null,
    _disposal: null,
    _context: parent?._context || defaultContext,
    _childCount: 0,
    _x: null,
    _parent: parent,
    dispose: disposeRootSelf,
    _name: void 0,
    _loc: void 0
  } : {
    id: inheritId(options, transparent, parent),
    _config: transparent ? CONFIG_TRANSPARENT : 0,
    // Present from birth: disposeChildren marks death here on roots too, and
    // a first store of a missing property is a shape transition plus a
    // properties-store allocation per root — on a 100×4 table teardown that
    // was 12 KB and most of disposal's time.
    _flags: REACTIVE_NONE,
    _root: true,
    _parentComputed: creatorPass(parent),
    _firstChild: null,
    _nextSibling: null,
    _prevSibling: null,
    _disposal: null,
    _context: parent?._context || defaultContext,
    _childCount: 0,
    _x: null,
    _parent: parent,
    dispose: disposeRootSelf
  };
  if (false) {
    emitDiagnostic({
      code: "PRIMITIVE_IN_FORBIDDEN_SCOPE",
      kind: "lifecycle",
      severity: "error",
      message: PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE,
      ownerId: parent.id,
      ownerName: parent._name
    });
    throw new Error(PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE);
  }
  if (false) assertNotInEffectCallback();
  if (parent) linkChild(parent, owner);
  else if (false) registerRoot(owner);
  if (false) DEV.hooks.onOwner?.(owner);
  return owner;
}
function createRoot(init, options) {
  const owner = createOwner(options);
  if (false) markCopyRooted();
  return runWithOwner(
    owner,
    init,
    disposeRootSelf.bind(owner, true)
  );
}

// src/core/scheduler.ts
var laneReadHook = null;
var laneStageHook = null;
var laneOutcomeHook = null;
var laneWriteHook = null;
var applyGuessesHook = null;
var laneSeamsHook = null;
var laneCorrectionsHook = null;
var endLanesHook = null;
var lanesBlockedHook = null;
var laneAdoptHook = null;
var r5Hook = null;
var laneServedHook = null;
var guessing = false;
function armGuessing() {
  guessing = true;
}
function installLaneHooks(read2, stage, write3, seams, end, blocked2, served2) {
  laneReadHook = read2;
  laneStageHook = stage;
  laneWriteHook = write3;
  laneSeamsHook = seams;
  endLanesHook = end;
  lanesBlockedHook = (t) => {
    const prev = judge;
    judge ??= t;
    const r = blocked2(t);
    judge = prev;
    return r;
  };
  laneServedHook = served2;
}
function installGuessHooks(outcome, applyGuesses2, corrections) {
  laneOutcomeHook = outcome;
  applyGuessesHook = applyGuesses2;
  laneCorrectionsHook = corrections;
}
var catchHook = null;
var freshHook = null;
var hiddenHook = null;
var boundarySeamHook = null;
var heldRunHook = null;
function installBoundaryHooks(caught2, fresh2, hidden, seam, heldRun2) {
  catchHook = caught2;
  freshHook = fresh2;
  hiddenHook = hidden;
  boundarySeamHook = seam;
  heldRunHook = heldRun2;
}
var swapHook = null;
function setSwapHook(fn) {
  swapHook = fn;
}
function isHidden(node) {
  return !!hiddenHook?.(node);
}
var storeParkHook = null;
var storeCommitHook = null;
function installStoreHooks(park3, commit) {
  storeParkHook = park3;
  storeCommitHook = commit;
}
var releaseMarksHook = null;
var releaseAmbientMarksHook = null;
function installMarkHooks(release4, releaseAmbient) {
  releaseMarksHook = release4;
  releaseAmbientMarksHook = releaseAmbient;
}
var observeFlightHook = null;
var holdWorkHook = null;
var stageMarkHook = null;
var keepReadersHook = null;
var attachHook = null;
var holdStagingHook = null;
var revertHook = null;
var passHook = null;
function installVerdictHooks(observeFlight2, holdWork2, stageMark2, keepReaders2, attach, holdStaging2, adopt, r52, revert2, pass2) {
  revertHook = revert2;
  passHook = pass2;
  observeFlightHook = observeFlight2;
  holdWorkHook = holdWork2;
  stageMarkHook = stageMark2;
  keepReadersHook = keepReaders2;
  attachHook = attach;
  holdStagingHook = holdStaging2;
  laneAdoptHook = adopt;
  r5Hook = r52;
}
var wireExternalSourceHook = void 0;
var externalUntrackHook = void 0;
function setExternalHooks(wire, untrack2) {
  wireExternalSourceHook = wire;
  externalUntrackHook = untrack2;
}
var transactions = [];
function newTransaction(lane, parent = null) {
  const t = {
    _nodes: [],
    _queues: [[], []],
    _reruns: [],
    _into: null,
    _parent: parent,
    _lane: lane,
    _verdict: null,
    _open: 0,
    _acted: false,
    _links: null,
    _shown: false,
    _held: false,
    _marks: null
  };
  if (!lane) transactions.push(t);
  return t;
}
var passLane = null;
function setPassLane(l) {
  passLane = l;
}
function zombieState(el) {
  let o = el._parent;
  while (o._flags & REACTIVE_ZOMBIE) o = o._parent;
  return (o._config & (CONFIG_OVERRIDE | CONFIG_GUESS)) === CONFIG_OVERRIDE || o._type && o._x?._transaction?._lane ? 1 : o._config & CONFIG_HELD ? 0 : 2;
}
var flushTransaction = null;
var passTx = null;
function joinPassTx(t, own) {
  if (globalQueue._running && !own || flushTransaction !== null) return joinFuture(t);
  if (passTx === null) passTx = resolveTx(t);
  else merge(resolveTx(t), passTx);
  schedule();
}
function txOf(n) {
  return n._x._transaction = resolveTx(n._x._transaction);
}
function liveTx(t) {
  t = resolveTx(t);
  return transactions.indexOf(t) !== -1 ? t : null;
}
function resolveTx(t) {
  while (t._into !== null) t = t._into;
  return t;
}
function dropFlushTx() {
  for (let i = adopted.length - 2; i >= 0; i -= 2) {
    const t = adopted[i], f = t._into;
    t._into = null;
    f._open -= t._open;
    f._acted = adopted[i + 1];
    unappend(f._nodes, t._nodes);
    unappend(f._queues[0], t._queues[0]);
    unappend(f._queues[1], t._queues[1]);
    unappend(f._reruns, t._reruns);
    unappend(f._marks, t._marks);
    transactions.push(t);
  }
  adopted.length = 0;
  flushTransaction = null;
}
function unappend(into, own) {
  if (own) for (let j = own.length; j--; ) into.splice(into.lastIndexOf(own[j]) >>> 0, 1);
}
function joinFuture(t) {
  if (laneStageHook && t?._lane) return;
  const l = t && liveTx(t), f = flushTransaction;
  if (f === null) {
    if (t === null || l) flushTransaction = l || newTransaction(false);
  } else if (l) merge(l, f);
  if (!globalQueue._running) schedule();
}
var adopted = [];
function merge(t, f) {
  t = resolveTx(t);
  f = resolveTx(f);
  if (t === f || t._lane || f._lane) return;
  if (false) attrHooks.transitionMerged(f, t);
  if (observeFlightHook && adopter) adopted.push(t, f._acted);
  t._into = f;
  f._open += t._open;
  f._acted ||= t._acted;
  f._guessed ||= t._guessed;
  append(f._nodes, t._nodes);
  append(f._queues[0], t._queues[0]);
  append(f._queues[1], t._queues[1]);
  append(f._reruns, t._reruns);
  if (t._marks !== null) append(f._marks ??= [], t._marks);
  transactions.splice(transactions.indexOf(t), 1);
}
function blocked(t) {
  return t._open !== 0 || blockedBy(t._nodes, t) || !!lanesBlockedHook?.(t);
}
var judge = null;
function ownFlights(t, memosOnly) {
  return blockedBy(t._nodes, t, memosOnly ? ownMemoSource : ownSource);
}
function ownMemoSource(n, t) {
  return !n._type && ownSource(n, t);
}
function ownSource(n, t) {
  const sources = n._x?._pendingSources;
  if (sources === void 0) return true;
  for (const s of sources) {
    const u = s._x?._transaction;
    if (u == null || resolveTx(u) === t) return true;
  }
  return false;
}
function blockedBy(nodes, owner, own) {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (!(n._statusFlags & STATUS_PENDING) || n._flags & REACTIVE_DISPOSED || n._config & CONFIG_GUESS || n._x._transaction !== null && txOf(n) !== owner || own && !own(n, owner) || // A guess lane's member waiting on re-asks only (`reasks`) keeps what
    // it shows, and a `refresh()` holds nothing new (D-34 ¶3): it does not
    // keep the lane's other work off the screen (#4834: a memo over the
    // shown guess and a fresh answer stayed on its stale committed value).
    guessing && owner._lane && n._x._pendingSources && reasks(n))
      continue;
    if (n._type === EFFECT_RENDER) {
      if (!(observeFlightHook && n._config & CONFIG_AHEAD && !owner._lane) && onScreen(n, judge ?? owner))
        return true;
      continue;
    }
    for (let s = n._subs; s !== null; s = s._nextSub) {
      const r = s._sub;
      if ((r._type === EFFECT_RENDER && r._statusFlags & STATUS_PENDING && !(observeFlightHook && r._config & CONFIG_AHEAD && !owner._lane) || r._flags & REACTIVE_FRAME_READ || r._config & CONFIG_REDERIVE && r._statusFlags === STATUS_PENDING) && (s._gen === r._depGen || r._x?._error != null) && !(r._flags & REACTIVE_DISPOSED) && onScreen(r, judge ?? owner))
        return true;
    }
  }
  return false;
}
function onScreen(r, t) {
  return !hiddenHook?.(r) && !(r._flags & REACTIVE_ZOMBIE && removalStagedBy(r, t));
}
function removalStagedBy(o, t) {
  while (o?._flags & REACTIVE_ZOMBIE) o = o._parent;
  return o?._config & CONFIG_HELD && o._x?._transaction != null && txOf(o) === resolveTx(t);
}
var heldTrims = [];
function heldTrim(el) {
  heldTrims.push(el);
}
var deferredZombies = [];
function deferZombie(el) {
  deleteFromHeap(el, dirtyQueue);
  el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
  deferredZombies.push(el);
}
function holdNode(n, t) {
  n._config |= CONFIG_HELD;
  list(n, t);
}
function list(n, t) {
  const x = ext(n);
  if (x._transaction === t) return;
  x._transaction = t;
  t._nodes.push(n);
  if (false) attrHooks.staged(n);
}
function holdFrame(owner, t) {
  for (let c = owner._firstChild; c !== null; c = c._nextSibling) {
    if (c._x?._transaction?._lane) continue;
    if (c._fn !== void 0) {
      if (!(c._config & CONFIG_HELD)) holdNode(c, t);
      c._config |= CONFIG_HELD_FRAME;
    }
    holdFrame(c, t);
  }
}
function heldUnder(owner, t, fn) {
  for (let c = owner._firstChild; c !== null; c = c._nextSibling) {
    if ((c._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD && txOf(c) !== t)
      fn(c);
    heldUnder(c, t, fn);
  }
}
function unhold(n) {
  n._x._transaction = null;
  n._config &= ~CONFIG_HELD;
}
var dirtyQueue = {
  _heap: new Array(2e3).fill(void 0),
  _marked: false,
  _min: 0,
  _max: 0
};
var clock = 0;
var scheduled = false;
var halted = false;
var haltNotified = false;
var syncDepth = 0;
var _enforceLoadingBoundary = false;
var _reportedUnhandledAsync = false;
function enforceLoadingBoundary(enabled) {
  _enforceLoadingBoundary = enabled;
  if (enabled) _reportedUnhandledAsync = false;
  if (false) {
    _hitUnhandledAsync = false;
    if (_unhandledAsync !== null) _unhandledAsync.length = 0;
  }
}
var actionDepth = 0;
function enterAction() {
  actionDepth++;
}
function exitAction() {
  actionDepth--;
}
var question = 0;
var questions = 0;
function setQuestion(q) {
  question = q;
}
function nextQuestion() {
  return ++questions;
}
var MAINLINE_QUESTION = 2147483647;
var ANY_EVENT = {};
function schedule() {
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
var ROOT_ERROR_HOOK = Symbol.for("solid-js/root-error-hook");
var HALTED = "[REACTIVITY_HALTED]";
function haltReactivity(cause) {
  if (halted) return;
  halted = true;
  rethrowCleanupError(true);
  let message = HALTED;
  if (false) {
    message += " An uncaught error halted the reactive system. No further updates will be processed. Handle errors with <Errored> or treat this as a crash.";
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
  const report = cause !== void 0 && globalThis.reportError;
  report || cause === void 0 ? console.error(message) : console.error(message, cause);
  report && report(cause);
}
function notifyHalted() {
  if (haltNotified) return;
  haltNotified = true;
  console.error(
    false ? "[REACTIVITY_HALTED] Update ignored: the reactive system was halted by an earlier uncaught error." + haltedAt : HALTED
  );
}
function resetErrorHalt() {
  halted = false;
  haltNotified = false;
  if (false) haltedAt = "";
  if (scheduled) {
    scheduled = false;
    schedule();
  }
}
var GlobalQueue = class _GlobalQueue {
  _queues = [[], []];
  _running = false;
  flush() {
    if (this._running) return;
    this._running = true;
    resyncUnflushedCompanions();
    passLane = null;
    passTx = null;
    try {
      sweepDormant();
      if (revertHook) revertHook();
      runHeap(dirtyQueue, _GlobalQueue._update);
      this.settle();
      clock++;
      if (false) {
        for (let i = 0; i < _unhandledAsync.length; i++) {
          const n = _unhandledAsync[i];
          if (n._statusFlags & STATUS_PENDING && !(n._flags & REACTIVE_DISPOSED) && !hiddenHook?.(n) && resetUnhandledAsync()) {
            reportOutsideLoadingBoundary(n);
            break;
          }
        }
        _unhandledAsync.length = 0;
      }
      scheduled = dirtyQueue._max >= dirtyQueue._min || pendingNodes.length !== 0;
      this.run(EFFECT_RENDER);
      this.run(EFFECT_USER);
      if (false) {
        holding = false;
        attrHooks.holdEnd();
      }
      if (false) {
        devCheckQuiescent(
          (n) => pendingNodes.includes(n) || (n._config & (CONFIG_HELD | CONFIG_OVERRIDE)) !== 0
        );
      }
      if (false) DEV.hooks.onUpdate?.();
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
  settle() {
    if (laneCorrectionsHook?.()) runHeap(dirtyQueue, _GlobalQueue._update);
    const joined = flushTransaction;
    flushTransaction = null;
    applyGuessesHook?.(joined);
    const t = joined !== null && !joined._lane ? resolveTx(joined) : null;
    if (t !== null) {
      const count = pendingNodes.length;
      for (let i = 0; i < count; i++) {
        const n = pendingNodes[i];
        if (!(n._config & (CONFIG_HELD | CONFIG_OVERRIDE)) && (n._x === null || n._x._transaction === null || !n._x._transaction._lane)) {
          if (n._pendingValue === NOT_PENDING && n._statusFlags & STATUS_UNINITIALIZED && n._type !== EFFECT_RENDER)
            continue;
          if (n._pendingValue !== NOT_PENDING && !(n._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) && n._x?._pendingFirstChild == null && n._x?._pendingDisposal == null && // A recovery to the last good value is a change of answer
          // (D-41): the error it replaces stays the display until it
          // commits, so it is held, not netted.
          !n._x?._shownError && // The comparator last: a pass that created children (an object
          // owning a fresh async memo, #4111) must not have it read them.
          // A NotReady read there is a change (`isSame`).
          isSame(n, n._value, n._pendingValue)) {
            if (n._x) n._x._reask = false;
            n._pendingValue = NOT_PENDING;
            n._config &= ~CONFIG_STAGED;
            continue;
          }
          holdNode(n, t);
        } else if (guessing && n._config & CONFIG_GUESS)
          merge(txOf(n)._parent, t);
        if (n._config & CONFIG_STAGED) holdFrame(n, t);
      }
      pendingNodes.length = 0;
      storeParkHook?.(t);
      const zombies = deferredZombies.splice(0);
      if (observeFlightHook) {
        zombies.sort((a, b) => a._height - b._height);
        for (const z of zombies) {
          const s = z._subs;
          if ((z._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE)) === REACTIVE_ZOMBIE && z._config & CONFIG_VERDICT && !(s && s._sub === z._parent && !s._nextSub) && !(laneStageHook && zombieState(z) === 1))
            recompute(z);
        }
      }
    } else {
      commitPendingNodes();
      for (let i = 0; i < heldTrims.length; i++) {
        const t2 = heldTrims[i];
        if (t2._x?._error == null && !t2._modified) trimStaleDeps(t2);
      }
    }
    if (heldTrims.length) heldTrims.length = 0;
    const own = this._queues;
    let lanes2 = null;
    if (laneSeamsHook) {
      this._queues = lanes2 = [[], []];
      laneSeamsHook(t);
      if (stagedReaders.length) stagedReaders.length = 0;
    }
    this._queues = [[], []];
    for (let k = transactions.length - 1; k >= 0; k--) {
      const u = transactions[k];
      if (blocked(u)) continue;
      if (flushTransaction && resolveTx(flushTransaction) === u) flushTransaction = null;
      transactions.splice(k, 1);
      endLanesHook?.(u);
      land(u);
      k = transactions.length;
    }
    storeCommitHook?.();
    const live2 = t && liveTx(t);
    releaseAmbientMarksHook?.(live2);
    const parked = live2 !== null;
    if (false) {
      attrHooks.holdStart(live2);
      holding = true;
    }
    for (let i = 0; i < 2; i++) {
      if (parked) append(live2._queues[i], own[i]);
      this._queues[i] = parked || lanes2?.[i].length || this._queues[i].length ? (lanes2 ? lanes2[i] : []).concat(parked ? [] : own[i], this._queues[i]) : own[i];
    }
    if (deferredZombies.length !== 0) {
      const zombies = deferredZombies.splice(0).sort((a, b) => a._height - b._height);
      for (let i = 0; i < zombies.length; i++) {
        if (!(zombies[i]._flags & REACTIVE_DISPOSED)) recompute(zombies[i]);
      }
    }
    boundarySeamHook?.();
  }
  run(type) {
    const effects = this._queues[type - 1];
    if (effects.length) {
      this._queues[type - 1] = [];
      runQueue(effects, type);
    }
  }
  enqueue(type, fn, lane = passLane) {
    if (type) (lane?._lane ? lane : this)._queues[type - 1].push(fn);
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
  notify(node, mask, flags, error) {
    if (catchHook?.(node, flags & mask, error)) return true;
    if (mask & STATUS_PENDING) {
      if (flags & STATUS_PENDING) {
        if (false) {
          if (this._running) (_unhandledAsync ??= []).push(node);
          else _hitUnhandledAsync = true;
        }
        if (passLane === null) joinFuture(null);
      }
      return true;
    }
    return false;
  }
};
function reruns(u) {
  let frame;
  for (let i = 0; i < u._reruns.length; i++) {
    const r = u._reruns[i];
    const s = r._x?._error?.source;
    if (r._flags & REACTIVE_DISPOSED || r._statusFlags & STATUS_ERROR && (r._type || !(r._config & CONFIG_FRAME)) && s !== r && (s?._statusFlags ?? STATUS_ERROR) & STATUS_ERROR)
      continue;
    if (r._flags & REACTIVE_FRAME_READ || observeFlightHook && r._config & CONFIG_VERDICT) {
      frame = 1;
      if (!u._lane) r._flags &= ~REACTIVE_FRAME_READ;
      r._modified = false;
      for (let c = r._firstChild; c !== null; c = c._nextSibling)
        if (c._type) c._modified = false;
      laneAdoptHook?.(r);
      enqueueSub(r);
    }
  }
  u._reruns.length = 0;
  return frame;
}
function land(u) {
  if (false) attrHooks.transitionSettled(u);
  const frame = reruns(u);
  if (releaseMarksHook && u._marks !== null) releaseMarksHook(u._marks);
  for (let i = 0; i < u._nodes.length; i++) {
    const n = u._nodes[i];
    if (n._x._transaction === null || txOf(n) !== u) continue;
    n._x._transaction = null;
    commitPendingNode(n);
  }
  if (frame) globalQueue._queues[1].push(() => releaseQueues(u));
  else releaseQueues(u);
}
function releaseQueues(u) {
  for (let i = 0; i < 2; i++) {
    append(globalQueue._queues[i], u._queues[i]);
    u._queues[i] = [];
  }
}
function append(a, b) {
  for (let i = 0; i < b.length; i++) a.push(b[i]);
}
var pendingNodes = [];
var heldRewrites = [];
var stagedReaders = [];
function staleReader(c, t) {
  t._reruns.push(c);
  c._flags |= REACTIVE_FRAME_READ;
}
function queuePendingNode(node) {
  if (false) lastStagedNodeName = node._name ?? null;
  pendingNodes.push(node);
  if (!globalQueue._running) markUnflushedStaged();
  if (false) attrHooks.staged(node);
}
var notifyEpoch = 0;
function bumpNotifyEpoch() {
  notifyEpoch++;
}
function insertSubs(node) {
  node._notifiedAt = notifyEpoch;
  const cfg = node._config;
  const hasSnapshot = (cfg & CONFIG_HAS_SNAPSHOT) !== 0 && node._x?._snapshotValue !== void 0;
  let fanOut = 0;
  for (let s = node._subs; s !== null; s = s._nextSub) {
    const sub = s._sub;
    if (false) fanOut++;
    if (sub._flags & REACTIVE_RECOMPUTING_DEPS && s._gen === sub._depGen && (s !== sub._depsTail || !node._fn))
      sub._flags |= REACTIVE_MISSED_WAKE;
    if (hasSnapshot && sub._config & CONFIG_IN_SNAPSHOT_SCOPE) {
      sub._flags |= REACTIVE_SNAPSHOT_STALE;
      continue;
    }
    enqueueSub(sub);
    if (sub._flags & REACTIVE_OWNER_READS) markNode(sub._parent, REACTIVE_CHECK);
  }
  if (false) noteFanOut(node, fanOut);
}
function reasks(c, seen = new NewSet()) {
  return [...c._x._pendingSources ?? [c]].every(
    (p) => p === c ? p._x._reask : seen.has(p) || (seen.add(p), reasks(p, seen))
  );
}
function laneDirty(node, l) {
  insertSubs(node);
  for (let s = node._subs; s !== null; s = s._nextSub) {
    const c = s._sub;
    let t = c._x?._transaction, render = c._type === EFFECT_RENDER;
    if ((c._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) === STATUS_PENDING && !(c._config & CONFIG_OVERRIDE) && (reasks(c) || !c._type && t && !t._lane && resolveTx(t) === resolveTx(l._parent)))
      list(c, t = l);
    if (render && node._config & CONFIG_VERDICT)
      c._config |= CONFIG_VERDICT, c._flags &= ~REACTIVE_LANE_DIRTY;
    if (t?._lane ? sameLane(t, l) || c._flags & REACTIVE_ZOMBIE : c._type)
      c._flags |= REACTIVE_LANE_DIRTY;
  }
}
function queueEffectRun(node) {
  node._modified = true;
  globalQueue.enqueue(
    node._type,
    node._boundRunEffect ??= GlobalQueue._runEffect.bind(null, node)
  );
}
function sameLane(a, b) {
  return a === b || a._links !== null && a._links === b._links;
}
function applyStaged(n) {
  return n._pendingValue !== NOT_PENDING && (n._value = n._pendingValue, n._pendingValue = NOT_PENDING);
}
function superseded(n) {
  return !(n._statusFlags & STATUS_UNINITIALIZED) && !!n._x?._inFlight && !n._x._reask && (n._pendingValue = NOT_PENDING, true);
}
function commitPendingNode(n) {
  if (!n._fn) {
    n._config &= ~(CONFIG_STAGED | CONFIG_HELD);
    applyStaged(n);
    return;
  }
  const inFlight3 = (n._statusFlags & STATUS_PENDING) !== 0 && (n._pendingValue === NOT_PENDING || superseded(n));
  const err = n._config & CONFIG_STAGED_ERROR;
  if (!inFlight3 && n._x) n._x._shownError = null;
  n._config = inFlight3 ? n._config & ~(CONFIG_HELD | CONFIG_HELD_FRAME) | CONFIG_INPUTS_PUBLISHED : n._config & ~(CONFIG_HELD | CONFIG_HELD_FRAME | CONFIG_STAGED | CONFIG_INPUTS_PUBLISHED | CONFIG_STAGED_ERROR);
  if (err) {
    const e = n._pendingValue;
    n._pendingValue = NOT_PENDING;
    n._time = clock + 1;
    notifyStatus(n, STATUS_ERROR, e);
  } else if (applyStaged(n)) {
    n._statusFlags &= ~STATUS_UNINITIALIZED;
    if (n._x != null) n._x._flushed = NOT_PENDING;
    if (n._type && n._type !== EFFECT_TRACKED) queueEffectRun(n);
  }
  n._loading = false;
  if (!inFlight3 && n._x) n._x._reask = false;
  n._flags &= ~REACTIVE_MANUAL_WRITE;
  if (n._x?._error == null) trimStaleDeps(n);
  if (!(n._statusFlags & STATUS_PENDING)) n._statusFlags &= ~STATUS_UNINITIALIZED;
  if (!inFlight3 && n._x && (n._x._pendingFirstChild !== null || n._x._pendingDisposal !== null))
    runWithOwner(
      n,
      () => disposeChildren(n, false, true)
    );
}
function commitPendingNodes() {
  for (let i = 0; i < pendingNodes.length; i++) {
    const n = pendingNodes[i];
    if (!(n._config & (CONFIG_OVERRIDE | CONFIG_HELD))) commitPendingNode(n);
  }
  pendingNodes.length = 0;
}
var globalQueue = new GlobalQueue();
function flush(fn) {
  if (actionDepth > 0) {
    if (false) {
      throw new Error(
        "[FLUSH_IN_ACTION] flush() inside an action body is not allowed. An action's writes are held in its transaction and commit when the action settles: flush() cannot reveal them, and draining here would detach the writes that follow from the transaction. Remove the flush(); to observe the result, read after the action resolves."
      );
    }
    return fn ? fn() : void 0;
  }
  if (fn) {
    syncDepth++;
    try {
      return fn();
    } finally {
      try {
        flush();
      } finally {
        syncDepth--;
      }
    }
  }
  if (globalQueue._running) {
    if (false) {
      throw new Error(
        "Cannot call flush() from inside onSettled or createTrackedEffect. flush() is not reentrant there. Writes made here are processed in the same flush's continuation; to force a drain afterwards, defer it: queueMicrotask(() => flush())."
      );
    }
    if (false) {
      const message = "[FLUSH_IN_EFFECT_CALLBACK] flush() called from inside an effect callback is a no-op: the flush that runs effects is already in progress. Writes made here are processed in the same flush's continuation; to force a drain afterwards, defer it: queueMicrotask(() => flush()).";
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
  let drained = false;
  if (false) attrHooks.flushStart();
  while (scheduled) {
    if (false) {
      rethrowCleanupError(true);
      throw new Error(
        `Potential Infinite Loop Detected. Kept alive by scheduled work${lastStagedNodeName ? `; last staged node: ${lastStagedNodeName}` : ""}`
      );
    }
    globalQueue.flush();
    if (false) drained = true;
  }
  if (false) attrHooks.flushEnd();
  rethrowCleanupError();
}
function runQueue(queue, type) {
  if (false) {
    const prev = queueEvent;
    queueEvent = dispatchingEvent();
    try {
      for (let i = 0; i < queue.length; i++) queue[i](type);
    } finally {
      queueEvent = prev;
    }
    return;
  }
  for (let i = 0; i < queue.length; i++) queue[i](type);
}

// src/core/heap.ts
function enqueueSub(node) {
  if (dirtyQueue._min > node._height) dirtyQueue._min = node._height;
  insertIntoHeap(node, dirtyQueue);
}
function actualInsertIntoHeap(n, heap) {
  const parentHeight = creatorPass(n._parent)?._height ?? -1;
  if (parentHeight >= n._height) n._height = parentHeight + 1;
  const height = n._height;
  const heapAtHeight = heap._heap[height];
  if (heapAtHeight === void 0) heap._heap[height] = n;
  else {
    const tail = heapAtHeight._prevHeap;
    tail._nextHeap = n;
    n._prevHeap = tail;
    heapAtHeight._prevHeap = n;
  }
  if (height > heap._max) heap._max = height;
}
function insertIntoHeap(n, heap) {
  let flags = n._flags;
  if (flags & (REACTIVE_IN_HEAP | REACTIVE_RECOMPUTING_DEPS)) return;
  if (flags & REACTIVE_CHECK) {
    n._flags = flags & ~(REACTIVE_CHECK | REACTIVE_DIRTY) | REACTIVE_DIRTY | REACTIVE_IN_HEAP;
  } else {
    n._flags = flags | REACTIVE_IN_HEAP;
    if (heap._marked) markNode(n);
  }
  if (!(flags & REACTIVE_IN_HEAP_HEIGHT)) actualInsertIntoHeap(n, heap);
}
function insertIntoHeapHeight(n, heap) {
  let flags = n._flags;
  if (flags & (REACTIVE_IN_HEAP | REACTIVE_RECOMPUTING_DEPS | REACTIVE_IN_HEAP_HEIGHT)) return;
  n._flags = flags | REACTIVE_IN_HEAP_HEIGHT;
  actualInsertIntoHeap(n, heap);
}
function deleteFromHeap(n, heap) {
  const flags = n._flags;
  if (!(flags & (REACTIVE_IN_HEAP | REACTIVE_IN_HEAP_HEIGHT))) return;
  n._flags = flags & ~(REACTIVE_IN_HEAP | REACTIVE_IN_HEAP_HEIGHT);
  const height = n._height;
  if (n._prevHeap === n) heap._heap[height] = void 0;
  else {
    const next = n._nextHeap;
    const dhh = heap._heap[height];
    const end = next ?? dhh;
    if (n === dhh) heap._heap[height] = next;
    else n._prevHeap._nextHeap = next;
    end._prevHeap = n._prevHeap;
  }
  n._prevHeap = n;
  n._nextHeap = void 0;
}
function markHeap(heap) {
  if (heap._marked) return;
  heap._marked = true;
  for (let i = 0; i <= heap._max; i++) {
    for (let el = heap._heap[i]; el !== void 0; el = el._nextHeap) {
      if (el._flags & REACTIVE_IN_HEAP) markNode(el);
    }
  }
}
function markNode(el, newState = REACTIVE_DIRTY) {
  const flags = el._flags;
  if ((flags & (REACTIVE_CHECK | REACTIVE_DIRTY)) >= newState) return;
  el._flags = flags & ~(REACTIVE_CHECK | REACTIVE_DIRTY) | newState;
  for (let link2 = el._subs; link2 !== null; link2 = link2._nextSub) {
    markNode(link2._sub, REACTIVE_CHECK);
  }
}
function runHeap(heap, recompute2) {
  heap._marked = false;
  for (heap._min = 0; heap._min <= heap._max; heap._min++) {
    let el = heap._heap[heap._min];
    while (el !== void 0) {
      if (el._flags & REACTIVE_IN_HEAP) recompute2(el);
      else adjustHeight(el, heap);
      el = heap._heap[heap._min];
    }
  }
  heap._max = 0;
}
function adjustHeight(el, heap) {
  deleteFromHeap(el, heap);
  let newHeight = el._height;
  for (let d = el._deps; d; d = d._nextDep) {
    const dep = d._dep;
    if (dep._fn && d._gen === el._depGen && dep._height >= newHeight)
      newHeight = dep._height + 1;
  }
  if (el._height !== newHeight) {
    el._height = newHeight;
    liftOwned(el, newHeight);
    for (let s = el._subs; s !== null; s = s._nextSub)
      if (s._sub !== el._parent) insertIntoHeapHeight(s._sub, heap);
  }
}
function liftOwned(o, h) {
  for (let c = o._firstChild; c; c = c._nextSibling)
    if (c._root) liftOwned(c, h);
    else if (c._height <= h) {
      const f = c._flags & (REACTIVE_IN_HEAP | REACTIVE_IN_HEAP_HEIGHT);
      deleteFromHeap(c, dirtyQueue);
      c._height = h + 1;
      if (f) (f & REACTIVE_IN_HEAP ? insertIntoHeap : insertIntoHeapHeight)(c, dirtyQueue);
      liftOwned(c, h + 1);
    }
}

// src/core/graph.ts
var slotUnobservedHook;
function setSlotUnobserved(fn) {
  slotUnobservedHook = fn;
}
function unlinkSubs(link2) {
  const dep = link2._dep;
  const nextDep = link2._nextDep;
  const nextSub = link2._nextSub;
  const prevSub = link2._prevSub;
  if (nextSub !== null) nextSub._prevSub = prevSub;
  else dep._subsTail = prevSub;
  if (prevSub !== null) prevSub._nextSub = nextSub;
  else {
    dep._subs = nextSub;
    if (nextSub === null) {
      if (dep._config & CONFIG_SLOT_NODE) slotUnobservedHook(dep);
      else if (dep._x?._unobserved) runCleanup(dep._x._unobserved);
      dep._fn && dep._config & CONFIG_AUTO_DISPOSE && !(dep._flags & REACTIVE_ZOMBIE) && !(dep._statusFlags & STATUS_PENDING) && (deferredReleases ? deferredReleases.push(dep) : unobserved(dep));
    }
  }
  return nextDep;
}
function trimStaleDeps(el) {
  const depsTail = el._depsTail;
  let toRemove = depsTail !== null ? depsTail._nextDep : el._deps;
  if (toRemove !== null) {
    do {
      toRemove = unlinkSubs(toRemove);
    } while (toRemove !== null);
    if (depsTail !== null) depsTail._nextDep = null;
    else el._deps = null;
  }
}
function clearDeps(el) {
  if (el._deps) {
    el._depsTail = null;
    trimStaleDeps(el);
  }
}
var deferredReleases = null;
var deferReleases = (list2) => deferredReleases = list2;
function unobserved(el) {
  deleteFromHeap(el, dirtyQueue);
  clearDeps(el);
  disposeChildren(el, true);
}
var dormantNodes = new NewSet();
function sweepDormant() {
  if (dormantNodes.size === 0) return;
  for (const el of dormantNodes) {
    if (!el._subs && el._config & CONFIG_AUTO_DISPOSE && !(el._statusFlags & STATUS_PENDING) && !(el._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE))) {
      unobserved(el);
    }
  }
  dormantNodes.clear();
}
function link(dep, sub) {
  const prevDep = sub._depsTail;
  if (prevDep !== null && prevDep._dep === dep) return;
  let nextDep = null;
  const isRecomputing = sub._flags & REACTIVE_RECOMPUTING_DEPS;
  if (isRecomputing) {
    nextDep = prevDep !== null ? prevDep._nextDep : sub._deps;
    if (nextDep !== null && nextDep._dep === dep) {
      nextDep._gen = sub._depGen;
      return sub._depsTail = nextDep;
    }
  }
  const prevSub = dep._subsTail;
  if (prevSub !== null && prevSub._sub === sub && (!isRecomputing || prevSub._gen === sub._depGen))
    return;
  const newLink = sub._depsTail = dep._subsTail = {
    _dep: dep,
    _sub: sub,
    _nextDep: nextDep,
    _prevSub: prevSub,
    _nextSub: null,
    _gen: sub._depGen
  };
  if (prevDep !== null) prevDep._nextDep = newLink;
  else sub._deps = newLink;
  if (prevSub !== null) prevSub._nextSub = newLink;
  else dep._subs = newLink;
  bumpNotifyEpoch();
}

// src/core/async.ts
function addPendingSource(el, source) {
  if (el._x?._pendingSources?.has(source)) return false;
  (ext(el)._pendingSources ??= new NewSet()).add(source);
  return true;
}
function removePendingSource(el, source) {
  const sources = el._x?._pendingSources;
  if (!sources?.delete(source)) return false;
  if (!sources.size) el._x._pendingSources = void 0;
  return true;
}
function clearInFlight(el) {
  if (el._x !== null) el._x._inFlight = null;
}
function clearPendingSources(el) {
  if (el._x !== null) el._x._pendingSources = void 0;
}
function retryReaches(el, source) {
  for (let d = el._deps; d; d = d._nextDep) {
    const dep = d._dep;
    if (!(dep._flags & REACTIVE_DISPOSED) && (dep === source ? dep._statusFlags & STATUS_PENDING : dep._x?._pendingSources?.has(source)))
      return true;
  }
  return false;
}
function parkLoadingWindow(el, e) {
  ext(el)._blocked = true;
  if (e.source) addPendingSource(el, e.source);
  if (!(el._statusFlags & STATUS_ERROR)) setPendingError(el, e.source, e);
}
function setPendingError(el, source, error) {
  if (!source) {
    if (el._x !== null) el._x._error = null;
    return;
  }
  const current = error instanceof NotReadyError && error.source === source ? error : el._x?._error;
  ext(el)._error = current instanceof NotReadyError && current.source === source ? current : new NotReadyError(source);
}
function forEachDependent(el, fn) {
  for (let s = el._subs; s !== null; s = s._nextSub) fn(s._sub, s);
}
function walkDependents(el, fn) {
  const visited = new NewSet();
  const visit = (node) => {
    const seen = visited.has(node);
    if (fn(node, seen) !== false && !seen) {
      visited.add(node);
      forEachDependent(node, visit);
    }
  };
  forEachDependent(el, visit);
}
function releaseIfSettledUnobserved(node) {
  if (node._fn && node._config & CONFIG_AUTO_DISPOSE && !node._subs && !(node._flags & REACTIVE_ZOMBIE) && !(node._statusFlags & STATUS_PENDING))
    node._flags & REACTIVE_IN_HEAP ? node._flags |= REACTIVE_RELEASE_AFTER : unobserved(node);
}
function releaseSettledDependents(el) {
  let candidates;
  walkDependents(el, (node, seen) => {
    if (!seen && !node._subs && node._config & CONFIG_AUTO_DISPOSE) (candidates ??= []).push(node);
  });
  if (candidates) for (const node of candidates) releaseIfSettledUnobserved(node);
}
function stageError(el, error, inPass) {
  if (!(el._config & CONFIG_HELD || inPass && el._flags & REACTIVE_STAGED_READ && globalQueue._running && !el._fam) || passLane)
    return false;
  clearPendingSources(el);
  if (el._x) el._x._blocked = false;
  if (!((el._statusFlags &= STATUS_ERROR | STATUS_UNINITIALIZED) & STATUS_ERROR))
    setPendingError(el);
  el._pendingValue = error instanceof StatusError ? error : new StatusError(el, error);
  el._config |= CONFIG_STAGED | CONFIG_STAGED_ERROR;
  settlePendingSource(el);
  schedule();
  return true;
}
function settleErroredDependents(el, error) {
  let scheduled2 = false;
  walkDependents(el, (node, seen) => {
    if (!seen && node._x?._error === error) {
      enqueueSub(node);
      scheduled2 = true;
    }
  });
  if (scheduled2) schedule();
}
function settlePendingSource(el, source = el) {
  if (false) {
    const sources = el._x?._pendingSources;
    if (el._statusFlags & STATUS_UNINITIALIZED && el._pendingValue === NOT_PENDING && !el._x?._error && !(sources?.size && (sources.size > 1 || !sources.has(el)))) {
      reportDiagnostic(
        emitDiagnostic(
          {
            code: "SETTLE_WALK_UNINITIALIZED_SOURCE",
            kind: "lifecycle",
            severity: "error",
            message: "[SETTLE_WALK_UNINITIALIZED_SOURCE] settlePendingSource was called on a source that never produced a value. Settling parked readers requires truth to reveal \u2014 an uninitialized source waking its dependents serves them its initial face instead of settled data.",
            ownerId: el.id,
            ownerName: el._name
          },
          el
        )
      );
    }
  }
  removePendingSource(el, source);
  let scheduled2 = false;
  let released;
  walkDependents(el, (node, seen) => {
    if (seen || // Another dependency may still carry the source. Not marked visited: that
    // dependency may be a later branch of this walk.
    source !== el && retryReaches(node, source) || !removePendingSource(node, source))
      return holdWorkHook && (node._config & CONFIG_VERDICT ? enqueueSub(node) : stageMarkHook(node, el)), false;
    node._time = clock;
    const remaining = node._x?._pendingSources?.values().next().value;
    const errored = node._statusFlags & STATUS_ERROR;
    if (remaining) {
      if (!errored) setPendingError(node, remaining);
    } else {
      node._statusFlags &= ~STATUS_PENDING;
      if (!errored) setPendingError(node);
      if (node._config & CONFIG_HELD && !(source._statusFlags & STATUS_PENDING))
        joinFuture(txOf(node));
      if (node._x?._blocked) {
        enqueueSub(node);
        scheduled2 = true;
      } else if (storeParkHook) node._fam?.st();
      if (node._x !== null) node._x._blocked = false;
      if (!node._subs && node._config & CONFIG_AUTO_DISPOSE) (released ??= []).push(node);
      stageMarkHook?.(node, el);
    }
  });
  if (released) for (const node of released) releaseIfSettledUnobserved(node);
  if (scheduled2) schedule();
}
function isThenable(value2) {
  return value2 != null && typeof value2 === "object" && typeof value2.then === "function";
}
function releaseFlightTeardown(el) {
  const teardown = el._x?._flightTeardown;
  if (teardown != null) {
    el._x._flightTeardown = null;
    teardown();
  }
}
function onSupersede(fn) {
  const el = context;
  if (el === null || el._fn === void 0 || !(el._flags & REACTIVE_RECOMPUTING_DEPS)) return;
  const fresh2 = el._x === null;
  const x = ext(el);
  if (fresh2) x._inFlight = void 0;
  const prev = x._flightTeardown;
  x._flightTeardown = prev === null ? fn : () => {
    try {
      prev();
    } finally {
      fn();
    }
  };
}
function landBySetter(el, value2, commit, wasUninitialized, fail) {
  const observed = false;
  const before = observed ? el._value : void 0;
  const beforeTime = observed ? el._time : 0;
  try {
    commit(value2);
  } catch (error) {
    fail(error);
    return false;
  }
  if (!(el._config & CONFIG_HELD)) {
    el._x._shownError = null;
    el._config &= ~CONFIG_INPUTS_PUBLISHED;
  }
  if (wasUninitialized) landStatus(el, true);
  if (observed)
    attrHooks.asyncLanded(
      el,
      value2,
      el._value !== before || el._time !== beforeTime || el._pendingValue === value2
    );
  return true;
}
function handleAsync(el, result, setter, onError) {
  let iterator = false;
  let thenable = false;
  if (typeof result === "object" && result !== null) {
    untrack(() => {
      iterator = result[Symbol.asyncIterator];
      thenable = !iterator && isThenable(result);
    });
  }
  if (!thenable && !iterator) {
    if (el._x !== null) {
      el._x._inFlight = null;
      if (holdWorkHook) el._config &= ~CONFIG_ASYNC;
    }
    el._loading = false;
    return result;
  }
  if (false) {
    const message = `[SYNC_NODE_RECEIVED_ASYNC] A computed/effect created with \`sync: true\` returned ${thenable ? "a Promise" : "an AsyncIterable"}. The value would be stored as-is and never awaited in production; remove \`sync: true\` to use async-aware behavior, or unwrap the value before returning.`;
    emitDiagnostic({
      code: "SYNC_NODE_RECEIVED_ASYNC",
      kind: "lifecycle",
      severity: "error",
      message,
      ownerId: el.id,
      ownerName: el._name
    });
    throw new Error(message);
  }
  ext(el)._inFlight = result;
  if (holdWorkHook) el._config |= CONFIG_ASYNC;
  el._x._q = question || MAINLINE_QUESTION;
  el._x._pendingSources = void 0;
  if (false) attrHooks.flightStart(el, result);
  let syncValue;
  const handleError = (error) => {
    if (el._x?._inFlight !== result) return;
    if (false) caughtReadFlightSettled(el, result, false);
    let stillPending = error instanceof NotReadyError;
    if (false) {
      stillPending = false;
      error = new Error(
        "Read of an unresolved async source after an `await`. Reads inside async computations only register as dependencies before the first `await`; a source first read after it cannot retry when it settles. Read it before the first `await` (or restructure so the value is an input)."
      );
    }
    if (stillPending && el._loading) {
      clearInFlight(el);
      parkLoadingWindow(el, error);
      el._time = clock;
      return;
    }
    if (stillPending || !stageError(el, error)) {
      notifyStatus(el, stillPending ? STATUS_PENDING : STATUS_ERROR, error);
      if (!stillPending) disposeChildren(el, false, true);
    }
    if (stillPending) settlePendingSource(el);
    el._time = clock;
    if (!stillPending) releaseSettledDependents(el);
    onError?.(error, stillPending);
  };
  const asyncWrite = (value2, then) => {
    if (el._x?._inFlight !== result) return;
    if (false) caughtReadFlightSettled(el, result, true);
    if (el._flags & REACTIVE_DIRTY && !(holdWorkHook && el._statusFlags & STATUS_UNINITIALIZED))
      return;
    const carried = holdWorkHook && pendingNodes.some((n) => n._pendingValue !== NOT_PENDING);
    const wasUninitialized = el._statusFlags & STATUS_UNINITIALIZED;
    landStatus(el);
    const observed = false;
    if (setter) {
      if (!setter(value2, wasUninitialized, handleError)) return;
    } else if (observed) {
      const changed = landThroughSetSignal(el, value2);
      attrHooks.asyncLanded(el, value2, changed);
    } else {
      setSignal(el, () => value2);
    }
    if (el._pendingValue === NOT_PENDING) {
      el._loading = false;
      trimStaleDeps(el);
    }
    settlePendingSource(el);
    schedule();
    if (then || !carried) flush();
    then?.();
  };
  const settleAutodispose = () => {
    if (el._config & CONFIG_AUTO_DISPOSE && !el._subs && !(el._statusFlags & STATUS_PENDING)) {
      unobserved(el);
      return true;
    }
    return false;
  };
  const consumeIterator = (source, owner) => {
    const it = source[Symbol.asyncIterator]();
    let hadValue = false;
    let completed = false;
    let initialRead = !owner;
    const close2 = () => {
      if (completed) return;
      completed = true;
      try {
        const returned = it.return?.();
        if (isThenable(returned)) returned.then(void 0, () => {
        });
      } catch {
      }
    };
    cleanup(close2, owner);
    ext(el)._flightTeardown = close2;
    const iterateOrRelease = () => {
      try {
        if (!settleAutodispose()) iterate();
      } catch (e) {
        handleError(e);
      }
    };
    const iterate = () => {
      let syncResult, syncError, resolved = false, rejected = false, isSync = true;
      const step = it.next();
      const settled = isThenable(step) ? step : { then: (onSettle) => void onSettle(step) };
      settled.then(
        (r) => {
          if (isSync && initialRead) {
            syncResult = r;
            resolved = true;
            if (r.done) completed = true;
          } else if (el._x?._inFlight !== result) {
            return;
          } else if (!r.done) {
            hadValue = true;
            asyncWrite(r.value, iterateOrRelease);
          } else {
            completed = true;
            if (hadValue) {
              schedule();
              flush();
            } else {
              asyncWrite(void 0);
            }
            settleAutodispose();
          }
        },
        (e) => {
          if (isSync && initialRead) {
            syncError = e;
            rejected = true;
          } else if (el._x?._inFlight === result) {
            completed = true;
            handleError(e);
            settleAutodispose();
          }
        }
      );
      isSync = false;
      if (rejected) {
        completed = true;
        handleError(syncError);
        if (initialRead) throw syncError;
        return true;
      }
      if (resolved && !syncResult.done) {
        syncValue = syncResult.value;
        hadValue = true;
        return iterate();
      }
      return resolved && syncResult.done;
    };
    const immediatelyDone = iterate();
    initialRead = false;
    return hadValue || immediatelyDone;
  };
  let liveLanded = null;
  const flattenIfIterable = (value2, owner) => {
    let innerIterator = false;
    if (typeof value2 === "object" && value2 !== null) {
      untrack(() => {
        innerIterator = value2[Symbol.asyncIterator];
      });
    }
    if (!innerIterator) return false;
    syncValue = void 0;
    const landed4 = consumeIterator(value2, owner);
    if (!owner) liveLanded = landed4;
    return true;
  };
  if (thenable) {
    let resolved = false, rejected = false, syncError, isSync = true;
    (false ? watchAsyncTail(el, result) : result).then(
      (v) => {
        if (isSync) {
          syncValue = v;
          resolved = true;
        } else {
          try {
            if (el._x?._inFlight === result && !(el._flags & REACTIVE_DISPOSED) && flattenIfIterable(v, el))
              return;
            asyncWrite(v);
          } catch (e) {
            handleError(e);
          }
          settleAutodispose();
        }
      },
      (e) => {
        if (isSync) {
          syncError = e;
          rejected = true;
        } else {
          handleError(e);
          settleAutodispose();
        }
      }
    );
    isSync = false;
    if (rejected) {
      handleError(syncError);
      throw syncError;
    } else if (!resolved) {
      liveLanded = false;
    } else if (!flattenIfIterable(syncValue)) {
      el._loading = false;
    }
  }
  if (iterator) flattenIfIterable(result);
  if (liveLanded !== null) {
    if (!liveLanded) {
      if (el._loading) return el._value;
      throw new NotReadyError(context);
    }
    el._loading = false;
  }
  if (false) caughtReadFlightSettled(el, result, true);
  return syncValue;
}
function clearStatus(el, clearUninitialized = false) {
  if (el._x?._pendingSources) clearPendingSources(el);
  if (el._x?._blocked) el._x._blocked = false;
  el._statusFlags = clearUninitialized ? 0 : el._statusFlags & STATUS_UNINITIALIZED;
  if (el._x?._error) setPendingError(el);
  const notify = statusNotifierOf(el);
  if (notify) notify.call(el);
}
function landStatus(el, clearUninitialized = false) {
  const sources = el._x?._pendingSources;
  if (sources && (sources.delete(el), sources.size)) {
    el._x._blocked = false;
    if (clearUninitialized) el._statusFlags = STATUS_PENDING;
    setPendingError(el, sources.values().next().value);
  } else clearStatus(el, clearUninitialized);
}
function notifyStatus(el, status, error) {
  if (status === STATUS_ERROR && !(error instanceof StatusError) && !(error instanceof NotReadyError))
    error = new StatusError(el, error);
  const pendingSource = status === STATUS_PENDING && error instanceof NotReadyError && error.source;
  if (pendingSource) {
    if (el._statusFlags & STATUS_ERROR) el._x._shownError = el._x._error;
    addPendingSource(el, pendingSource);
  } else clearPendingSources(el);
  el._statusFlags = status | (status === STATUS_ERROR ? el._statusFlags & (STATUS_UNINITIALIZED | STATUS_NO_VALUE) ? STATUS_NO_VALUE : 0 : status === STATUS_PENDING && el._statusFlags & STATUS_NO_VALUE ? STATUS_UNINITIALIZED : el._statusFlags & STATUS_UNINITIALIZED);
  if (pendingSource) setPendingError(el, pendingSource, error);
  else ext(el)._error = error;
  if (guessing && status === STATUS_PENDING && el._config & CONFIG_GUESS) {
    if (passLane === null && !(el._flags & REACTIVE_REASK)) joinFuture(txOf(el)._parent);
    return;
  }
  const elNotify = statusNotifierOf(el);
  if (elNotify) {
    elNotify.call(el);
    return;
  }
  propagateStatus(el, status, error);
}
function propagateStatus(el, status, error) {
  const pendingSource = status === STATUS_PENDING && error instanceof NotReadyError && error.source;
  forEachDependent(el, (sub, link2) => {
    sub._time = clock;
    if (sub._config & CONFIG_REDERIVE || holdWorkHook && (sub._config & CONFIG_VERDICT || pendingSource && sub._config & CONFIG_STAGED_ERROR) && !(pendingSource && holdWorkHook(sub, el)) || status === STATUS_PENDING && link2._gen !== sub._depGen) {
      if (status !== STATUS_PENDING && removePendingSource(sub, el)) settlePendingSource(sub, el);
      enqueueSub(sub);
      schedule();
      return;
    }
    if (pendingSource && sub._x?._pendingSources?.has(pendingSource)) {
      if (passLane === null && (sub._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD && globalQueue._running && !freshHook?.(sub, pendingSource._time === clock))
        joinFuture(txOf(sub));
      return;
    }
    if (pendingSource || status !== STATUS_PENDING && (sub._x?._error !== error || sub._x?._pendingSources)) {
      if (laneStageHook && passLane !== null) laneStageHook(sub, passLane, true, el);
      else {
        queuePendingNode(sub);
        if (status === STATUS_PENDING && (sub._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD && !sub._type)
          if (guessing && sub._statusFlags & STATUS_PENDING && reasks(sub))
            unhold(sub);
          else joinFuture(txOf(sub));
      }
      notifyStatus(sub, status, error);
      sub._fam?.st(status, error);
    }
  });
}

// src/core/truth.ts
var covers = /* @__PURE__ */ new WeakMap();
function latestOf(el) {
  if (el._config & CONFIG_GUESS) return covers.has(el) ? covers.get(el) : el._value;
  return el._pendingValue !== NOT_PENDING ? el._pendingValue : el._statusFlags & STATUS_UNINITIALIZED ? NOT_PENDING : el._value;
}
function covered(n) {
  return n._x._shown ? n._pendingValue : n._value;
}
function underOf(n) {
  return n._pendingValue !== NOT_PENDING ? n._pendingValue : covered(n);
}
function landed(n) {
  return n._pendingValue !== NOT_PENDING && !n._x._revert;
}
function truthRead(el) {
  if (truth(el)) return latestOf(el);
  if (!(el._config & CONFIG_GUESS)) throw new NotReadyError(null);
  return underOf(el);
}
function truthConfirmed(l) {
  for (let i = 0; i < l._nodes.length; i++)
    for (let s = l._nodes[i]._subs; s !== null; s = s._nextSub)
      if (s._sub._config & CONFIG_AUTHORITATIVE) enqueueSub(s._sub);
}
function truth(n) {
  if (n._config & CONFIG_GUESS)
    return landed(n) && n._equals && n._equals(latestOf(n), n._pendingValue);
  if (n._config & CONFIG_OVERRIDE) {
    for (let d = n._deps; d; d = d._nextDep) if (!truth(d._dep)) return;
    return 1;
  }
  return n._pendingValue === NOT_PENDING ? 1 : void 0;
}

// src/core/lanes.ts
var lanes = [];
var LEFT_SHOWN = -2;
function newLane(parent) {
  const l = newTransaction(true, parent);
  lanes.push(l);
  return l;
}
function setLaneValue(n, l, v, wait) {
  if (n._config & CONFIG_GUESS) {
    covers.set(n, v);
    if (!wait && (l._shown || n._x._shown)) reveal(n);
  } else if (l._shown || n._x._shown) {
    n._value = v;
    n._x._shown = true;
    if (n._statusFlags & STATUS_UNINITIALIZED)
      n._statusFlags &= ~STATUS_UNINITIALIZED;
  } else n._pendingValue = v;
}
function reveal(n) {
  const g = covers.get(n);
  covers.delete(n);
  if (n._pendingValue === NOT_PENDING) n._pendingValue = n._value, n._x._revert = true;
  n._value = g;
  n._x._shown = true;
  if (n._statusFlags & STATUS_UNINITIALIZED)
    n._statusFlags &= ~STATUS_UNINITIALIZED;
}
function screenOf(el) {
  return el._statusFlags & STATUS_UNINITIALIZED ? NOT_PENDING : el._value;
}
function landBeneath(n, truth2) {
  n._pendingValue = truth2;
  n._x._revert = false;
  n._config |= CONFIG_HELD;
}
var guessed = false;
function armGuessed() {
  guessed = true;
}
var guessWriteHook = null;
function installGuessLayer(write3) {
  guessWriteHook = write3;
}
var marked = /* @__PURE__ */ new WeakSet();
function keptEdge(n, c) {
  const d = c._depsTail;
  (d?._dep === n ? d : n._subsTail)._keptGen = c._depGen;
}
function inFlight(n) {
  return n._statusFlags & STATUS_PENDING && !(n._flags & REACTIVE_DISPOSED) || n._config & CONFIG_SLOT_NODE && GlobalQueue._slotFlight?.(n);
}
function enterLane(l, c) {
  const f = c._flags |= REACTIVE_LANE_READ, p = passLane;
  if (p === null) {
    const verdict2 = isVerdict(l);
    let hold2;
    if (!(verdict2 && (creatorReads(c, c._type || f) || (hold2 = resolveTx(l._parent), (c._config & (CONFIG_HELD | CONFIG_VERDICT | CONFIG_FRAME | CONFIG_LAGS | CONFIG_OVERRIDE)) === CONFIG_HELD && txOf(c) !== hold2) || c._config & CONFIG_HELD_FRAME && bornInto(c, hold2)))) {
      setPassLane(l);
      if (f & REACTIVE_STAGED_READ && (guessed || verdict2 || f & REACTIVE_JOINED)) stagedRead(c);
    }
  } else if (sameLane(p, l)) setPassLane(l);
  else {
    linkLanes(p, l);
    setPassLane(l);
  }
}
function isVerdict(l) {
  return l?._parent?._verdict === l;
}
function linkLanes(a, b) {
  const ga = a._links ?? (a._links = [a]);
  const gb = b._links;
  if (gb === ga) return;
  if (gb === null) {
    ga.push(b);
    b._links = ga;
  } else
    for (let i = 0; i < gb.length; i++) {
      ga.push(gb[i]);
      gb[i]._links = ga;
    }
}
function linkBlocked(l) {
  const g = l._links;
  if (g !== null)
    for (let i = 0; i < g.length; i++) {
      const k = g[i];
      if (k !== l && (k._open !== 0 || ownFlights(k) || nestedBlocked(k))) return true;
    }
  return false;
}
function unlink2(l) {
  const g = l._links;
  if (g === null) return;
  const k = g.indexOf(l);
  if (k !== -1) g.splice(k, 1);
  l._links = null;
}
function verdictLane(t) {
  return t._verdict ??= newLane(t);
}
function laneStage(el, l, create, errored) {
  if (!create && el._statusFlags & STATUS_PENDING && el._flags & REACTIVE_STAGED_READ) {
    if (!(el._flags & REACTIVE_LANE_READ) && !(el._config & CONFIG_ASYNC)) errored = false;
    else laneWait(el, l);
  }
  if (!(create || errored || el._flags & REACTIVE_LANE_READ || el._config & CONFIG_GUESS)) {
    const x = el._x;
    if (x !== null) {
      const tx = x._transaction;
      if (tx?._lane) {
        if (tx._shown && !(el._statusFlags & STATUS_PENDING) && (!flushTransaction || !blocked(resolveTx(tx._parent)))) {
          el._notifiedAt = LEFT_SHOWN;
        }
        x._shown = false;
        x._transaction = null;
      }
      if (el._pendingValue !== NOT_PENDING) insertSubs(el);
      el._pendingValue = NOT_PENDING;
    }
    el._config &= ~(CONFIG_OVERRIDE | CONFIG_HELD | CONFIG_HELD_FRAME);
    if (guessed)
      for (let i = 0; i < l._nodes.length; i++) {
        const n = l._nodes[i];
        if (n._host?._fam?.node === el && n._x._transaction === l) {
          const v = n._pendingValue;
          laneStage(n, l, false, false);
          if (v !== NOT_PENDING) queuePendingNode(n), n._pendingValue = v;
        }
      }
    return false;
  }
  if (!el._type) {
    if (!(el._config & CONFIG_OVERRIDE)) {
      if (el._config & CONFIG_HELD && el._pendingValue !== NOT_PENDING && l._parent._verdict !== l)
        insertSubs(el);
      el._pendingValue = NOT_PENDING;
      el._config = el._config & ~(CONFIG_HELD | CONFIG_HELD_FRAME) | CONFIG_OVERRIDE;
      ext(el);
    }
    if (guessed && el._config & CONFIG_GUESS && el._x._transaction?._lane && resolveTx(el._x._transaction._parent) !== resolveTx(l._parent)) {
      const h = resolveTx(el._x._transaction._parent);
      merge(resolveTx(l._parent), h);
      l.over = resolveTx(h);
      l._held = true;
      return false;
    } else if (!errored) {
      if (guessed && el._config & CONFIG_GUESS) {
        covers.delete(el);
        if (el._x._revert) el._pendingValue = NOT_PENDING, el._x._revert = false;
      }
      el._config &= ~CONFIG_GUESS;
    }
  } else if (errored) {
    if (errored !== true && (el._config & CONFIG_HELD || !(errored._statusFlags & STATUS_UNINITIALIZED) && el._flags & REACTIVE_RECOMPUTING_DEPS) && !el._x?._transaction?._lane) {
      queuePendingNode(el);
      return false;
    }
    el._flags |= REACTIVE_LANE_DIRTY;
  }
  list(el, l);
  return true;
}
function dissolveLane(l, into, except) {
  const k = lanes.indexOf(l);
  if (k !== -1) lanes.splice(k, 1);
  unlink2(l);
  const v = l._verdict;
  if (v !== null) {
    l._verdict = null;
    if (lanes.indexOf(v) !== -1) dissolveLane(v, null);
  }
  for (let i = 0; i < l._nodes.length; i++) {
    const n = l._nodes[i];
    const x = n._x;
    if (n === except || x._transaction !== l || n._flags & REACTIVE_DISPOSED)
      continue;
    const effect2 = n._type;
    const guess2 = n._config & CONFIG_GUESS;
    const shown2 = n._value;
    const truth2 = guess2 ? underOf(n) : NOT_PENDING;
    n._config &= ~(CONFIG_OVERRIDE | CONFIG_GUESS);
    n._x._shown = n._x._revert = false;
    covers.delete(n);
    if (into === null) {
      x._transaction = null;
      if (guess2) n._pendingValue = truth2;
      commitPendingNode(n);
      if (!effect2) {
        if (n._flags & (REACTIVE_IN_HEAP | REACTIVE_DIRTY | REACTIVE_CHECK) || n._statusFlags & STATUS_PENDING)
          n._config |= CONFIG_INPUTS_PUBLISHED;
        if (!n._equals || !n._equals(shown2, n._value)) insertSubs(n);
      }
      if (n._flags & REACTIVE_FRAME_READ && n._statusFlags & STATUS_ERROR && x._error.source === n)
        enqueueSub(n);
    } else if (guess2 || guessed && n._config & CONFIG_SLOT_NODE && n._pendingValue !== NOT_PENDING) {
      if (guess2) n._pendingValue = truth2;
      if (l._shown && guessed) marked.add(n);
      holdNode(n, into);
      insertSubs(n);
    } else {
      x._transaction = null;
      if (!effect2) {
        const hadStaged = n._pendingValue !== NOT_PENDING;
        if (!l._held && hadStaged) insertSubs(n);
        n._pendingValue = NOT_PENDING;
        n._config &= ~CONFIG_STAGED_ERROR;
        if (n._statusFlags & STATUS_PENDING) {
          x._inFlight = null;
          enqueueSub(n);
        } else if (l._held && hadStaged && n._fn) {
          enqueueSub(n);
        }
      }
      if (l._shown) {
        const born = !effect2 && n._statusFlags & STATUS_UNINITIALIZED;
        commitPendingNode(n);
        if (!effect2) {
          n._config |= CONFIG_INPUTS_PUBLISHED;
          if (born) enqueueSub(n);
        } else if (l._held && n._prevValue === void 0) enqueueSub(n);
      } else {
        if (x._pendingFirstChild !== null || x._pendingDisposal !== null)
          disposeChildren(n, false, true);
        n._config &= ~(CONFIG_STAGED | CONFIG_HELD | CONFIG_HELD_FRAME);
      }
    }
  }
  if (into === null || l._shown && !l._held) releaseQueues(l);
  else l._queues[0].length = l._queues[1].length = 0;
}
var readGuesses = [];
function laneRead(c, el) {
  const guess2 = el._config & CONFIG_GUESS;
  const l = txOf(el);
  const folded = c !== null && l.folded;
  if (folded) {
    const v = folded(c, el);
    if (v !== NOT_PENDING) {
      if (false) shadowActual(el._pendingValue !== NOT_PENDING ? SLOT_P : SLOT_C);
      return v;
    }
  }
  if (c !== null && c._config & CONFIG_AUTHORITATIVE) {
    if (false) shadowActual(SLOT_T);
    return GlobalQueue._truth(el);
  }
  const status = el._statusFlags;
  if (!guess2 && status & STATUS_ERROR) {
    if (c !== null && tracking && !(c._config & CONFIG_CHILDREN_FORBIDDEN)) enterLane(l, c);
    return NOT_PENDING;
  }
  if (c === null) {
    if (false) shadowActual(SLOT_LV);
    if (guess2 && actionDepth) readGuesses.push(l, question);
    return latestOf(el);
  }
  const pending = !guess2 && status & STATUS_PENDING;
  if (!tracking || c._config & CONFIG_CHILDREN_FORBIDDEN) {
    if (passLane === null || c._config & CONFIG_CHILDREN_FORBIDDEN) {
      if (false) shadowActual(SLOT_DV);
      return screenOf(el);
    }
  } else if (c._type === EFFECT_RENDER) {
    const never = pending && !el._x._shown && !reasks(el);
    const p = passLane;
    const seated = isVerdict(p);
    if (seated && (never || p !== l)) setPassLane(null);
    if (passLane === null || !sameLane(passLane, l)) {
      if (never && l._shown) return NOT_PENDING;
      if (!guess2 && l._shown && isVerdict(l) && el._pendingValue !== NOT_PENDING && c._config & CONFIG_HELD && flushTransaction !== null && resolveTx(flushTransaction) === txOf(c)) {
        if (false) shadowActual(SLOT_P);
        return el._pendingValue;
      }
      if (l._held || pending) {
        if (pending && c._config & CONFIG_MOUNT_AHEAD && c._statusFlags & STATUS_UNINITIALIZED)
          return NOT_PENDING;
        if (!(c._flags & REACTIVE_SCREEN_READ) && (l._held || !l._shown)) {
          c._flags |= REACTIVE_FRAME_READ | REACTIVE_SCREEN_READ;
          l._reruns.push(c);
        }
        const v = screenOf(el);
        if (v === NOT_PENDING) throw new NotReadyError(null);
        if (false) shadowActual(SLOT_DV);
        return v;
      }
      if (c._config & CONFIG_VERDICT && !isVerdict(l)) entered.push(c);
    }
  }
  enterLane(l, c);
  if (false) shadowActual(SLOT_LV);
  return pending && !(guessed && !(c._type > EFFECT_RENDER) && reasks(el)) && !(c._config & CONFIG_FRAME && !c._type && el._x._shown) ? NOT_PENDING : latestOf(el);
}
function guessFlights(l) {
  for (let i = 0; i < l._nodes.length; i++) {
    const n = l._nodes[i];
    if (n._config & CONFIG_GUESS && n._x._transaction === l && inFlight(n)) return true;
  }
  return false;
}
function laneSeam(l, leaked) {
  if (leaked || blocked(l) || l.over && blocked(liveTx(l.over) || l)) {
    l._held = true;
    return;
  }
  l._held = false;
  l._shown = true;
  const p = resolveTx(l._parent), v = p._reruns.filter((r) => r._modified && r._x?._transaction === l);
  if (reruns(l)) revealing.push(p);
  else if (l._queues[0].length > v.length)
    l._queues[0].unshift(() => v.forEach((r) => r._modified = true));
  for (let i = 0; i < l._nodes.length; i++) {
    const n = l._nodes[i];
    if (n._notifiedAt === LEFT_SHOWN) insertSubs(n);
    const x = n._x;
    if (x._transaction !== l) continue;
    if (!n._type) {
      if (n._config & CONFIG_GUESS) {
        if (covers.has(n)) reveal(n);
      } else if (n._pendingValue !== NOT_PENDING) {
        commitPendingNode(n);
        n._x._shown = true;
      }
    }
    if (x._pendingFirstChild !== null || x._pendingDisposal !== null)
      disposeChildren(n, false, true);
    n._config &= ~CONFIG_STAGED;
  }
  releaseQueues(l);
}
function endLanes(u) {
  let kept2;
  if (guessed) {
    for (const n of u._nodes) if (marked.delete(n)) (kept2 ??= []).push(n);
  }
  for (let k = lanes.length - 1; k >= 0; k--) {
    const l = lanes[k];
    if (resolveTx(l._parent) !== u) continue;
    endLanes(l);
    dissolveLane(l, null);
  }
  let queued;
  if (guessed && kept2) {
    for (const n of kept2)
      if (n._x._transaction && txOf(n) === u && n._pendingValue !== NOT_PENDING && (!n._equals || !Object.is(n._pendingValue, n._value)))
        for (let s = n._subs; s; s = s._nextSub) {
          const r = s._sub;
          if (s._keptGen === r._depGen && !queued?.has(r)) {
            (queued ??= /* @__PURE__ */ new Set()).add(r);
            u._reruns.push(r);
          }
        }
  }
}
function lanesBlocked(t) {
  if (guessed && !t._lane && t._nodes.some((n) => marked.has(n) && inFlight(n))) return true;
  if (!t._lane)
    for (let i = 0; i < lanes.length; i++) {
      const l = lanes[i];
      if (l.waits !== void 0 && l.over !== void 0 && liveTx(l.over) === t && l.waits.some((n) => n._statusFlags & STATUS_PENDING))
        return true;
    }
  if (t._lane && t._parent._verdict === t && (t._opened && holdsOn(resolveTx(t._parent)) || heldMountUnder(null, t)))
    return true;
  if (!t._lane && r5Hook && r5Hook(null, t)) return true;
  return t._lane && linkBlocked(t) || nestedBlocked(t);
}
var aheadMounts = [];
function collectMounts() {
  for (let k = 0; k < transactions.length; k++) {
    const t = transactions[k], nodes = t._nodes;
    for (let i = t.scanned ?? 0; i < nodes.length; i++) {
      const r = nodes[i];
      if (r._config & CONFIG_MOUNT_AHEAD) aheadMounts.push(r);
    }
    t.scanned = nodes.length;
  }
}
function holdsOn(t) {
  return t._open !== 0 || ownFlights(t, true);
}
function replacedIn(r, l) {
  let o = r._parent;
  while (o._flags & REACTIVE_ZOMBIE) o = o._parent;
  const t = o._x?._transaction;
  return t === l || !!t && !!l._links && l._links.indexOf(t) !== -1;
}
function shownBy(r) {
  for (let s = r._subs; s !== null; s = s._nextSub)
    if (s._sub._type === EFFECT_RENDER && !hiddenHook?.(s._sub)) return 1;
}
function heldMountUnder(o, l) {
  collectMounts();
  for (let i = aheadMounts.length - 1; i >= 0; i--) {
    const r = aheadMounts[i];
    if (!(r._statusFlags & STATUS_UNINITIALIZED) || !(r._config & CONFIG_HELD) || r._flags & REACTIVE_DISPOSED) {
      aheadMounts.splice(i, 1);
      continue;
    }
    const t = resolveTx(r._x._transaction);
    const holds = holdsOn(t);
    if (
      // A memo mount is on screen through the render effect that reads it
      // (#4806: a fragment, text beside a hole, returned to the slot). One
      // a memo reads is that memo's: a boundary the mount builds around it
      // shows its fallback (#3851).
      (r._type ? hiddenHook?.(r) : !shownBy(r)) || !(r._statusFlags & STATUS_PENDING || holds) || // Pending only on `l`'s reveal (a node born in `l`): it waits on `l`, not `l` on it (S-30).
      l !== null && !holds && !r._x._pendingSources?.size && (l._links || [l]).some((u) => u._reruns.indexOf(r) !== -1) || // On a frame `l`'s own re-run replaced: `l`'s reveal disposes it, so it never shows (S-46, #5211).
      l !== null && r._flags & REACTIVE_ZOMBIE && replacedIn(r, l)
    )
      continue;
    for (let p = r._parent; p !== null; p = p._parent)
      if (l !== null ? p._x?._transaction === l : p === o) return true;
  }
  return false;
}
function laneWait(el, l) {
  if (!globalQueue._running || l._parent._verdict === l) return;
  const t = flushTransaction;
  if (t !== null && resolveTx(l._parent) === t) return;
  const o = l.over && liveTx(l.over);
  if (o && o !== t) return;
  joinFuture(null);
  l.over = flushTransaction;
  (l.waits ??= []).push(el);
  const k = stagedReaders.indexOf(el);
  if (k !== -1) stagedReaders.splice(k, 1);
}
var revealing = [];
function nestedBlocked(t) {
  if (revealing.indexOf(t) !== -1) return true;
  for (let i = 0; i < lanes.length; i++) {
    const l = lanes[i];
    if (resolveTx(l._parent) !== t) continue;
    if (blocked(l) || guessFlights(l)) return true;
  }
  return false;
}
function laneWrite(el, v) {
  if (el._config & CONFIG_GUESS) return guessWriteHook(el, v), v;
  const l = txOf(el);
  if (el._equals && el._equals(latestOf(el), v)) return v;
  el._pendingValue = v;
  if (el._fn !== void 0) el._time = clock;
  laneDirty(el, l);
  schedule();
  return v;
}
var judged = 0;
function markJudged() {
  judged = lanes.length;
}
var waiting = null;
function landing(u) {
  walk(u);
  endLanes(u);
}
function walk(u) {
  if (!u._reruns.some((r) => !r._type && r._flags & REACTIVE_FRAME_READ) || !u._reruns.some(
    (r) => (r._flags & REACTIVE_FRAME_READ || r._config & CONFIG_VERDICT) && (r._type || r._config & CONFIG_HELD)
  ))
    return;
  if (!waiting) waiting = /* @__PURE__ */ new Set(), globalQueue._queues[1].push(() => waiting = null);
  const q = u._nodes.filter((n) => !(n._config & CONFIG_VERDICT));
  for (let n; n = q.pop(); )
    for (let s = n._subs; s; s = s._nextSub) {
      const c = s._sub;
      if (waiting.has(c) || c._config & CONFIG_VERDICT || c._x?._transaction?._lane) continue;
      waiting.add(c);
      if (!c._type) q.push(c);
    }
}
function readsHeld(r) {
  for (let d = r._deps; d; d = d._nextDep) if (d._dep._config & CONFIG_HELD) return true;
  return false;
}
var laneSeams = (t) => {
  if (revealing.length) revealing.length = 0;
  for (const c of ahead.splice(0))
    c._flags & REACTIVE_FRAME_READ && (c._flags ^= REACTIVE_FRAME_READ, t?._reruns.splice(t._reruns.indexOf(c) >>> 0, 1));
  const leaked = [];
  if (t !== null)
    for (let i = 0; i < stagedReaders.length; i++) {
      const r = stagedReaders[i], l = r._x?._transaction || (r._flags & REACTIVE_STAGED_READ ? t : null);
      if (r._flags & REACTIVE_DISPOSED || (l?._lane ? isVerdict(l) && (r._config & CONFIG_VERDICT ? !(r._flags & REACTIVE_PROBE_UNANSWERED) : !blocked(t)) || (l._links || [l]).some((u) => u.over && liveTx(u.over) == t) : l && !(r._flags & REACTIVE_PROBE_UNANSWERED || (r._flags & REACTIVE_STAGED_READ || readsHeld(r)) && blocked(l) && !bornInto(r, l))))
        continue;
      if (l?._lane && r._type) r._flags |= REACTIVE_LANE_DIRTY;
      else if (!l?._lane && r._flags & REACTIVE_PROBE_UNANSWERED) {
        if (r5Hook(r, t)) continue;
        if (t?._verdict && leaked.indexOf(t._verdict) === -1) leaked.push(t._verdict);
      }
      enqueueSub(r);
      if (l?._lane && leaked.indexOf(l) === -1) leaked.push(l);
    }
  for (let k = lanes.length - 1; k >= 0; k--)
    if (k < judged && lanes[k]._reguessed !== clock || isVerdict(lanes[k]))
      laneSeam(lanes[k], leaked.indexOf(lanes[k]) !== -1);
  for (let r; r = entered.pop(); )
    if (r._x._transaction?._held) {
      r._flags &= ~REACTIVE_LANE_DIRTY;
      enqueueSub(r);
    }
  if (r5Hook) r5Hook(null, null);
};
var served = /* @__PURE__ */ new WeakMap();
var laneServed = (c, el, flight) => {
  if (el === null) {
    const s = served.get(c);
    if (s && s[1] === c._depGen && s[0]._statusFlags & STATUS_PENDING) {
      if (flight) return true;
      throw s[0]._x._error;
    }
    return;
  }
  if (flight) {
    if (c._flags & REACTIVE_STAGED_READ) return false;
    const u = el._x?._transaction || flushTransaction;
    if (u) staleReader(c, resolveTx(u));
    served.set(c, [el, c._depGen]);
    return true;
  }
  const from2 = el._x?._pendingSources;
  if (from2 && c._x?._pendingSources) {
    for (const s of from2) if (removePendingSource(c, s)) settlePendingSource(c, s);
  }
};
var ahead = [];
var entered = [];
installLaneHooks(laneRead, laneStage, laneWrite, laneSeams, landing, lanesBlocked, laneServed);
if (false)
  GlobalQueue._laneGuesses = (t) => {
    const out = [];
    for (let i = 0; i < lanes.length; i++) {
      const l = lanes[i];
      if (resolveTx(l._parent) !== t) continue;
      for (let j = 0; j < l._nodes.length; j++)
        if (l._nodes[j]._config & CONFIG_GUESS && l._nodes[j]._x._transaction === l)
          out.push(l._nodes[j]);
    }
    return out;
  };
GlobalQueue._verdictLane = verdictLane;

// src/core/core.ts
GlobalQueue._update = (el) => {
  let s;
  if (el._type === EFFECT_TRACKED) {
    deleteFromHeap(el, dirtyQueue);
    el._modified = true;
    globalQueue.enqueue(EFFECT_USER, el._run);
  } else if (el._flags & REACTIVE_ZOMBIE && !(el._flags & REACTIVE_LANE_DIRTY)) deferZombie(el);
  else if (laneStageHook && el._flags & REACTIVE_ZOMBIE && (s = zombieState(el))) {
    if (s > 1) deferZombie(el);
    else {
      deleteFromHeap(el, dirtyQueue);
      el._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK | REACTIVE_LANE_DIRTY);
    }
  } else if (!(laneAdoptHook && el._x?._parked && laneAdoptHook(el, 1))) recompute(el);
};
var tracking = false;
var stale = false;
var context = null;
var snapshotCaptureActive = false;
var laneRoot;
var snapshotSources = null;
function ownerInSnapshotScope(owner) {
  while (owner) {
    if (owner._snapshotScope) return true;
    owner = owner._parent;
  }
  return false;
}
function setSnapshotCapture(active2) {
  snapshotCaptureActive = active2;
  if (active2 && !snapshotSources) snapshotSources = new NewSet();
}
function markSnapshotScope(owner, served2) {
  if (arguments.length < 2) owner._snapshotScope = true;
  else if (snapshotCaptureActive && owner._x?._snapshotValue === void 0)
    takeSnapshot(owner, served2);
}
function releaseSnapshotScope(owner) {
  owner._snapshotScope = false;
  releaseSubtree(owner);
  schedule();
}
function releaseSubtree(owner) {
  let child2 = owner._firstChild;
  while (child2) {
    if (child2._snapshotScope) {
      child2 = child2._nextSibling;
      continue;
    }
    if (child2._fn) {
      const comp = child2;
      comp._config &= ~CONFIG_IN_SNAPSHOT_SCOPE;
      if (comp._flags & REACTIVE_SNAPSHOT_STALE) {
        comp._flags &= ~REACTIVE_SNAPSHOT_STALE;
        comp._flags |= REACTIVE_DIRTY;
        if (dirtyQueue._min > comp._height) dirtyQueue._min = comp._height;
        insertIntoHeap(comp, dirtyQueue);
      }
    }
    releaseSubtree(child2);
    child2 = child2._nextSibling;
  }
}
function clearSnapshots() {
  if (snapshotSources) {
    for (const source of snapshotSources) {
      const x = source._x;
      if (x != null) x._snapshotValue = void 0;
    }
    snapshotSources = null;
  }
  snapshotCaptureActive = false;
}
function recompute(el, create = false) {
  bumpNotifyEpoch();
  const isEffect = el._type;
  let released;
  let superseded2 = NOT_PENDING;
  const prevLane = passLane;
  const prevMount = laneRoot;
  const mount = laneStageHook && (laneRoot = create && (prevLane || prevMount));
  if (laneAdoptHook && !create && el._x) {
    const p = el._x._parked;
    if (p ? p !== el._x._inFlight && (el._x._parked = void 0, 1) : el._config & CONFIG_OVERRIDE && !(el._flags & REACTIVE_LANE_DIRTY))
      laneAdoptHook(el, 2);
  }
  const shadowOwnLane = false ? (el._flags & REACTIVE_LANE_DIRTY || (el._config & (CONFIG_OVERRIDE | CONFIG_GUESS)) === CONFIG_OVERRIDE) && el._x?._transaction?._lane ? el._x._transaction : null : null;
  if (laneStageHook) {
    const cp = create ? creatorPass(context) : null;
    const cf = cp?._flags | 0;
    if (cf & REACTIVE_PROBED || cp && (cp._config & CONFIG_MOUNT_AHEAD && cp._statusFlags & STATUS_UNINITIALIZED || cp._type === EFFECT_RENDER && cp._depsTail && hasDep(cp, (d) => d._config & CONFIG_VERDICT, cp._depsTail)))
      el._config |= CONFIG_MOUNT_AHEAD;
    setPassLane(
      (el._flags & REACTIVE_LANE_DIRTY || (el._config & (CONFIG_OVERRIDE | CONFIG_GUESS)) === CONFIG_OVERRIDE) && el._x?._transaction?._lane ? el._x._transaction : (
        // Loose `!=`: false with no creator lane (undefined == null).
        prevLane?._parent._verdict != prevLane && cf & REACTIVE_RECOMPUTING_DEPS ? prevLane : null
      )
    );
  }
  let devChanged = false;
  if (false) {
    el._devWindows = 0;
    if (attrHooks !== null) attrHooks.recomputeStart(el, create);
  }
  const replaced = el._config & CONFIG_STAGED_ERROR;
  let linked;
  if (!create) {
    deleteFromHeap(el, dirtyQueue);
    if (laneStageHook && !isEffect && (el._statusFlags & STATUS_PENDING || (el._config & (CONFIG_ASYNC | CONFIG_OWN_PROBE | CONFIG_HELD)) === (CONFIG_ASYNC | CONFIG_HELD)))
      el._config &= ~CONFIG_VERDICT;
    if (el._x !== null) {
      el._x._inFlight = null;
      releaseFlightTeardown(el);
    }
    if (el._config & CONFIG_HELD) {
      const tx = txOf(el);
      if (tx._lane || el._config & CONFIG_LAGS) {
      } else if (!(el._config & (CONFIG_VERDICT | EFFECT_RENDER << 23)) || observeFlightHook && !(el._config & EFFECT_RENDER << 23) && bornInto(el, tx))
        joinPassTx(tx, freshHook?.(el, el._statusFlags & STATUS_UNINITIALIZED));
      else if (tx !== flushTransaction && !(el._statusFlags & STATUS_UNINITIALIZED || el._config & CONFIG_HELD_FRAME)) {
        if ((superseded2 = el._pendingValue) !== NOT_PENDING) insertSubs(el);
        el._pendingValue = NOT_PENDING;
        el._config &= ~CONFIG_HELD;
      }
    }
    if (isEffect === EFFECT_TRACKED || el._config & CONFIG_STAGED) {
      const prev = deferredReleases;
      deferReleases(released = []);
      disposeChildren(el);
      deferReleases(prev);
    } else if (el._firstChild !== null || el._disposal !== null) parkChildren(el);
    if (passHook) {
      linked = el._deps !== null;
      if (el._x !== null && (el._config & CONFIG_STAGED_ERROR || el._x._aheadError !== void 0))
        passHook(el);
    }
    if (el._config & CONFIG_STAGED_ERROR) {
      el._pendingValue = NOT_PENDING;
      el._config ^= CONFIG_STAGED_ERROR;
    }
    if (false) clearSignals(el);
  }
  const hadNoValue = el._statusFlags & (STATUS_UNINITIALIZED | STATUS_NO_VALUE);
  const outgoingError = el._statusFlags & STATUS_ERROR && el._x?._error;
  const wasPending = (el._statusFlags & STATUS_PENDING) !== 0;
  const outgoingPendingSources = wasPending && el._x?._pendingSources;
  const wasPendingSource = el._x?._pendingSources?.has(el);
  let stagedErr = false;
  let reask2 = (el._flags & REACTIVE_REASK) !== 0 && !(el._x !== null && !el._x._reask && (el._statusFlags & STATUS_PENDING || el._pendingValue !== NOT_PENDING && !el._x._revert && !(el._flags & REACTIVE_MANUAL_WRITE)));
  if (false)
    shadowSeatOpen(
      el,
      create,
      creatorPass(context),
      shadowOwnLane,
      mount,
      !!(creatorPass(context)?._flags & REACTIVE_JOINED)
    );
  const oldcontext = context;
  context = el;
  el._depsTail = null;
  el._depGen++;
  const releaseAfter = el._flags & REACTIVE_RELEASE_AFTER;
  const refreshed = el._flags & REACTIVE_REASK;
  el._flags = REACTIVE_RECOMPUTING_DEPS | el._flags & (REACTIVE_ZOMBIE | REACTIVE_REASK);
  el._time = clock;
  let value2 = el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value;
  let oldHeight = el._height;
  let missedWake = false;
  let joined = false;
  let prevTracking = tracking;
  let prevStrictRead = false;
  let prevStrictPending = false;
  if (false) {
    prevStrictRead = strictRead;
    prevStrictPending = strictPending;
    strictRead = strictPending = false;
  }
  const prevCopy = false ? enterCopy() : void 0;
  tracking = true;
  const isStaleEffect = isEffect && isEffect !== EFFECT_USER;
  const prevStale = stale;
  if (isStaleEffect) stale = true;
  if (false) clearThrownRead(el);
  try {
    if (el._config & CONFIG_SYNC) {
      value2 = el._fn(value2);
      if (el._x !== null) el._x._inFlight = null;
      el._loading = false;
    } else {
      const prevInFlight = el._x?._inFlight;
      const fnResult = el._fn(value2);
      const isAsyncResult = typeof fnResult === "object" && fnResult !== null;
      const selfRegistered = el._x?._inFlight !== prevInFlight;
      if (false) checkCaughtRead(el, selfRegistered ? el._x._inFlight : fnResult);
      value2 = selfRegistered || !isAsyncResult ? fnResult : handleAsync(el, fnResult);
      if (!selfRegistered && !isAsyncResult) {
        if (el._x !== null) {
          el._x._inFlight = null;
          if (holdWorkHook) el._config &= ~CONFIG_ASYNC;
        }
        el._loading = false;
      }
    }
    if ((el._statusFlags !== 0 || el._x !== null) && !(laneServedHook && el._statusFlags & STATUS_PENDING && laneServedHook(el, null, true)))
      clearStatus(el, create);
  } catch (e) {
    const notReady = e instanceof NotReadyError;
    if (holdWorkHook && (!notReady || el._loading)) el._config &= ~CONFIG_ASYNC;
    if (notReady && el._loading) {
      parkLoadingWindow(el, e);
    } else {
      if (notReady || !(stagedErr = stageError(el, e, true))) {
        if (notReady) ext(el)._blocked = true;
        notifyStatus(el, notReady ? STATUS_PENDING : STATUS_ERROR, e);
        if (notReady && wasPendingSource && !el._x?._inFlight) settlePendingSource(el);
      }
      if ((notReady || stagedErr) && outgoingPendingSources) {
        for (const source of outgoingPendingSources)
          if (source !== el && (source._flags & REACTIVE_DISPOSED || !(el._x?._pendingSources?.has(source) && (source._statusFlags & STATUS_PENDING || retryReaches(el, source)))))
            settlePendingSource(el, source);
      }
    }
  } finally {
    tracking = prevTracking;
    if (laneStageHook) laneRoot = prevMount;
    if (false) {
      strictRead = prevStrictRead;
      strictPending = prevStrictPending;
      exitCopy(prevCopy);
    }
    if (isStaleEffect) stale = prevStale;
    missedWake = (el._flags & REACTIVE_MISSED_WAKE) !== 0;
    joined = !!(el._flags & (mount ? prevLane || isEffect || !(el._statusFlags & STATUS_PENDING) ? REACTIVE_JOINED | REACTIVE_STAGED_READ : 0 : REACTIVE_JOINED));
    if (false) shadowSeatClose(el, !!isEffect, joined, creatorPass(oldcontext), mount);
    if (observeFlightHook)
      el._config = el._config & ~(CONFIG_VERDICT | CONFIG_OWN_PROBE | CONFIG_AHEAD) | el._flags & REACTIVE_PROBED | (el._flags & REACTIVE_WINDOW) << 9 | (el._flags & REACTIVE_AHEAD) << 11;
    el._flags = el._flags & (REACTIVE_ZOMBIE | REACTIVE_DISPOSED | REACTIVE_FRAME_READ | REACTIVE_STAGED_READ | REACTIVE_LANE_READ | REACTIVE_SCREEN_READ | REACTIVE_PROBE_UNANSWERED) | (create ? el._flags & REACTIVE_SNAPSHOT_STALE : 0);
    context = oldcontext;
    if (released) for (const node of released) releaseIfSettledUnobserved(node);
    if (linked && !reask2 && el._statusFlags & STATUS_PENDING) reask2 = !!passHook(el, 1);
    if (el._x !== null)
      el._x._reask = reask2 && ((el._statusFlags & STATUS_PENDING) !== 0 || el._pendingValue !== NOT_PENDING);
  }
  if (el._flags & REACTIVE_DISPOSED) {
    clearDeps(el);
    clearInFlight(el);
    if (false)
      attrHooks.recomputeEnd(el, create, false, "plain", false);
    if (laneStageHook) setPassLane(prevLane);
    return;
  }
  let lane = !laneStageHook ? null : passLane;
  const errored = !!el._x?._error || stagedErr;
  if (laneStageHook && lane !== null) {
    if (laneStageHook(el, lane, create, errored)) setPassLane(lane);
    else lane = null;
  }
  if (!errored) {
    if (false) {
      let fanIn = 0;
      for (let d = el._deps; d !== null; d = d._nextDep) {
        fanIn++;
        if (d === el._depsTail) break;
      }
      if (fanIn >= GRAPH_SIZE_WARN_AT) noteFanIn(el, fanIn);
    }
    const unstaged = el._pendingValue === NOT_PENDING;
    const compareValue = !unstaged ? el._pendingValue : el._value;
    const tx = flushTransaction ?? passTx;
    const valueChanged = unstaged && hadNoValue && !isEffect || !!el._x?._shownError || // In a flush that joined a hold, a recovery to the last good value is a
    // change of answer (D-41, S-53).
    !!(outgoingError && tx) || !!replaced || // Lane work on a node a held pass created has no screen: its value is a
    // change (F-11, #3835).
    lane !== null && el._parent?._config & CONFIG_HELD || !isSame(el, compareValue, value2);
    if (false) devChanged = !!valueChanged && !el._x?._error;
    if (isEffect && valueChanged && // A stale lane reader that computed what it last applied owes no run.
    !(el._flags & REACTIVE_SCREEN_READ && !el._modified && Object.is(el._prevValue, value2)) && // A re-staging pass owes no run: the commit replays the effect (#3802).
    unstaged) {
      el._modified = !el._x?._error;
      if (!create)
        globalQueue.enqueue(
          isEffect,
          el._boundRunEffect ??= GlobalQueue._runEffect.bind(null, el),
          lane
        );
    }
    if (laneOutcomeHook && !create && lane === null && el._config & CONFIG_GUESS && laneOutcomeHook(el, value2, errored, refreshed)) {
    } else if (errored) {
    } else if (valueChanged) {
      if (lane !== null) {
        if (isEffect && el._pendingValue === NOT_PENDING) el._value = value2;
        else el._pendingValue = value2;
        if (create && !isEffect) el._statusFlags |= STATUS_UNINITIALIZED;
      } else if (create ? !(tx !== null && (joined || creatorPass(oldcontext)?._flags & REACTIVE_JOINED)) : isEffect && el._pendingValue === NOT_PENDING) {
        el._value = value2;
      } else {
        el._pendingValue = value2;
        if (reask2) ext(el)._reask = true;
        if (outgoingError) el._x._shownError = outgoingError;
        if (create) {
          holdNode(el, tx);
          el._statusFlags |= STATUS_UNINITIALIZED;
          freshHook?.(el, !mount && flushTransaction);
        }
        if (false) devTrackHeldPending(el);
      }
      if (el._subs !== null) lane !== null ? laneDirty(el, lane) : insertSubs(el);
    } else if (el._height != oldHeight) {
      for (let s = el._subs; s !== null; s = s._nextSub) insertIntoHeapHeight(s._sub, dirtyQueue);
    }
    if (!valueChanged && !el._x?._error) {
      if (outgoingError) settleErroredDependents(el, outgoingError);
      if (outgoingPendingSources) {
        for (const source of outgoingPendingSources)
          if (source !== el) settlePendingSource(el, source);
      }
    }
    if (wasPendingSource && !(el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)))
      settlePendingSource(el);
  }
  if (create && lane === null && joined && el._statusFlags & STATUS_PENDING) {
    const t = flushTransaction ?? passTx;
    t && !t._lane && (isEffect && freshHook?.(el) === CAUGHT_REARMED || holdNode(el, t));
  }
  if (!el._x?._error && (lane !== null || el._pendingValue === NOT_PENDING) && !(isEffect && el._modified)) {
    if (create || isEffect === EFFECT_TRACKED) trimStaleDeps(el);
    else heldTrim(el);
  }
  if (false)
    attrHooks.recomputeEnd(
      el,
      create,
      devChanged,
      lane !== null ? "optimistic" : flushTransaction !== null || passTx !== null || (el._config & CONFIG_HELD) !== 0 ? "held" : "plain",
      el._pendingValue !== NOT_PENDING
    );
  if (el._pendingValue !== NOT_PENDING || el._x !== null && (el._x._pendingFirstChild !== null || el._x._pendingDisposal !== null) || (el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)) !== 0 && (!create || (el._statusFlags & STATUS_PENDING) !== 0)) {
    el._config |= CONFIG_STAGED;
    if (lane === null) queuePendingNode(el);
  }
  if (laneStageHook) setPassLane(prevLane);
  if (missedWake) {
    enqueueSub(el);
    schedule();
  }
  if (keepReadersHook && superseded2 !== NOT_PENDING && Object.is(value2, superseded2))
    keepReadersHook(el);
  if (releaseAfter) releaseIfSettledUnobserved(el);
}
function updateIfNecessary(el) {
  if (el._flags & (REACTIVE_RECOMPUTING_DEPS | REACTIVE_DISPOSED)) return;
  if (el._flags & REACTIVE_CHECK) {
    for (let d = el._deps; d; d = d._nextDep) {
      const dep = d._dep;
      if (dep._fn) {
        updateIfNecessary(dep);
      }
      if (el._flags & REACTIVE_DIRTY) {
        break;
      }
    }
  }
  if (el._flags & REACTIVE_DIRTY || el._statusFlags & STATUS_PENDING && el._x?._error && !(guessing && el._config & CONFIG_GUESS) && el._time < clock && !el._x?._inFlight) {
    recompute(el);
  }
  el._flags = el._flags & (REACTIVE_SNAPSHOT_STALE | REACTIVE_IN_HEAP | REACTIVE_IN_HEAP_HEIGHT | REACTIVE_ZOMBIE | REACTIVE_DISPOSED | REACTIVE_MANUAL_WRITE | REACTIVE_FRAME_READ | REACTIVE_STAGED_READ | REACTIVE_LANE_READ | REACTIVE_SCREEN_READ | REACTIVE_PROBE_UNANSWERED);
}
function computed(fn, options) {
  const transparent = options?.transparent ?? false;
  const loading = options !== null && typeof options === "object" && "loadingValue" in options;
  const self = false ? {
    id: inheritId(options, transparent, context),
    _config: (transparent ? CONFIG_TRANSPARENT : 0) | (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (!context || options?.lazy ? CONFIG_AUTO_DISPOSE : 0) | (options?.sync ? CONFIG_SYNC : 0) | (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0) | // Plumbing is observe-only; prod never carries the bit.
    (options?._plumbing ? CONFIG_PLUMBING2 : 0) | (options?._extraConfig ?? 0) | (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
    _equals: options?.equals ?? isEqual,
    _disposal: null,
    _context: context?._context ?? defaultContext,
    _childCount: 0,
    _fn: fn,
    _value: loading ? options.loadingValue : void 0,
    _height: 0,
    _nextHeap: void 0,
    _prevHeap: null,
    _deps: null,
    _depsTail: null,
    _depGen: 0,
    _subs: null,
    _subsTail: null,
    _parent: context,
    _nextSibling: null,
    _prevSibling: null,
    _firstChild: null,
    _flags: options?.lazy ? REACTIVE_LAZY : REACTIVE_NONE,
    _statusFlags: loading ? 0 : STATUS_UNINITIALIZED,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _loading: loading,
    _x: null,
    // Always present for the hidden class; plumbing leaves it unset.
    _name: options?._plumbing ? void 0 : options?.name ?? "computed",
    _loc: options?.loc,
    // Observe: windows this pass entered; a slot, never a later write.
    _devWindows: 0
  } : {
    id: inheritId(options, transparent, context),
    _config: (transparent ? CONFIG_TRANSPARENT : 0) | (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (!context || options?.lazy ? CONFIG_AUTO_DISPOSE : 0) | (options?.sync ? CONFIG_SYNC : 0) | (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0) | (options?._extraConfig ?? 0) | (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0),
    _equals: options?.equals ?? isEqual,
    _disposal: null,
    _context: context?._context ?? defaultContext,
    _childCount: 0,
    _fn: fn,
    _value: loading ? options.loadingValue : void 0,
    _height: 0,
    _nextHeap: void 0,
    _prevHeap: null,
    _deps: null,
    _depsTail: null,
    _depGen: 0,
    _subs: null,
    _subsTail: null,
    _parent: context,
    _nextSibling: null,
    _prevSibling: null,
    _firstChild: null,
    _flags: options?.lazy ? REACTIVE_LAZY : REACTIVE_NONE,
    _statusFlags: loading ? 0 : STATUS_UNINITIALIZED,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _loading: loading,
    // Cold fields live in `_x`: past ~39 in-object fields creation cost ~4x (§12).
    _x: null
  };
  if (options?.unobserved) ext(self)._unobserved = options.unobserved;
  if (false) self._config |= CONFIG_SUPERSEDES2;
  setupComputedNode(self, options);
  return self;
}
function ext(el) {
  return el._x ??= {
    _inFlight: null,
    _flightTeardown: null,
    _error: void 0,
    _blocked: void 0,
    _pendingSources: void 0,
    _unobserved: void 0,
    _snapshotValue: void 0,
    _pendingFirstChild: null,
    _pendingDisposal: null,
    _transaction: null,
    _reask: false,
    _flushed: NOT_PENDING,
    _flushedAt: -1,
    _q: 0,
    _shown: false,
    _marks: 0,
    _shownError: null
  };
}
var adopter = null;
function setAdopter(c) {
  adopter = c;
}
function joinPass(c, el) {
  if (observeFlightHook && !flushTransaction) adopter = c, adopted.length = 0;
  c._flags |= REACTIVE_JOINED;
  if (false) shadowExternalRaise(c, RAISE_H);
  if (el._statusFlags & STATUS_UNINITIALIZED || c._type !== EFFECT_RENDER)
    joinPassTx(
      txOf(el),
      !c._type && c._statusFlags & STATUS_UNINITIALIZED || freshHook?.(c)
    );
}
function joinPassAt(c, t) {
  c._flags |= REACTIVE_JOINED;
  if (false) shadowExternalRaise(c, RAISE_H);
  joinPassTx(t, !c._type && c._statusFlags & STATUS_UNINITIALIZED || freshHook?.(c));
}
function frameRead(c, el) {
  const verdict2 = observeFlightHook && c._config & CONFIG_VERDICT;
  const lane = laneStageHook && passLane !== null;
  if (laneStageHook && c._config & CONFIG_MOUNT_AHEAD && c._statusFlags & STATUS_UNINITIALIZED && (!lane || el._statusFlags & STATUS_PENDING)) {
    joinPass(c, el);
    return false;
  }
  if (!(verdict2 && holdStagingHook(c, el)) && !((!lane || c._statusFlags & STATUS_UNINITIALIZED && el._statusFlags & STATUS_PENDING) && !verdict2 && (!(c._config & EFFECT_RENDER << 23) || el._config & CONFIG_INPUTS_PUBLISHED))) {
    const t = txOf(el);
    if (lane && passLane.over && resolveTx(passLane.over) === t && !verdict2) return false;
    if (!(!lane && t === flushTransaction && !verdict2 || bornInto(c, t))) {
      staleReader(c, t);
      if (lane || verdict2) laneServedHook(c, el);
      return true;
    }
  }
  joinPass(c, el);
  return false;
}
function bornInto(c, t) {
  return (c._statusFlags & STATUS_UNINITIALIZED || c._config & CONFIG_HELD_FRAME) && c._config & CONFIG_HELD && txOf(c) === t;
}
function hasDep(c, f, tail) {
  for (let d = c._deps; d !== null; d = d === tail ? null : d._nextDep) if (f(d._dep)) return 1;
}
var fresh;
function readsFresh(c, el) {
  return el._pendingValue !== NOT_PENDING && c._config & CONFIG_VERDICT && !hasDep(c, (d) => d === el);
}
function creatorPass(owner) {
  return owner !== null && owner._root ? owner._parentComputed : owner;
}
function creatorReads(p, born) {
  return (p = creatorPass(p._parent))?._flags & REACTIVE_RECOMPUTING_DEPS ? creatorReads(p, born | p._flags) : born & (REACTIVE_JOINED | REACTIVE_STAGED_READ);
}
function parkChildren(el) {
  markDisposal(el);
  const x = ext(el);
  x._pendingDisposal = el._disposal;
  x._pendingFirstChild = el._firstChild;
  el._disposal = null;
  el._firstChild = null;
  el._childCount = 0;
}
function createEffectNode(fn, effectFn, errorFn, type, options) {
  const transparent = options?.transparent ?? false;
  const self = false ? {
    id: inheritId(options, transparent, context),
    _config: (
      // CONFIG_FRAME for a render effect.
      type << 23 | (transparent ? CONFIG_TRANSPARENT : 0) | (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (options?.sync ? CONFIG_SYNC : 0) | (options?._extraConfig ?? 0) | (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0)
    ),
    _equals: false,
    _disposal: null,
    _context: context?._context ?? defaultContext,
    _childCount: 0,
    _fn: fn,
    _value: void 0,
    _height: 0,
    _nextHeap: void 0,
    _prevHeap: null,
    _deps: null,
    _depsTail: null,
    _depGen: 0,
    _subs: null,
    _subsTail: null,
    _parent: context,
    _nextSibling: null,
    _prevSibling: null,
    _firstChild: null,
    _flags: REACTIVE_LAZY,
    _statusFlags: STATUS_UNINITIALIZED,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _loading: false,
    _modified: false,
    _prevValue: void 0,
    _effectFn: effectFn,
    _errorFn: errorFn,
    _cleanup: void 0,
    _type: type,
    _x: null,
    _name: options?.name ?? "effect",
    _loc: options?.loc,
    _devWindows: 0
  } : {
    id: inheritId(options, transparent, context),
    _config: (
      // CONFIG_FRAME for a render effect.
      type << 23 | (transparent ? CONFIG_TRANSPARENT : 0) | (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (options?.sync ? CONFIG_SYNC : 0) | (options?._extraConfig ?? 0) | (snapshotCaptureActive && ownerInSnapshotScope(context) ? CONFIG_IN_SNAPSHOT_SCOPE : 0)
    ),
    _equals: false,
    _disposal: null,
    _context: context?._context ?? defaultContext,
    _childCount: 0,
    _fn: fn,
    _value: void 0,
    _height: 0,
    _nextHeap: void 0,
    _prevHeap: null,
    _deps: null,
    _depsTail: null,
    _depGen: 0,
    _subs: null,
    _subsTail: null,
    _parent: context,
    _nextSibling: null,
    _prevSibling: null,
    _firstChild: null,
    _flags: REACTIVE_LAZY,
    _statusFlags: STATUS_UNINITIALIZED,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _loading: false,
    _modified: false,
    _prevValue: void 0,
    _effectFn: effectFn,
    _errorFn: errorFn,
    _cleanup: void 0,
    _type: type,
    _x: null
  };
  if (options?.unobserved) ext(self)._unobserved = options.unobserved;
  if (false) self._config |= CONFIG_WIDE2;
  setupComputedNode(self, lazyOptions);
  return self;
}
var effectStatusNotify = null;
function setEffectStatusNotify(fn) {
  effectStatusNotify = fn;
}
function statusNotifierOf(el) {
  return el._type ? effectStatusNotify : null;
}
var lazyOptions = { lazy: true };
function setupComputedNode(self, options) {
  self._prevHeap = self;
  const parent = creatorPass(context);
  if (false) {
    emitDiagnostic({
      code: "PRIMITIVE_IN_FORBIDDEN_SCOPE",
      kind: "lifecycle",
      severity: "error",
      message: PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE,
      ownerId: context.id,
      ownerName: context._name
    });
    throw new Error(PRIMITIVE_IN_FORBIDDEN_SCOPE_MESSAGE);
  }
  if (false) assertNotInEffectCallback();
  if (context) linkChild(context, self);
  if (false) DEV.hooks.onOwner?.(self);
  if (parent) self._height = parent._height + 1;
  wireExternalSourceHook?.(self);
  !options?.lazy && recompute(self, true);
  if (snapshotCaptureActive && !options?.lazy) {
    if (!(self._statusFlags & STATUS_PENDING) && !(self._config & CONFIG_NO_SNAPSHOT))
      takeSnapshot(self, self._value);
  }
}
function signal(v, options) {
  const s = false ? {
    _equals: options?.equals ?? isEqual,
    _config: (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0),
    _value: v,
    _subs: null,
    _subsTail: null,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _x: null,
    _name: options?.name ?? "signal",
    _loc: options?.loc,
    _owner: null
  } : {
    _equals: options?.equals ?? isEqual,
    _config: (options?.ownedWrite ? CONFIG_OWNED_WRITE : 0) | (options?._noSnapshot ? CONFIG_NO_SNAPSHOT : 0),
    _value: v,
    _subs: null,
    _subsTail: null,
    _time: clock,
    _pendingValue: NOT_PENDING,
    // No `_time`/`_fn`/`_statusFlags`: stores make one signal per touched leaf,
    // so signal bytes are store bytes. Missing reads falsy on shared paths (§12e).
    _notifiedAt: -1,
    _x: null
  };
  if (false) s._internal = false;
  if (options?.unobserved) ext(s)._unobserved = options.unobserved;
  if (snapshotCaptureActive && !(s._config & CONFIG_NO_SNAPSHOT)) takeSnapshot(s, v);
  return s;
}
function isEqual(a, b) {
  return a === b;
}
function slotSignal(v, equals, host, key, acc) {
  const s = false ? {
    _equals: equals,
    _config: CONFIG_OWNED_WRITE | CONFIG_SLOT_NODE,
    _value: v,
    _subs: null,
    _subsTail: null,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _x: null,
    _host: host,
    _key: key,
    acc,
    px: void 0,
    pxv: void 0,
    _name: "signal",
    _loc: void 0,
    _owner: null
  } : {
    _equals: equals,
    _config: CONFIG_OWNED_WRITE | CONFIG_SLOT_NODE,
    _value: v,
    _subs: null,
    _subsTail: null,
    _time: clock,
    _pendingValue: NOT_PENDING,
    _notifiedAt: -1,
    _x: null,
    _host: host,
    _key: key,
    acc,
    px: void 0,
    pxv: void 0
  };
  if (false) s._internal = false;
  return s;
}
var verdict = null;
function setVerdict(fn) {
  verdict = fn;
}
var strictRead = false;
var strictPending = false;
var strictReadEvent;
function strictReadTracked(fn, label = EVENT_HANDLER_READ) {
  if (true) return fn();
  const prevStrictRead = strictRead;
  const prevStrictReadEvent = strictReadEvent;
  strictRead = label;
  strictReadEvent = ANY_EVENT;
  try {
    return fn();
  } finally {
    strictRead = prevStrictRead;
    strictReadEvent = prevStrictReadEvent;
  }
}
function untrack(fn, strictReadLabel) {
  const prevTracking = tracking;
  const prevStrictRead = strictRead;
  const prevStrictReadEvent = strictReadEvent;
  const prevStrictPending = strictPending;
  tracking = false;
  if (false) {
    if (strictReadLabel === void 0) {
      if (strictReadActive()) strictPending = strictRead;
    } else strictPending = false;
    strictRead = strictReadLabel || false;
    strictReadEvent = ANY_EVENT;
    untrackDepth++;
  }
  try {
    if (externalUntrackHook) return externalUntrackHook(fn);
    return fn();
  } finally {
    tracking = prevTracking;
    if (false) {
      strictRead = prevStrictRead;
      strictReadEvent = prevStrictReadEvent;
      strictPending = prevStrictPending;
      untrackDepth--;
    }
  }
}
var refOwner = 0;
function runRefCallback(fn) {
  const prevRefOwner = refOwner;
  refOwner = context;
  try {
    if (false) {
      const prev = inEffectCallback, prevEvent = effectCallbackEvent, prevOwner = effectCallbackOwner;
      setEffectCallback(true, ANY_EVENT, context);
      try {
        untrack(fn, false);
      } finally {
        setEffectCallback(prev, prevEvent, prevOwner);
      }
    } else untrack(fn);
  } finally {
    refOwner = prevRefOwner;
  }
}
var spectating = false;
function prepareComputed(comp, refresh2) {
  if (comp._flags & REACTIVE_LAZY) {
    comp._flags &= ~REACTIVE_LAZY;
    recompute(comp, true);
  } else if (comp._flags & REACTIVE_DISPOSED) {
    if (comp._config & CONFIG_AUTO_DISPOSE) {
      const parent = comp._parent;
      if (parent !== null) {
        if (parent._flags & REACTIVE_DISPOSED) {
          comp._config &= ~CONFIG_AUTO_DISPOSE;
          return;
        }
        if (!(comp._flags & REACTIVE_ZOMBIE)) linkChild(parent, comp);
      }
      recompute(comp, true);
    }
  } else if (refresh2) {
    updateIfNecessary(comp);
  }
}
function readerSeesCommitted(el, c) {
  return !c || el._pendingValue === NOT_PENDING || c._config & CONFIG_CHILDREN_FORBIDDEN;
}
var unflushedStaged = false;
function markUnflushedStaged() {
  unflushedStaged = true;
}
function unflushedValue(el) {
  if (globalQueue._running || el._pendingValue === NOT_PENDING || el._config & CONFIG_PROMOTED)
    return NOT_PENDING;
  if (el._config & CONFIG_HELD) return el._x._flushedAt === clock ? el._x._flushed : NOT_PENDING;
  return el._value;
}
function tickBase(el) {
  return el._config & CONFIG_HELD && el._x?._flushedAt === clock ? el._x._flushed : el._value;
}
function stashFlushed(el) {
  const x = el._x;
  if (x._flushedAt !== clock) {
    if (revertHook) heldRewrites.push(el);
    x._flushed = el._pendingValue;
    x._flushedAt = clock;
    unflushedStaged = true;
  }
}
var promotedWrites = [];
function markLateLinker(c) {
  c._flags |= REACTIVE_MISSED_WAKE;
  return true;
}
function resyncUnflushedCompanions() {
  unflushedStaged = false;
  if (promotedWrites.length !== 0) {
    for (const el of promotedWrites) el._config &= ~CONFIG_PROMOTED;
    promotedWrites.length = 0;
  }
}
function pullComputed(owner, c) {
  if (owner._height >= dirtyQueue._min || owner._flags & REACTIVE_CHECK) {
    markNode(c);
    markHeap(dirtyQueue);
    updateIfNecessary(owner);
  } else if (c._config & CONFIG_FRESH_READ) updateIfNecessary(owner);
  const height = owner._height;
  if (owner._parent === c) owner._flags |= REACTIVE_OWNER_READS;
  else if (height >= c._height) liftOwned(c, c._height = height + 1);
}
function servesStaged(c, el, owner) {
  return passLane === null && c._statusFlags & owner._statusFlags & STATUS_UNINITIALIZED && el._pendingValue !== NOT_PENDING && !(el._config & (CONFIG_HELD | CONFIG_STAGED_ERROR)) && !c._type && (c._flags & REACTIVE_MISSED_WAKE || c._pendingValue === NOT_PENDING && c._x?._served !== clock && (!(c._statusFlags & STATUS_PENDING) || c._x?._pendingSources?.delete(owner._x._error.source)) && (ext(c)._served = clock, c._flags |= REACTIVE_MISSED_WAKE));
}
function heldRead() {
  return context._flags & REACTIVE_FRAME_READ;
}
function read(el) {
  if (false) return shadowRead(el);
  if (false) devRead(el);
  let c = creatorPass(context);
  if (verdict !== null) {
    if (false) {
      try {
        return verdict(el, c);
      } catch (e) {
        noteThrownRead(el, e);
        throw e;
      }
    }
    return verdict(el, c);
  }
  let woke = false;
  if (typeof el._fn === "function") {
    if (false)
      woke = (el._flags & REACTIVE_DISPOSED) !== 0 && (el._config & CONFIG_AUTO_DISPOSE) !== 0 && !(el._statusFlags & STATUS_UNINITIALIZED);
    prepareComputed(el, false);
  }
  if (!el._fn && el._x?._snapshotValue === void 0 && !snapshotCaptureActive && (!unflushedStaged || el._pendingValue === NOT_PENDING) && // F-10, see readNodeFast
  !(el._config & CONFIG_OVERRIDE) && // lanes: the slow path's one arm
  true) {
    if (false) shadowExpect(c, el, tracking, 0, spectating, false);
    if (c) {
      if (laneStageHook) fresh = tracking && readsFresh(c, el);
      if (tracking) link(el, c);
      if (el._config & CONFIG_HELD && !(c._config & CONFIG_CHILDREN_FORBIDDEN)) {
        if (frameRead(c, el)) {
          if (false) shadowActual(SLOT_C);
          return el._value;
        }
      }
    }
    if (!c || el._pendingValue === NOT_PENDING || c._config & CONFIG_CHILDREN_FORBIDDEN) {
      if (false) shadowActual(SLOT_C);
      return el._value;
    }
    const netted = el._pendingValue === el._value && Object.is(el._pendingValue, el._value);
    if (netted || (observeFlightHook && c._config & CONFIG_VERDICT || laneStageHook && passLane?.folded) && stagedScreen(c, el)) {
      if (false) shadowActual(netted ? SLOT_P : SLOT_C);
      return el._value;
    }
    stagedRead(c);
    if (false) shadowActual(SLOT_P);
    return el._pendingValue;
  }
  if (false)
    throwPendingUntrackedRead(strictReadActive() && strictRead || strictPending, {
      ownerId: c?.id,
      ownerName: c?._name,
      nodeName: el?._name
    });
  let committed = false;
  let reread;
  if (c) {
    if (laneStageHook) fresh = tracking && readsFresh(c, el);
    if (tracking) {
      reread = link(el, c);
      if (el._fn) {
        pullComputed(el, c);
        if (observeFlightHook && (c._statusFlags & STATUS_UNINITIALIZED ? c._config & CONFIG_HELD || flushTransaction : c._config & CONFIG_HELD_FRAME)) {
          if (c._type === EFFECT_RENDER && el._config & CONFIG_VERDICT && !(el._statusFlags & (STATUS_PENDING | STATUS_UNINITIALIZED)))
            c._flags |= REACTIVE_AHEAD;
          if ((el._config & (CONFIG_VERDICT | CONFIG_FRAME | CONFIG_ASYNC | CONFIG_OWN_PROBE)) === CONFIG_VERDICT && !(c._config & CONFIG_ASYNC)) {
            const t = resolveTx(
              c._config & CONFIG_HELD ? txOf(c) : flushTransaction
            ), x = ext(el);
            if (x._readIn !== t) {
              x._readIn = t;
              recompute(el);
            }
          }
        }
        if (observeFlightHook && !c._type)
          c._flags |= el._config & CONFIG_VERDICT & (el._statusFlags & STATUS_PENDING && (c._config & CONFIG_STAGED || c._statusFlags & STATUS_UNINITIALIZED) ? c._config : -1);
      }
    }
    if (false)
      shadowExpect(
        c,
        el,
        tracking,
        0,
        spectating,
        snapshotCaptureActive && (c._config & CONFIG_IN_SNAPSHOT_SCOPE) !== 0 && el._x?._snapshotValue !== void 0 && !(el._statusFlags & STATUS_ERROR)
      );
    if (el._config & CONFIG_HELD && !(el._config & CONFIG_OVERRIDE) && !(c._config & CONFIG_CHILDREN_FORBIDDEN)) {
      if (el._statusFlags & STATUS_UNINITIALIZED) joinPass(c, el);
      else committed = frameRead(c, el);
    }
  } else if (false) shadowExpect(null, el, tracking, 0, spectating, false);
  if (laneReadHook && el._config & CONFIG_OVERRIDE) {
    const v = laneReadHook(c, el);
    if (v !== NOT_PENDING) return v;
  }
  if (false)
    warnStrictReadUntracked(strictRead, {
      ownerId: c?.id,
      ownerName: c?._name,
      nodeName: el?._name
    });
  if (snapshotCaptureActive && c && c._config & CONFIG_IN_SNAPSHOT_SCOPE) {
    const sv = el._x?._snapshotValue;
    if (sv !== void 0 && !(el._statusFlags & STATUS_ERROR)) {
      const snapshot2 = sv === NO_SNAPSHOT ? void 0 : sv;
      const current = el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value;
      if (current !== snapshot2 && (context !== refOwner || tracking))
        c._flags |= REACTIVE_SNAPSHOT_STALE;
      if (false) shadowActual(SLOT_SNAPSHOT);
      return snapshot2;
    }
  }
  if (laneStageHook && el._statusFlags & STATUS_PENDING && !committed && !(el._config & CONFIG_OVERRIDE) && !(el._statusFlags & STATUS_UNINITIALIZED)) {
    if (c !== null && c._config & CONFIG_VERDICT && !(c._config & CONFIG_MOUNT_AHEAD && c._statusFlags & STATUS_UNINITIALIZED))
      committed = observeFlightHook(c, el);
    else if (passLane !== null && (!(c?._statusFlags & STATUS_UNINITIALIZED) || bornOfLaneRerun(c)))
      committed = laneServedHook(c, el, true);
  }
  if (el._statusFlags & STATUS_PENDING && !committed) {
    if (c) {
      if (false) {
        const message = "[PENDING_ASYNC_FORBIDDEN_SCOPE] Reading a pending async value inside createTrackedEffect or onSettled serves the committed value (and throws while uninitialized). Use createEffect instead which supports async-aware reactivity.";
        reportDiagnostic(
          emitDiagnostic(
            {
              code: "PENDING_ASYNC_FORBIDDEN_SCOPE",
              kind: "async",
              severity: "warn",
              message,
              ownerId: c.id,
              ownerName: c._name,
              nodeName: el?._name
            },
            c
          )
        );
      }
      if (!(c._config & CONFIG_CHILDREN_FORBIDDEN || refOwner !== 0 && !tracking) || el._statusFlags & STATUS_UNINITIALIZED) {
        if (observeFlightHook && servesStaged(c, el, el)) {
          if (false) shadowActual(SLOT_P);
          return el._pendingValue;
        }
        if (!tracking && !spectating && el !== c) link(el, c);
        if (false) noteThrownRead(el, el._x?._error);
        throw el._x?._error;
      }
    } else if (el._statusFlags & STATUS_UNINITIALIZED) {
      throw el._x?._error;
    }
  }
  if (el._fn && el._statusFlags & STATUS_ERROR) {
    if (reread && el._time < clock && !(el._flags & REACTIVE_ZOMBIE)) {
      recompute(el);
      if (false) shadowActual(SLOT_E);
      return read(el);
    }
    if (!committed && el._config & CONFIG_STAGED_ERROR) serve(el, c);
    if (false) noteThrownRead(el, el._x?._error);
    throw el._x?._error;
  }
  if (committed || !c) throwShown(el);
  const value2 = serve(el, committed ? null : c);
  if (!c && typeof el._fn === "function" && el._config & CONFIG_AUTO_DISPOSE && !(el._statusFlags & STATUS_PENDING) && !el._subs) {
    dormantNodes.add(el);
    schedule();
  }
  return value2;
}
function bornOfLaneRerun(c) {
  const p = c._parent;
  return passLane._parent?._verdict !== passLane && p?._fn && !(p._statusFlags & STATUS_UNINITIALIZED | p._config & CONFIG_FRAME);
}
function throwShown(el) {
  if (el._x?._shownError) {
    if (false) noteThrownRead(el, el._x._shownError);
    throw el._x._shownError;
  }
}
function serve(el, c) {
  if (el._pendingValue !== NOT_PENDING && el._statusFlags & STATUS_UNINITIALIZED && (!c || spectating || c._config & CONFIG_CHILDREN_FORBIDDEN)) {
    if (refOwner !== 0) {
      const pass2 = creatorPass(context);
      if (pass2 && el._config & CONFIG_HELD && bornInto(pass2, txOf(el))) {
        if (false) shadowActual(SLOT_P);
        return el._pendingValue;
      }
    }
    if (false) {
      const e = new NotReadyError(null);
      noteThrownRead(el, e);
      throw e;
    }
    throw new NotReadyError(null);
  }
  const u = c && unflushedStaged ? unflushedValue(el) : NOT_PENDING;
  if (u !== NOT_PENDING) {
    markLateLinker(c);
    if (false) shadowActual(el._config & CONFIG_HELD ? SLOT_P : SLOT_C);
    return u;
  }
  if (readerSeesCommitted(el, c) || observeFlightHook && c._config & CONFIG_VERDICT && !(el._statusFlags & STATUS_UNINITIALIZED) && stagedScreen(c, el) && !throwShown(el)) {
    if (false) shadowActual(SLOT_C);
    return el._value;
  }
  if (true)
    stagedRead(c, el);
  if (el._config & CONFIG_STAGED_ERROR) {
    if (false) noteThrownRead(el, el._pendingValue);
    throw el._pendingValue;
  }
  if (false) shadowActual(SLOT_P);
  return el._pendingValue;
}
function stagedRead(c, el) {
  if (!(el?._statusFlags & STATUS_UNINITIALIZED)) {
    if (laneServedHook && passLane !== null) laneServedHook(c, null);
    c._flags |= REACTIVE_STAGED_READ;
    if (false) shadowExternalRaise(c, RAISE_FL);
    if (laneSeamsHook && (passLane !== null || c._type && c._config & CONFIG_VERDICT))
      stagedReaders.push(c);
  }
}
function stagedScreen(c, el) {
  if (flushTransaction === null || bornInto(c, flushTransaction) || (el?._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD || // This flush's own write read by a pass with an inherited posture is the
  // frame's derivation (D-25, #4544).
  observeFlightHook && holdStagingHook(c, el))
    return false;
  if (laneStageHook && el && fresh && passLane && c._flags >> WINDOW_KINDS != 1)
    passLane._opened = 1;
  staleReader(c, flushTransaction);
  return true;
}
function notePromotedWrite(el) {
  if (globalQueue._running || el._config & CONFIG_PROMOTED) return;
  el._config |= CONFIG_PROMOTED;
  promotedWrites.push(el);
}
function captureWriteSnapshot(el, current) {
  if (el._config & CONFIG_NO_SNAPSHOT || el._fn !== void 0 || el._x?._snapshotValue !== void 0)
    return;
  takeSnapshot(el, current);
}
function takeSnapshot(el, value2) {
  ext(el)._snapshotValue = value2 === void 0 ? NO_SNAPSHOT : value2;
  el._config |= CONFIG_HAS_SNAPSHOT;
  snapshotSources.add(el);
}
var writeHook = null;
function setWriteHook(hook) {
  writeHook = hook;
}
function isSame(el, a, b) {
  if (el._equals === isEqual) return a === b;
  try {
    return el._equals && el._equals(a, b);
  } catch (e) {
    if (false) forgetThrownRead();
    if (!(e instanceof NotReadyError))
      return notifyStatus(el, STATUS_ERROR, e), true;
  }
}
var landing2 = null;
var landed2 = false;
function landThroughSetSignal(el, value2) {
  const outerLanding = landing2;
  const outerLanded = landed2;
  landing2 = el;
  landed2 = false;
  try {
    setSignal(el, () => value2);
    return landed2;
  } finally {
    landing2 = outerLanding;
    landed2 = outerLanded;
  }
}
function setSignal(el, v) {
  if (writeHook !== null) writeHook(el);
  const owned = false;
  if (false) {
    emitDiagnostic({
      code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
      kind: "write",
      severity: "error",
      message: REACTIVE_WRITE_IN_OWNED_SCOPE_SIGNAL_MESSAGE,
      ownerId: owned.id,
      ownerName: owned._name,
      nodeName: el._name,
      data: { operation: "setSignal" }
    });
    throw new Error(ownedScopeWriteMessage(owned));
  }
  const currentValue = el._pendingValue === NOT_PENDING ? el._value : el._pendingValue;
  if (typeof v === "function") v = v(currentValue);
  if (laneWriteHook && el._config & CONFIG_OVERRIDE) return laneWriteHook(el, v);
  if (el._config & CONFIG_HELD) joinFuture(txOf(el));
  const custom = observeFlightHook ? el._equals !== isEqual : null;
  const valueChanged = !!(el._statusFlags & STATUS_UNINITIALIZED) || !!el._x?._shownError || (custom === false ? currentValue !== v : !isSame(el, currentValue, v));
  if (!valueChanged) return v;
  if (false) {
    if (el === landing2) landed2 = true;
    else attrHooks.write(el, currentValue, v);
  }
  if (snapshotCaptureActive) captureWriteSnapshot(el, currentValue);
  const wasStaged = el._pendingValue !== NOT_PENDING;
  if (!wasStaged) queuePendingNode(el);
  else if (el._config & CONFIG_HELD && !globalQueue._running) stashFlushed(el);
  el._pendingValue = custom && wasStaged && !(el._statusFlags & STATUS_UNINITIALIZED || el._x?._shownError) && isSame(el, el._value, v) ? el._value : v;
  if (false) devTrackHeldPending(el);
  if (context !== null) notePromotedWrite(el);
  if (el._fn !== void 0) el._time = clock;
  if (wasStaged && el._notifiedAt === notifyEpoch) return v;
  insertSubs(el);
  schedule();
  return v;
}
function setMemo(el, v) {
  const held3 = el._config & CONFIG_HELD && !(el._flags & REACTIVE_MANUAL_WRITE) && txOf(el) !== flushTransaction;
  if (held3 && typeof v === "function") {
    const value2 = v(el._value);
    v = () => value2;
  }
  if (el._statusFlags & STATUS_ERROR) {
    el._x._shownError = el._x._error;
    notifyStatus(el, STATUS_NONE);
  }
  v = setSignal(el, v);
  el._config &= ~CONFIG_STAGED_ERROR;
  if (held3) {
    el._flags = el._flags & ~REACTIVE_CHECK | REACTIVE_DIRTY;
    insertIntoHeap(el, dirtyQueue);
    schedule();
  } else if (el._pendingValue !== NOT_PENDING) el._flags |= REACTIVE_MANUAL_WRITE;
  return v;
}
function runWithOwner(owner, fn, arg) {
  if (false) {
    const message = "[RUN_WITH_DISPOSED_OWNER] runWithOwner called with a disposed owner. Children created inside will never be disposed.";
    reportDiagnostic(
      emitDiagnostic(
        {
          code: "RUN_WITH_DISPOSED_OWNER",
          kind: "owner",
          severity: "warn",
          message,
          ownerId: owner.id,
          ownerName: owner._name
        },
        owner
      )
    );
  }
  let prevEntry;
  if (false) {
    let o = context._parent;
    while (o && o !== owner) o = o._parent;
    if (o) prevEntry = setAncestorEntry(owner);
  }
  const oldContext = context;
  const prevTracking = tracking;
  context = owner;
  tracking = false;
  try {
    return arg === void 0 ? fn() : fn(arg);
  } finally {
    context = oldContext;
    tracking = prevTracking;
    if (false) setAncestorEntry(prevEntry);
  }
}
function staleValues(fn, set = true) {
  const prevStale = stale;
  stale = set;
  try {
    return fn();
  } finally {
    stale = prevStale;
  }
}
function markRefresh(node, check) {
  const owned = false;
  if (false) {
    emitDiagnostic({
      code: "REACTIVE_WRITE_IN_OWNED_SCOPE",
      kind: "write",
      severity: "error",
      message: REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE,
      ownerId: owned.id,
      ownerName: owned._name,
      nodeName: node._name,
      data: { operation: "refresh" }
    });
    throw new Error(REACTIVE_WRITE_IN_OWNED_SCOPE_REFRESH_MESSAGE);
  }
  if (!check && typeof node._fn === "function" && !(node._flags & REACTIVE_DISPOSED)) {
    node._flags = node._flags & ~REACTIVE_CHECK | REACTIVE_DIRTY | (node._flags & (REACTIVE_DIRTY | REACTIVE_CHECK | REACTIVE_IN_HEAP) ? 0 : REACTIVE_REASK);
    if (false) attrHooks.refreshed(node);
    insertIntoHeap(node, dirtyQueue);
    schedule();
  }
}

// src/core/verdict.ts
function watchVerdict(c, unanswered = false) {
  if (unanswered) c._flags |= REACTIVE_PROBE_UNANSWERED;
  stagedReaders.push(c);
}
function route(c, t) {
  if (!passLane && !(c._flags & (REACTIVE_JOINED | REACTIVE_STAGED_READ)) && !(c._config & CONFIG_HELD_FRAME && bornInto(c, resolveTx(t))))
    setPassLane(verdictLane(t));
  c._flags |= REACTIVE_LANE_READ;
}
function observeFlight(c, el) {
  if (el._config & CONFIG_INPUTS_PUBLISHED || el._config & CONFIG_HELD && bornInto(c, txOf(el)))
    return false;
  if (globalQueue._running && c._fam?.live.size !== 0) {
    joinFuture(null);
    if (!(el._config & CONFIG_HELD)) queuePendingNode(el);
    ahead.splice(ahead.indexOf(c) >>> 0, 1);
    verdictRead(c, flushTransaction, true);
  }
  return true;
}
var latestActive = false;
var probing = false;
var probeFound = false;
function verdictRead(c, t, plain) {
  route(c, t);
  if (plain) staleReader(c, t);
  else if (probing && t._reruns[t._reruns.length - 1] !== c) t._reruns.push(c);
}
function provisionalVerdict(c, notFinal) {
  if (flushTransaction) {
    if (probing && notFinal) probeFound = true;
    verdictRead(c, flushTransaction);
    if (probing && c._flags & REACTIVE_STAGED_READ) watchVerdict(c);
    return;
  }
  watchVerdict(c, !probing || notFinal);
}
function quietPending(el) {
  const x = el._x;
  if (!x) return false;
  if (x._pendingSources) {
    for (const source of x._pendingSources) if (!source._x?._reask) return false;
    return true;
  }
  return x._reask;
}
function heldNotFinal(owner) {
  if ((owner._statusFlags & STATUS_PENDING) !== 0 && (!quietPending(owner) || heldBeneath(owner)))
    return true;
  return owner._pendingValue !== NOT_PENDING && !latestActive && (!owner._x._reask || heldBeneath(owner)) && (owner._x._shownError || !owner._equals || !owner._equals(owner._value, owner._pendingValue));
}
function aheadError(el) {
  const e = el._statusFlags & STATUS_PENDING && (el._x?._aheadError || el._x?._shownError);
  if (e) throw e;
}
function heldBeneath(el, staged3) {
  for (let d = el._deps; d !== null; d = d._nextDep) {
    const dep = d._dep;
    if ((dep._config & CONFIG_HELD || staged3 && !(dep._config & CONFIG_OVERRIDE)) && dep._pendingValue !== NOT_PENDING && !dep._x?._reask && !isSame(dep, dep._value, dep._pendingValue))
      return true;
  }
  return false;
}
function pendingVerdict(c, el) {
  if (probing && (!quietPending(el) || heldBeneath(el))) probeFound = true;
  if (c && tracking) {
    if (el._config & CONFIG_HELD) verdictRead(c, txOf(el));
    else if (globalQueue._running) {
      if (!probing) {
        c._flags & REACTIVE_LANE_READ || ahead.push(c);
        flushTransaction || (joinFuture(null), flushTransaction.latest = 1);
      } else if (flushTransaction?.latest) return route(c, flushTransaction);
      provisionalVerdict(c, false);
    }
  }
}
function markVerdictReader(window) {
  const c = creatorPass(context);
  if (c && tracking) {
    if (left.has(c)) return watchVerdict(c, true), 1;
    const restart = c === adopter && flushTransaction && c._flags & REACTIVE_JOINED && !(c._config & CONFIG_VERDICT) && !(c._statusFlags & STATUS_UNINITIALIZED);
    c._flags |= REACTIVE_PROBED | REACTIVE_WINDOW | window << WINDOW_KINDS | (creatorReads(c, 0) || (c._config |= CONFIG_VERDICT, 0));
    if (restart && c._config & CONFIG_VERDICT) {
      setAdopter(null);
      dropFlushTx();
      c._flags |= REACTIVE_MISSED_WAKE;
      c._loading = true;
      throw new NotReadyError(null);
    }
    if (false) shadowWindow(c);
    if (false) c._devWindows = (c._devWindows ?? 0) | window;
  }
}
function latest(fn) {
  if (markVerdictReader(2)) return fn();
  const prev = latestActive, prevVerdict = verdict;
  latestActive = true;
  setVerdict(verdictValue);
  try {
    return fn();
  } finally {
    latestActive = prev;
    setVerdict(prevVerdict);
  }
}
function isPending(fn) {
  const plain = markVerdictReader(1);
  const prevProbing = probing;
  const prevFound = probeFound;
  const prevVerdict = verdict;
  probing = !plain;
  probeFound = false;
  if (!plain) setVerdict(verdictValue);
  try {
    fn();
    return probeFound;
  } catch (e) {
    if (e instanceof NotReadyError && !probeFound && context !== null) throw e;
    if (false) forgetThrownRead();
    return probeFound;
  } finally {
    probing = prevProbing;
    probeFound = prevFound;
    setVerdict(prevVerdict);
  }
}
function staged(el) {
  if (el._config & CONFIG_STAGED_ERROR) throw el._pendingValue;
  return el._pendingValue;
}
function heldLatest(el, c) {
  const u = unflushedValue(el);
  if (u === NOT_PENDING) return staged(el);
  if (c) markLateLinker(c);
  return u;
}
function verdictValue(el, c) {
  const owner = el;
  const owned = !!c && !(c._config & CONFIG_CHILDREN_FORBIDDEN);
  const tracked = owned && tracking;
  const prevProbing = probing;
  const prevLatest = latestActive;
  probing = false;
  latestActive = false;
  setVerdict(null);
  prepareComputed(owner, false);
  if (c && tracking) {
    link(el, c);
    if (el._pendingValue !== NOT_PENDING)
      ext(el)._askedIn = el._config & CONFIG_HELD ? txOf(el) : flushTransaction || clock;
    if (el._fn) pullComputed(owner, c);
  }
  setVerdict(verdictValue);
  latestActive = prevLatest;
  probing = prevProbing;
  const sv = snapshotCaptureActive && c && c._config & CONFIG_IN_SNAPSHOT_SCOPE ? el._x?._snapshotValue : void 0, served2 = sv !== void 0 && !(owner._statusFlags & STATUS_ERROR);
  if (false) shadowExpect(c, el, tracking, latestActive ? 2 : 1, spectating, served2);
  if (served2) {
    const snapshot2 = sv === NO_SNAPSHOT ? void 0 : sv;
    if ((el._pendingValue !== NOT_PENDING ? el._pendingValue : el._value) !== snapshot2 && (context !== refOwner || tracking))
      c._flags |= REACTIVE_SNAPSHOT_STALE;
    if (false) shadowActual(SLOT_SNAPSHOT);
    return snapshot2;
  }
  if (probing && GlobalQueue._marked?.(owner)) {
    probeFound = true;
    if (tracked && flushTransaction) verdictRead(c, flushTransaction);
  }
  if (el._config & CONFIG_OVERRIDE && !(owner._statusFlags & STATUS_ERROR && !(el._config & CONFIG_GUESS))) {
    const l = txOf(el), flying = (owner._statusFlags & STATUS_PENDING) !== 0 && !quietPending(owner), guess2 = el._config & CONFIG_GUESS, v = guess2 ? 0 : latestActive && !flying ? latestOf(el) : screenOf(el);
    if (v !== NOT_PENDING) {
      const inLane = passLane !== null && sameLane(passLane, l);
      if (tracked) verdictRead(c, l._parent ?? l);
      if (guess2) {
        if (probing && (flying || landed(el) && (!el._equals || !el._equals(latestOf(el), el._pendingValue))))
          probeFound = true;
        if (false) shadowActual(SLOT_LV);
        return latestOf(el);
      }
      if (probing && (flying || parkUp(resolveTx(l._parent ?? l)))) probeFound = true;
      else if (probing && !inLane && l._held && !el._x._shown && el._pendingValue !== NOT_PENDING && (!el._equals || !el._equals(el._value, el._pendingValue))) {
        probeFound = true;
        if (tracked) staleReader(c, l);
      }
      if (false) shadowActual(latestActive && !flying ? SLOT_LV : SLOT_DV);
      return v;
    }
  }
  if (false)
    warnStrictReadUntracked(strictRead2, {
      ownerId: c?.id,
      ownerName: c?._name,
      nodeName: owner?._name
    });
  const uninitialized = (owner._statusFlags & STATUS_UNINITIALIZED) !== 0;
  if (el._config & CONFIG_HELD) {
    if (!uninitialized) {
      const t = txOf(el);
      if (tracked && !probing && c._type === EFFECT_RENDER && !passLane && t._verdict?._held && flushTransaction !== t) {
        staleReader(c, t._verdict);
        if (false) shadowActual(SLOT_C);
        return el._value;
      }
      if (tracked) verdictRead(c, t);
      if (probing)
        if (c?._config & CONFIG_HELD && !c._x._transaction?._lane) {
          if (el._pendingValue !== NOT_PENDING && !blocked(t)) {
            watchVerdict(c);
            if (false) shadowActual(SLOT_P);
            return staged(el);
          }
          if (!c._x._q) staleReader(c, t);
        } else {
          if (heldNotFinal(owner)) probeFound = true;
          if (owned && !tracked && !c._x?._q && !(c._statusFlags & STATUS_UNINITIALIZED))
            watchVerdict(c);
        }
      if (latestActive && el._pendingValue !== NOT_PENDING) {
        if (guessed && marked.has(el) && blocked(t)) {
          if (tracked) keptEdge(el, c);
          if (false) shadowActual(SLOT_C);
          return el._value;
        }
        if (!tracked && flushTransaction && !globalQueue._running) joinFuture(t);
        if (false) shadowActual(SLOT_P);
        return heldLatest(el, tracked ? c : null);
      }
      if (latestActive) aheadError(owner);
      if (false) shadowActual(SLOT_C);
      return el._value;
    }
    if (el._pendingValue !== NOT_PENDING && (!(owner._statusFlags & STATUS_PENDING) || latestActive && !probing)) {
      if (probing && owned) joinPass(c, el);
      if (false) shadowActual(SLOT_P);
      return staged(el);
    }
  } else if (el._pendingValue !== NOT_PENDING) {
    if (owner._statusFlags & STATUS_PENDING && (!uninitialized || probing && !(el._config & CONFIG_STAGED_ERROR)))
      pendingVerdict(tracked ? c : null, owner);
    else if (tracked && globalQueue._running)
      flushTransaction && !el._fn && el._pendingValue === el._value && Object.is(el._pendingValue, el._value) ? route(c, flushTransaction) : provisionalVerdict(
        c,
        !latestActive && !uninitialized && !(el._fn && owner._x?._reask && !heldBeneath(owner, true))
      );
    else if (tracked && probing) watchVerdict(c);
    if (latestActive || uninitialized || owned && !tracked) {
      if (globalQueue._running) {
        if (false) shadowActual(SLOT_P);
        return staged(el);
      }
      if (c) markLateLinker(c);
    }
    if (false) shadowActual(SLOT_C);
    return el._value;
  }
  if (owner._statusFlags & STATUS_PENDING) {
    if (!uninitialized) {
      pendingVerdict(tracked ? c : null, owner);
      if (latestActive) aheadError(owner);
      if (false) shadowActual(SLOT_C);
      return el._value;
    }
    if (c && !tracking && !spectating && el !== c) link(el, c);
    throw owner._x?._error;
  }
  if (el._fn && owner._statusFlags & STATUS_ERROR) throw owner._x._error;
  if (false) shadowActual(SLOT_C);
  return el._value;
}
function holdWork(n, source) {
  if ((n._config & (CONFIG_ASYNC | CONFIG_OWN_PROBE)) === CONFIG_ASYNC && (!(n._statusFlags & STATUS_PENDING) || n._x._transaction?._lane || source._flags & REACTIVE_REASK))
    return n._config &= ~CONFIG_VERDICT;
}
function stageMark(node, el) {
  if (el._config & CONFIG_STAGED_ERROR && !(node._config & (CONFIG_REDERIVE | CONFIG_STAGED_ERROR | EFFECT_TRACKED << 23))) {
    for (let d = node._deps; d; d = d._nextDep)
      if (d._dep._config & CONFIG_STAGED_ERROR && !(node._x?._transaction?._lane && (!(d._dep._config & CONFIG_GUESS) || d._dep._x._transaction === node._x._transaction))) {
        node._pendingValue = el._pendingValue;
        node._config |= CONFIG_STAGED_ERROR;
        queuePendingNode(node);
        node._fam?.st(STATUS_ERROR);
        return settlePendingSource(node);
      }
  }
}
function keepReaders(el) {
  for (let s = el._subs; s !== null; s = s._nextSub) {
    const r = s._sub;
    if ((r._config & (CONFIG_HELD | CONFIG_STAGED)) !== (CONFIG_HELD | CONFIG_STAGED) || r._type)
      continue;
    let d = r._deps;
    while (d !== null && (d._dep === el || !(d._dep._config & CONFIG_HELD))) d = d._nextDep;
    if (d !== null) continue;
    if (heldMountUnder(r, null)) continue;
    deleteFromHeap(r, dirtyQueue);
    r._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
    r._config &= ~CONFIG_HELD;
    queuePendingNode(r);
    insertSubs(r);
  }
}
function attachWaits(node) {
  if (waiting?.has(node))
    return globalQueue.enqueue(
      node._type,
      node._boundRunEffect ??= GlobalQueue._runEffect.bind(null, node)
    ), true;
  return false;
}
function holdStaging(c, el) {
  const r = c._x?._readIn, a = el?._x?._askedIn, h = el && resolveTx(el._config & CONFIG_HELD ? el._x._transaction : flushTransaction);
  if (el && !c._type && !passLane && el._fn && (el._config & (CONFIG_VERDICT | CONFIG_ASYNC | CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_VERDICT)
    return true;
  return r && !(c._config & (CONFIG_OWN_PROBE | CONFIG_FRAME) || c._flags & (REACTIVE_WINDOW | REACTIVE_PROBE_UNANSWERED)) && (!el || el._pendingValue !== NOT_PENDING && !(el._config & (CONFIG_ASYNC | CONFIG_OVERRIDE)) && a !== clock && !(typeof a == "object" && resolveTx(a) === h) && resolveTx(r) === h) && (!passLane || passLane._parent._verdict === passLane && (setPassLane(null), true));
}
var armed = [];
var parks = [];
function park2(r, t) {
  const p = r._x._parked = r._x._inFlight, done = () => {
    const i = parks.indexOf(r);
    if (i !== -1 && r._x._parked === p) parks.splice(i, 1), schedule();
  };
  if (t._nodes.some((n) => {
    if (n._statusFlags & STATUS_PENDING && (n === r || n._x._pendingSources?.has(r))) {
      if (n._type === EFFECT_RENDER) return true;
      for (let s = n._subs; s; s = s._nextSub) {
        const e = s._sub;
        if (e._type === EFFECT_RENDER ? e._statusFlags & STATUS_PENDING || e._flags & REACTIVE_FRAME_READ : e._config & CONFIG_REDERIVE && e._statusFlags === STATUS_PENDING)
          return true;
      }
    }
  })) {
    parks.indexOf(r) === -1 && parks.push(r);
    p.then(done, done);
  }
}
function parkUp(t) {
  for (let i = parks.length - 1; i >= 0; i--) {
    const x = parks[i]._x, l = x._transaction;
    if (!x._parked || parks[i]._flags & REACTIVE_DISPOSED) parks.splice(i, 1);
    else if (l?._lane && resolveTx(l._parent) === t) return true;
  }
  return false;
}
var left = /* @__PURE__ */ new Map();
function reask(c, l, cur) {
  if (left.has(c)) return;
  const i = parks.indexOf(c);
  if (i === -1) {
    if (!c._type && c._x?._transaction === l)
      for (let s = c._subs; s; s = s._nextSub) reask(s._sub, l, cur);
    return;
  }
  parks.splice(i, 1);
  leave(c, l, cur);
}
function seat(r, t) {
  list(r, verdictLane(t));
  r._flags |= REACTIVE_LANE_DIRTY;
}
function leave(c, l, cur) {
  const x = c._x;
  left.set(c, !x._shown && c._statusFlags & STATUS_PENDING);
  x._shown = false;
  x._transaction = null;
  x._parked = void 0;
  c._pendingValue = NOT_PENDING;
  c._config &= ~(CONFIG_OVERRIDE | CONFIG_VERDICT);
  if (c !== cur) c._flags |= REACTIVE_DIRTY, enqueueSub(c);
  for (let d = c._deps; d; d = d._nextDep) {
    const n = d._dep;
    if (n._fn && n._x?._transaction === l && !left.has(n)) leave(n, l, cur);
  }
}
var adoptParked = (r, visit) => {
  if (visit === 2) {
    const l = r._x._transaction;
    if (parks.length && isVerdict(l)) reask(r, l, r);
    return false;
  }
  if (visit) {
    const i = armed.indexOf(r);
    if (i < 0) return false;
    armed.splice(i, 1);
    const parked = r._x._parked;
    deleteFromHeap(r, dirtyQueue);
    r._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
    r._x._parked = void 0;
    releaseFlightTeardown(r);
    try {
      handleAsync(r, parked.then());
    } catch {
    }
    r._x._blocked = true;
    notifyStatus(r, STATUS_PENDING, new NotReadyError(r));
    return true;
  }
  if (!(r._type || r._config & CONFIG_ASYNC))
    for (let s = r._subs; s !== null; s = s._nextSub) {
      const e = s._sub;
      if (e._type && e._modified) {
        e._modified = false;
        enqueueSub(e);
      }
      arm(e);
    }
  arm(r);
  return false;
};
var arm = (r) => r._x?._parked && !(r._flags & (REACTIVE_DIRTY | REACTIVE_CHECK | REACTIVE_IN_HEAP)) && !armed.includes(r) && armed.push(r);
function r5(r, t) {
  if (!r) {
    if (t) return parkUp(t);
    armed.length = 0;
    left.clear();
    return;
  }
  if (isThenable(r._x?._inFlight)) {
    if (!blocked(t)) return 1;
    park2(r, t);
    seat(r, t);
  } else if (blocked(t)) {
    if (left.has(r)) seat(r, t);
    for (let s = r._subs, n; s; s = s._nextSub)
      if (isThenable((n = s._sub)._x?._inFlight) && n._x._pendingSources?.has(n) && n._config & CONFIG_HELD && txOf(n) === t && // A flight asked over the screen is no frame question.
      !(n._flags & REACTIVE_FRAME_READ)) {
        park2(n, t);
        if (left.get(n)) seat(n, t), enqueueSub(n);
      }
  }
}
function revert() {
  for (const n of pendingNodes)
    if (n._pendingValue === n._value && (!n._fn || n._flags & REACTIVE_MANUAL_WRITE))
      unwake(n);
  if (heldRewrites.length !== 0) for (const n of heldRewrites.splice(0)) unwake(n);
}
function unwake(n) {
  if (n._pendingValue === NOT_PENDING || !isSame(n, tickBase(n), n._pendingValue)) return;
  for (let s = n._subs; s !== null; s = s._nextSub) {
    const sub = s._sub;
    if (!(sub._flags & REACTIVE_IN_HEAP) || sub._flags & REACTIVE_MISSED_WAKE || sub._config & CONFIG_VERDICT)
      continue;
    let same2 = true;
    for (let d = sub._deps; d !== null && same2; d = d._nextDep) {
      const dep = d._dep;
      const fn = dep._fn !== void 0;
      same2 = !(fn && dep._flags & (REACTIVE_IN_HEAP | REACTIVE_DIRTY | REACTIVE_CHECK)) && (dep._pendingValue === NOT_PENDING || fn && !(dep._flags & REACTIVE_MANUAL_WRITE) || isSame(dep, tickBase(dep), dep._pendingValue));
    }
    if (same2) {
      deleteFromHeap(sub, dirtyQueue);
      sub._flags &= ~(REACTIVE_DIRTY | REACTIVE_CHECK);
    }
  }
}
function pass(el, tail) {
  if (!tail) {
    el._x._aheadError = (el._config & (CONFIG_STAGED_ERROR | CONFIG_HELD)) === (CONFIG_STAGED_ERROR | CONFIG_HELD) ? el._pendingValue : void 0;
    return false;
  }
  if (guessing && flushTransaction !== null && resolveTx(flushTransaction)._guessed || passLane !== null || el._statusFlags & STATUS_UNINITIALIZED)
    return false;
  for (let d = el._deps; d !== null; d = d._nextDep) {
    const dep = d._dep;
    if (dep._pendingValue !== NOT_PENDING ? !isSame(dep, dep._value, dep._pendingValue) : dep._fn && dep._statusFlags & STATUS_PENDING)
      return false;
    if (d === el._depsTail) break;
  }
  return true;
}
installVerdictHooks(
  observeFlight,
  holdWork,
  stageMark,
  keepReaders,
  attachWaits,
  holdStaging,
  adoptParked,
  r5,
  revert,
  pass
);
GlobalQueue._witnessMark = () => {
  if (probing) probeFound = true;
};

// src/core/action.ts
function inTransaction(t, q, fn) {
  const prevQ = question;
  setQuestion(q);
  joinFuture(t);
  const result = fn();
  if (actionDepth === 0) flush();
  setQuestion(prevQ);
  return result;
}
function action(genFn) {
  return (...args) => {
    if (false) {
      const owner = ownedScope();
      if (owner) {
        emitDiagnostic({
          code: "ACTION_CALLED_IN_OWNED_SCOPE",
          kind: "write",
          severity: "error",
          message: ACTION_CALLED_IN_OWNED_SCOPE_MESSAGE,
          ownerId: owner.id,
          ownerName: owner._name
        });
        throw new Error(ACTION_CALLED_IN_OWNED_SCOPE_MESSAGE);
      }
    }
    return new Promise((resolve2, reject) => {
      const it = genFn(...args);
      const t = newTransaction(false);
      t._open = 1;
      t._acted = true;
      const q = nextQuestion();
      const done = (v, e, failed = false) => {
        resolveTx(t)._open--;
        schedule();
        failed ? reject(e) : resolve2(v);
      };
      const step = (v, err) => {
        let r;
        if (false)
          attrHooks.actionStepStart(it, genFn.name || void 0);
        enterAction();
        let effectCallback = false;
        let effectEvent;
        let effectOwner = null;
        if (false) {
          enterCallback();
          effectCallback = inEffectCallback2;
          effectEvent = effectCallbackEvent2;
          effectOwner = effectCallbackOwner2;
          setEffectCallback2(false);
        }
        try {
          r = err ? it.throw(v) : it.next(v);
        } catch (e) {
          exitAction();
          if (false)
            exitCallback(), setEffectCallback2(effectCallback, effectEvent, effectOwner);
          if (false) attrHooks.actionStepEnd(it);
          return done(void 0, e, true);
        }
        exitAction();
        if (false) exitCallback(), setEffectCallback2(effectCallback, effectEvent, effectOwner);
        if (false) attrHooks.actionStepEnd(it);
        if (isThenable(r)) return void r.then(run, (e) => done(void 0, e, true));
        run(r);
      };
      const run = (r) => {
        if (r.done) return done(r.value);
        let settled = false;
        try {
          if (isThenable(r.value))
            return void r.value.then(
              (v) => {
                if (settled) return;
                settled = true;
                inTransaction(t, q, () => step(v));
              },
              (e) => {
                if (settled) return;
                settled = true;
                inTransaction(t, q, () => step(e, true));
              }
            );
        } catch (e) {
          if (settled) return;
          settled = true;
          return void inTransaction(t, q, () => step(e, true));
        }
        inTransaction(t, q, () => step(r.value));
      };
      joinFuture(t);
      const prevQ = question;
      setQuestion(q);
      step();
      setQuestion(prevQ);
    });
  };
}

// src/core/external.ts
var externalSourceConfig = null;
function wireExternalSource(self) {
  const bridgeSignal = signal(void 0, { equals: false, ownedWrite: true });
  const source = externalSourceConfig.factory(self._fn, () => {
    setSignal(bridgeSignal, void 0);
  });
  cleanup(() => source.dispose());
  self._fn = ((prev) => {
    read(bridgeSignal);
    return source.track(prev);
  });
}
function externalUntrack(fn) {
  return externalSourceConfig.untrack(fn);
}
function syncExternalHooks() {
  if (externalSourceConfig) setExternalHooks(wireExternalSource, externalUntrack);
  else setExternalHooks(void 0, void 0);
}
function enableExternalSource(config) {
  const { factory, untrack: untrackFn = (fn) => fn() } = config;
  if (externalSourceConfig) {
    const { factory: oldFactory, untrack: oldUntrack } = externalSourceConfig;
    externalSourceConfig = {
      factory: (fn, trigger) => {
        const oldSource = oldFactory(fn, trigger);
        const source = factory((x) => oldSource.track(x), trigger);
        return {
          track: (x) => source.track(x),
          dispose() {
            source.dispose();
            oldSource.dispose();
          }
        };
      },
      untrack: (fn) => oldUntrack(() => untrackFn(fn))
    };
  } else {
    externalSourceConfig = { factory, untrack: untrackFn };
  }
  syncExternalHooks();
}

// src/core/identities.ts
var counts = null;
var names = /* @__PURE__ */ new WeakMap();
function signalName(node) {
  return node === void 0 ? void 0 : names.get(node);
}
function identify(node) {
  let o = getOwner();
  if (!o) return;
  while (o._config & CONFIG_TRANSPARENT && o._parent) o = o._parent;
  if (o.id == null) return;
  const gen = o._depGen;
  let c = counts.get(o);
  if (c === void 0 || c[0] !== gen) counts.set(o, c = [gen, 0]);
  const sid = o.id + "~" + c[1]++;
  names.set(node, names.has(node) ? "" : sid);
}
function setSignalIdentities(on) {
  counts = on ? counts || /* @__PURE__ */ new WeakMap() : null;
  signalHook = on ? identify : null;
}
var signalHook = null;
function setReadWatch(watch2) {
  if (false) DEV.hooks.onRead = watch2 || void 0;
}

// src/core/context.ts
function createContext(defaultValue, description) {
  if (false)
    return { id: Symbol(description), defaultValue, _undefinedDefault: true };
  return { id: Symbol(description), defaultValue };
}
function getContext(context2, owner = getOwner()) {
  let value2;
  if (owner) value2 = owner._context[context2.id];
  else if (false) throw new NoOwnerError();
  if (value2 === void 0) value2 = context2.defaultValue;
  if (value2 === void 0) {
    throw false ? new ContextNotFoundError(context2, context2.id in owner._context) : new ContextNotFoundError();
  }
  return value2;
}
function setContext(context2, value2, owner = getOwner()) {
  if (!owner) {
    throw new NoOwnerError();
  }
  owner._context = {
    ...owner._context,
    [context2.id]: value2 === void 0 ? context2.defaultValue : value2
  };
}

// src/core/effect.ts
function effect(compute, effect2, error, options) {
  const isUser = !!options?.user;
  const node = createEffectNode(
    compute,
    effect2,
    error,
    isUser ? EFFECT_USER : EFFECT_RENDER,
    options
  );
  recompute(node, true);
  options?.defer ? applyStaged(node) : node._pendingValue === NOT_PENDING && (node._x?._transaction?._lane || node._type === EFFECT_USER || options?.schedule ? globalQueue.enqueue(node._type, runEffect.bind(null, node), node._x?._transaction) : (
    // Type 0: the synchronous first render, not a queued run (D-19).
    runEffect(node, 0)
  ));
  if (false) {
    const message = "[NO_OWNER_EFFECT] Effects created outside a reactive context will never be disposed";
    reportDiagnostic(
      emitDiagnostic(
        {
          code: "NO_OWNER_EFFECT",
          kind: "lifecycle",
          severity: "warn",
          message,
          ownerId: node.id,
          ownerName: node._name,
          data: { effectType: "effect" }
        },
        node
      )
    );
  }
}
function notifyEffectStatus() {
  const actualStatus = this._statusFlags;
  const actualError = this._x?._error;
  if (actualStatus & STATUS_ERROR) {
    globalQueue.notify(this, STATUS_PENDING, 0);
    if (this._type === EFFECT_USER) {
      if (this._statusFlags & STATUS_ERROR) queueEffectRun(this);
      return;
    }
    escalate(
      this,
      unwrapStatusError(actualError),
      false ? actualError.source : void 0
    );
  } else if (
    // A user effect's run owed for a pass a new question has since made
    // pending is for a world that will not commit (F-1, F-2): void — the
    // effect re-runs when that question settles (`settlePendingSource`). A
    // quiet re-ask keeps it: the pass still answers the question asked (F-9).
    this._type === EFFECT_USER
  ) {
    if (actualStatus & STATUS_PENDING && this._modified && !actualError?.source?._x?._reask)
      ext(this)._blocked = !(this._modified = false);
  } else if (this._type === EFFECT_RENDER) {
    globalQueue.notify(this, STATUS_PENDING | STATUS_ERROR, actualStatus, actualError);
    if (false) {
      reportOutsideLoadingBoundary(this);
    }
  }
}
function escalate(node, cause, subject) {
  if (!globalQueue.notify(node, STATUS_ERROR, STATUS_ERROR)) {
    false ? haltReactivityAt(cause, subject ?? node) : haltReactivity(cause);
    throw cause;
  }
}
function runEffect(node, type) {
  if (!node._modified || node._flags & REACTIVE_DISPOSED) return;
  if (type && heldRunHook?.(node)) return;
  if (type && attachHook?.(node)) return;
  if (node._statusFlags & STATUS_ERROR && node._type === EFFECT_USER) {
    const err = unwrapStatusError(node._x?._error);
    node._prevValue = node._value;
    node._modified = false;
    try {
      node._errorFn ? node._errorFn(err, () => {
        const prevCleanup2 = node._cleanup;
        node._cleanup = void 0;
        prevCleanup2?.();
      }) : console.error(err);
    } catch (error) {
      if (false) forgetThrownRead();
      escalate(node, error);
    }
    return;
  }
  const cleanPass = node._x?._error == null;
  let prevStrictRead = false;
  let prevStrictReadEvent;
  if (false) {
    prevStrictReadEvent = strictReadEvent2;
    prevStrictRead = setStrictRead("an effect callback", queueEvent);
    setEffectCallback3(true, queueEvent);
    enterCallback();
  }
  if (false) attrHooks.effectRunStart(node);
  const prevCleanup = node._cleanup;
  node._cleanup = void 0;
  try {
    prevCleanup?.();
    const nextCleanup = node._effectFn(node._value, node._prevValue);
    if (false) {
      throw new Error(
        `${node._name || "effect"} callback returned an invalid cleanup value. Return a cleanup function or undefined.`
      );
    }
    node._cleanup = typeof nextCleanup === "function" ? nextCleanup : void 0;
  } catch (error) {
    if (false) forgetThrownRead();
    ext(node)._error = new StatusError(node, error);
    node._statusFlags |= STATUS_ERROR;
    escalate(node, error);
  } finally {
    if (false) {
      setStrictRead(prevStrictRead, prevStrictReadEvent);
      setEffectCallback3(false);
      exitCallback();
    }
    node._prevValue = node._value;
    node._modified = false;
    if (cleanPass) trimStaleDeps(node);
  }
  if (false) attrHooks.effectRunEnd(node);
}
GlobalQueue._runEffect = runEffect;
function trackedEffect(fn, options) {
  let owed = false, land2;
  const run = () => {
    if (!node._modified || node._flags & REACTIVE_DISPOSED) return;
    if (heldRunHook?.(node)) return;
    if (false) setTrackedQueueCallback(true);
    const epoch = notifyEpoch;
    owed = false;
    try {
      node._modified = false;
      recompute(node);
    } finally {
      if (false) setTrackedQueueCallback(false);
    }
    for (let d = node._deps; d !== null; d = d._nextDep) {
      const dep = d._dep;
      if (dep._pendingValue !== NOT_PENDING && !(dep._config & CONFIG_OVERRIDE) && (dep._pendingValue !== dep._value || !Object.is(dep._pendingValue, dep._value))) {
        if (dep._config & CONFIG_HELD) {
          if (!owed) {
            owed = true;
            txOf(dep)._queues[EFFECT_USER - 1].push(
              land2 ||= () => {
                if (owed) {
                  node._modified = true;
                  run();
                }
              }
            );
          }
        } else if (dep._notifiedAt <= epoch || dep._fn) {
          enqueueSub(node);
          schedule();
          break;
        }
      }
    }
  };
  const node = computed(
    () => {
      const prevCleanup = node._cleanup;
      node._cleanup = void 0;
      prevCleanup?.();
      const cleanup3 = staleValues(fn);
      if (false) {
        throw new Error(
          `${node._name || "trackedEffect"} callback returned an invalid cleanup value. Return a cleanup function or undefined.`
        );
      }
      node._cleanup = typeof cleanup3 === "function" ? cleanup3 : void 0;
    },
    { ...options, lazy: true }
  );
  node._cleanup = void 0;
  node._config = node._config & ~CONFIG_AUTO_DISPOSE | CONFIG_CHILDREN_FORBIDDEN;
  node._modified = true;
  node._type = EFFECT_TRACKED;
  if (false) node._name = "trackedEffect";
  node._run = run;
  enqueueSub(node);
  schedule();
  if (false) {
    const message = "[NO_OWNER_EFFECT] Effects created outside a reactive context will never be disposed";
    reportDiagnostic(
      emitDiagnostic(
        {
          code: "NO_OWNER_EFFECT",
          kind: "lifecycle",
          severity: "warn",
          message,
          ownerId: node.id,
          ownerName: node._name,
          data: { effectType: "trackedEffect" }
        },
        node
      )
    );
  }
}
setEffectStatusNotify(notifyEffectStatus);

// src/core/error-hooks.ts
var ambientHook;
var reported = /* @__PURE__ */ new WeakSet();
function configureClientErrors(config) {
  if (config && config.onError !== void 0 && typeof config.onError !== "function") {
    throw new TypeError(`Invalid onError: expected a function, received ${typeof config.onError}.`);
  }
  ambientHook = config ? config.onError : void 0;
}
function hookFor(owner) {
  for (let o = owner; o; o = o._parent) {
    const hook = o[ROOT_ERROR_HOOK];
    if (hook !== void 0) return hook;
  }
  return ambientHook;
}
function labels(owner) {
  const path = [];
  for (let o = owner; o; o = o._parent) {
    const name = o._name;
    if (typeof name === "string" && name.length) path.push(name);
  }
  return path.length ? path.reverse() : void 0;
}
function reportClientError(error, owner, thrower) {
  const isObject = error !== null && (typeof error === "object" || typeof error === "function");
  if (isObject) {
    if (reported.has(error)) return;
    reported.add(error);
  }
  const hook = hookFor(owner);
  if (hook === void 0) return;
  const context2 = {};
  const boundary = labels(owner);
  const path = labels(thrower) ?? boundary;
  if (path !== void 0) context2.ownerPath = path;
  if (boundary !== void 0) context2.boundaryPath = boundary;
  try {
    hook(error, context2);
  } catch (hookError) {
    console.error(hookError);
  }
}

// src/store/types.ts
var $TRACK = Symbol(false ? "STORE_TRACK" : 0);
var $PATCH = Symbol(false ? "STORE_PATCH" : 0);
var $TARGET = Symbol(false ? "STORE_TARGET" : 0);
var $PROXY = Symbol(false ? "STORE_PROXY" : 0);
var $RECORD = Symbol(false ? "VIEW_RECORD" : 0);
var rawValues = /* @__PURE__ */ new WeakSet();
var rawValuesUsed = false;
var $STORE = Symbol(false ? "STORE_TARGET" : 0);
var storeKeys = null;
function installStoreKeys(fn) {
  storeKeys = fn;
}
function isRawValue(value2) {
  return rawValuesUsed && rawValues.has(value2);
}
function markRaw(value2) {
  if (typeof value2 === "function") {
    if (value2.prototype) wrappableProtos.set(value2.prototype, false);
  } else if (isWrappable(value2)) {
    rawValuesUsed = true;
    rawValues.add(value2);
  }
  return value2;
}
function markRawOne(v) {
  if (isWrappable(v)) {
    if (v[$STORE] !== void 0) return;
    rawValuesUsed = true;
    rawValues.add(v);
  }
}
function markRawIngest(container) {
  if (Array.isArray(container)) {
    for (let i = 0, len = container.length; i < len; i++) markRawOne(container[i]);
  } else {
    for (const k in container) markRawOne(container[k]);
  }
}
var OBJECT_PROTO = Object.prototype;
var wrappableProtos = /* @__PURE__ */ new WeakMap();
function isWrappable(obj) {
  if (obj == null || typeof obj !== "object") return false;
  const proto = Object.getPrototypeOf(obj);
  if (proto === OBJECT_PROTO || proto === null) return true;
  if (Array.isArray(obj)) return true;
  let wrappable = wrappableProtos.get(proto);
  if (wrappable === void 0) {
    wrappable = Object.prototype.toString.call(obj) === "[object Object]" && (typeof Node === "undefined" || !(obj instanceof Node)) && isWrappable(proto);
    wrappableProtos.set(proto, wrappable);
  }
  return wrappable;
}
function ownEnumerableKeys(o) {
  return Reflect.ownKeys(o).filter((k) => Object.prototype.propertyIsEnumerable.call(o, k));
}
var writeOverride = false;
function setWriteOverride(value2) {
  writeOverride = value2;
}

// src/store/parents.ts
var storeParents = /* @__PURE__ */ new WeakMap();

// src/store/edges.ts
function storeName(x) {
  if (x === void 0) return void 0;
  let t = x._config & CONFIG_SLOT_NODE ? x._host : x[$STORE];
  if (t === void 0) return void 0;
  for (let p; (p = storeParents.get(t)) !== void 0; t = p[0])
    if (t._fam !== null || t.c !== null || signalName(t) !== void 0) return void 0;
  return t._fam !== null || t.c !== null ? void 0 : signalName(t) || void 0;
}

// src/core/guesses.ts
var pendingGuesses = [];
var guessesWaiting = () => pendingGuesses.length;
var readFrom = [];
function guessedValueOf(n) {
  let g = pendingGuessOf(n);
  return g !== NOT_PENDING || n._config & CONFIG_OVERRIDE && (g = latestOf(n)) !== NOT_PENDING ? g : n._value;
}
function pendingGuessOf(n) {
  for (let i = pendingGuesses.length - 3; i >= 0; i -= 3)
    if (pendingGuesses[i] === n) return pendingGuesses[i + 1];
  return NOT_PENDING;
}
function optimisticWrite(n, v) {
  if (false) devWarnOptimisticWhileLoading(n);
  const prev = guessedValueOf(n);
  if (typeof v === "function") v = v(prev);
  if (n._equals && n._equals(prev, v) && !(n._config & CONFIG_GUESS || marked.has(n))) return v;
  pendingGuesses.push(n, v, question || nextQuestion());
  if (false) attrHooks.staged(n);
  for (let i = 0; i < readGuesses.length; i += 2)
    if (readGuesses[i + 1] === question) readFrom.push(readGuesses[i]);
  armGuessing();
  armGuessed();
  schedule();
  return v;
}
function applyGuesses(parent) {
  let lane = null;
  for (let i = 0; i < pendingGuesses.length; i += 3) {
    const n = pendingGuesses[i];
    const v = pendingGuesses[i + 1];
    let changed = true, wait = false;
    let holder = null;
    if (n._config & CONFIG_OVERRIDE) {
      changed = !n._equals || !n._equals(latestOf(n), v);
      if (!(n._config & CONFIG_GUESS)) {
        n._pendingValue = NOT_PENDING;
        n._config |= CONFIG_GUESS;
      } else if (n._x._shown) wait = true;
      if (wait) txOf(n)._reguessed = clock;
      setLaneValue(n, txOf(n), v, wait);
      holder = txOf(n)._parent;
    } else {
      let l;
      if (n._config & CONFIG_HELD) l = newLane(holder = txOf(n));
      else {
        if (parent === null && inFlight(n)) parent = newTransaction(false);
        if (parent === null) continue;
        l = lane ??= newLane(parent);
      }
      l._parent._guessed = true;
      n._config |= CONFIG_OVERRIDE | CONFIG_GUESS;
      list(n, l);
      setLaneValue(n, l, v);
    }
    if (parent !== null && holder !== null) merge(parent, holder);
    ext(n)._q = pendingGuesses[i + 2];
    if (changed) {
      laneDirty(n, txOf(n));
    }
  }
  pendingGuesses.length = 0;
}
var applyGuessesAt = (parent) => {
  markJudged();
  if (pendingGuesses.length !== 0) {
    if (parent !== null) {
      for (const r of readFrom) if (lanes.includes(r)) merge(parent, r._parent);
    }
    applyGuesses(parent);
  }
  let k = 0;
  for (let i = 0; i < readGuesses.length; i += 2)
    if (lanes.includes(readGuesses[i]))
      readGuesses[k++] = readGuesses[i], readGuesses[k++] = readGuesses[i + 1];
  readFrom.length = 0;
  readGuesses.length = k;
};
function supersede(n, value2, changed) {
  const l = txOf(n);
  const parent = resolveTx(l._parent ?? l);
  if (changed && n._config & CONFIG_SLOT_NODE && GlobalQueue._echoes?.(latestOf(n), value2))
    changed = false;
  if (changed) {
    dissolveLane(l, parent, n);
    if (l._shown) marked.add(n), n._config &= ~CONFIG_INPUTS_PUBLISHED;
    n._config &= ~(CONFIG_OVERRIDE | CONFIG_GUESS);
    n._x._shown = n._x._revert = false;
    covers.delete(n);
    holdNode(n, parent);
    n._pendingValue = value2;
    for (let s = n._subs; s; s = s._nextSub)
      if (s._sub._flags & REACTIVE_ZOMBIE) staleReader(s._sub, parent);
    if (n._subs !== null) insertSubs(n);
  } else {
    landBeneath(n, value2);
    GlobalQueue._confirmed?.(l);
  }
}
function laneCorrections() {
  let judged2 = false;
  const live2 = lanes.slice();
  for (let k = 0; k < live2.length; k++) {
    const l = live2[k];
    if (lanes.indexOf(l) === -1) continue;
    const p = resolveTx(l._parent);
    if (!p._acted || p._open !== 0 || p._lane || ownFlights(p) || guessFlights(l)) continue;
    judged2 = true;
    for (let i = 0; i < l._nodes.length && lanes.indexOf(l) !== -1; i++) {
      const n = l._nodes[i];
      if (n._config & CONFIG_GUESS && n._x._transaction === l) {
        const truth2 = underOf(n);
        supersede(n, truth2, !n._equals || !n._equals(latestOf(n), truth2));
      }
    }
  }
  return judged2;
}
function guessWrite(el, v) {
  GlobalQueue._slotMerge?.(el);
  const older = stale2(el, question);
  if (GlobalQueue._laneRebase?.(el, v, older) || older) landBeneath(el, v);
  else supersede(el, v, !el._equals || !el._equals(latestOf(el), v));
  schedule();
}
function laneOutcome(el, value2, errored, refreshed) {
  if (!refreshed) joinFuture(txOf(el)._parent);
  if (errored) return true;
  if (flushTransaction !== null) joinFuture(txOf(el)._parent);
  if (stale2(el, answered(el))) {
    landBeneath(el, value2);
    return true;
  }
  supersede(el, value2, !el._equals || !el._equals(latestOf(el), value2));
  return true;
}
function stale2(el, q) {
  return q !== 0 && q < el._x._q;
}
function answered(el) {
  let q = 0;
  for (let l = el._deps; l !== null; l = l._nextDep) {
    const d = l._dep;
    if (d._x !== null && d._x._q > q && d._time === clock) q = d._x._q;
  }
  return q;
}
installGuessLayer(guessWrite);
installGuessHooks(laneOutcome, applyGuessesAt, () => lanes.length !== 0 && laneCorrections());

// src/signals.ts
function onCleanup(fn) {
  if (false) {
    const owner = getOwner();
    if (!owner) {
      const message = "[NO_OWNER_CLEANUP] onCleanup called outside a reactive context will never be run";
      reportDiagnostic(
        emitDiagnostic({
          code: "NO_OWNER_CLEANUP",
          kind: "lifecycle",
          severity: "warn",
          message
        })
      );
    } else if (owner._config & CONFIG_CHILDREN_FORBIDDEN || inRefCallback2()) {
      const message = inRefCallback2() ? "[CLEANUP_IN_FORBIDDEN_SCOPE] Cannot use onCleanup inside a ref callback; register it in the factory that returns the ref (the component body)" : "[CLEANUP_IN_FORBIDDEN_SCOPE] Cannot use onCleanup inside createTrackedEffect or onSettled; return a cleanup function instead";
      emitDiagnostic({
        code: "CLEANUP_IN_FORBIDDEN_SCOPE",
        kind: "lifecycle",
        severity: "error",
        message,
        ownerId: owner.id,
        ownerName: owner._name
      });
      throw new Error(message);
    }
  }
  return cleanup(fn);
}
function accessor(node) {
  const fn = read.bind(null, node);
  fn[$REFRESH] = node;
  return fn;
}
function createSignal(first, second) {
  if (typeof first === "function") {
    const node2 = computed(first, second);
    node2._config &= ~CONFIG_AUTO_DISPOSE;
    return [
      accessor(node2),
      setMemo.bind(null, node2)
    ];
  }
  const node = signal(first, second);
  if (false) registerGraph(node, getOwner());
  if (signalHook !== null) signalHook(node);
  return [accessor(node), setSignal.bind(null, node)];
}
function createOptimistic(first, second) {
  if (typeof first === "function") {
    const node2 = computed(first, second);
    node2._config &= ~CONFIG_AUTO_DISPOSE;
    return [
      accessor(node2),
      optimisticWrite.bind(null, node2)
    ];
  }
  const node = signal(first, second);
  if (false) registerGraph(node, getOwner());
  return [accessor(node), optimisticWrite.bind(null, node)];
}
function createMemo(compute, options) {
  return accessor(computed(compute, options));
}
function createEffect(compute, effectFn, options) {
  if (false) {
    const message = "[MISSING_EFFECT_FN] createEffect requires both a compute function and an effect function. Use `createEffect(() => signal(), value => doWork(value))`. If you want a derived value, use `createMemo`. If you want a one-shot side effect, just call the function directly.";
    emitDiagnostic({
      code: "MISSING_EFFECT_FN",
      kind: "lifecycle",
      severity: "error",
      message
    });
    throw new Error(message);
  }
  effect(compute, effectFn.effect || effectFn, effectFn.error, {
    user: true,
    ...options
  });
}
function createRenderEffect(compute, effectFn, options) {
  effect(compute, effectFn, void 0, options);
}
function createTrackedEffect(compute, options) {
  trackedEffect(compute, options);
}
function createReaction(effectFn, options) {
  let cl = void 0;
  cleanup(() => cl?.());
  const owner = getOwner();
  let arm3;
  return (tracking2) => {
    if (arm3) {
      dispose(arm3);
      arm3 = void 0;
    }
    runWithOwner(owner, () => {
      effect(
        () => {
          const node = getOwner();
          arm3 = node;
          tracking2();
          return node;
        },
        (node) => {
          arm3 = void 0;
          cl?.();
          const cleanup3 = (effectFn.effect || effectFn)?.();
          if (false) {
            throw new Error(
              "Reaction callback returned an invalid cleanup value. Return a cleanup function or undefined."
            );
          }
          cl = cleanup3;
          dispose(node);
        },
        effectFn.error,
        {
          ...options,
          user: true,
          defer: true
        }
      );
    });
  };
}
function watch(fn, onValue, onError, config = 0, inPass, own = flushTransaction) {
  if (config & CONFIG_AUTHORITATIVE) {
    GlobalQueue._truth = truthRead;
    GlobalQueue._confirmed = truthConfirmed;
  }
  computed(
    () => {
      let v, failed = false;
      try {
        v = fn();
      } catch (e) {
        if (e instanceof NotReadyError) throw e;
        if (false) forgetThrownRead();
        v = unwrapStatusError(e);
        failed = true;
      }
      const c = getOwner();
      const lag = config & CONFIG_AUTHORITATIVE && GlobalQueue._lagging?.(c);
      if (lag) throw new NotReadyError(lag);
      const joined = flushTransaction ?? passTx;
      if (c._flags & REACTIVE_JOINED && joined !== null && (own === null || resolveTx(own) !== resolveTx(joined))) {
        staleReader(c, resolveTx(joined));
        return;
      }
      if (failed) return void queueMicrotask(() => onError(v));
      inPass?.(v);
      queueMicrotask(() => onValue(v));
    },
    { _extraConfig: config }
  )._config |= CONFIG_REDERIVE;
}
function resolve(fn) {
  if (false) {
    throw new Error(
      "Cannot call resolve inside a reactive scope; it only resolves the current value and does not track updates."
    );
  }
  return new Promise((res, rej) => {
    createRoot(
      (dispose2) => watch(
        fn,
        (value2) => (res(value2), dispose2()),
        (err) => (rej(err), dispose2())
      )
    );
  });
}
function refresh(target) {
  const node = target?.[$REFRESH];
  if (!node) {
    if (false) {
      const message = "[INVALID_REFRESH_TARGET] refresh() expects a Solid source accessor or refreshable store. Pass the original source target, not a wrapper function or derived property read.";
      emitDiagnostic({
        code: "INVALID_REFRESH_TARGET",
        kind: "write",
        severity: "error",
        message
      });
      throw new Error(message);
    }
    return Promise.resolve(void 0);
  }
  const own = flushTransaction;
  const flight = node._x?._inFlight;
  const later = !!(own === null && node._statusFlags & STATUS_PENDING && !(node._flags & (REACTIVE_CHECK | REACTIVE_DIRTY)) && typeof flight?.then === "function");
  markRefresh(node, later);
  const promise = new Promise((res, rej) => {
    const run = () => {
      if (later && node._x?._inFlight === flight) markRefresh(node);
      let waiter = null;
      const make = () => watch(
        () => {
          if (waiter === null) waiter = getOwner();
          const v = read(node);
          if (node._config & CONFIG_GUESS && node._statusFlags & (STATUS_PENDING | STATUS_ERROR))
            throw node._x?._error;
          return v;
        },
        (value2) => {
          res(typeof target === "function" ? value2 : target);
          dispose(waiter);
        },
        (err) => {
          rej(err);
          dispose(waiter);
        },
        CONFIG_FRESH_READ | CONFIG_AUTHORITATIVE,
        void 0,
        own
      );
      createRoot(make);
    };
    if (later) {
      const re = () => queueMicrotask(run);
      flight.then(re, re);
    } else queueMicrotask(run);
  });
  promise.catch(() => {
  });
  return promise;
}
function until(fn, options) {
  if (false) {
    throw new Error(
      "Cannot call until inside a reactive scope; await it from an action or another imperative scope."
    );
  }
  return new Promise((res, rej) => {
    const signal3 = options?.signal;
    if (signal3?.aborted) return rej(signal3.reason);
    const t = flushTransaction;
    createRoot((dispose2) => {
      let timer;
      let onAbort;
      const settle2 = (fire) => {
        if (timer !== void 0) clearTimeout(timer);
        if (onAbort !== void 0) signal3.removeEventListener("abort", onAbort);
        fire();
        dispose2();
      };
      watch(
        fn,
        (value2) => {
          if (value2) settle2(() => res(value2));
        },
        (err) => settle2(() => rej(err)),
        CONFIG_AUTHORITATIVE,
        (value2) => {
          if (value2 && t !== null && globalQueue._running && resolveTx(t)._open !== 0)
            joinFuture(t);
        }
      );
      if (options?.timeout !== void 0)
        timer = setTimeout(() => settle2(() => rej(new TimeoutError())), options.timeout);
      if (signal3 !== void 0) {
        onAbort = () => settle2(() => rej(signal3.reason));
        signal3.addEventListener("abort", onAbort, { once: true });
      }
    });
  });
}
function onSettled(callback) {
  const owner = getOwner();
  owner && !(owner._config & CONFIG_CHILDREN_FORBIDDEN) ? trackedEffect(() => untrack(callback), false ? { name: "onSettled" } : void 0) : globalQueue.enqueue(EFFECT_USER, function fire() {
    if (dirtyQueue._max >= dirtyQueue._min) return globalQueue.enqueue(EFFECT_USER, fire);
    const cleanup3 = callback();
    if (false) {
      throw new Error(
        "onSettled callback returned an invalid cleanup value. Return a cleanup function or undefined."
      );
    }
    if (false) {
      const message = "[SETTLED_CLEANUP_UNOWNED] onSettled returned a cleanup in an unowned scope; a cleanup can only be honored under an owner. Call your setup helper from an owned scope (e.g. the component body) instead of from inside an event handler, tracked effect, or another onSettled.";
      emitDiagnostic({
        code: "SETTLED_CLEANUP_UNOWNED",
        kind: "lifecycle",
        severity: "error",
        message
      });
      throw new Error(message);
    }
  });
}
function onFlush(callback) {
  if (false) {
    const owner = getOwner();
    if (owner && !(owner._config & CONFIG_CHILDREN_FORBIDDEN) && !inRefCallback2()) {
      const message = "[ON_FLUSH_IN_OWNED_SCOPE] onFlush called in an owned scope (a component body or a computation). It is meant for event handlers and effect callbacks; to run work after this scope's first stable render, use onSettled.";
      reportDiagnostic(
        emitDiagnostic({
          code: "ON_FLUSH_IN_OWNED_SCOPE",
          kind: "lifecycle",
          severity: "warn",
          message,
          ownerId: owner.id,
          ownerName: owner._name
        })
      );
    }
  }
  schedule();
  queueMicrotask(() => {
    callback();
    flush();
  });
}

// src/map.ts
function mapArray(list2, map, options) {
  const keyFn = typeof options?.keyed === "function" ? options.keyed : void 0;
  const indexes = map.length > 1;
  const wrappedMap = false ? ((...args) => {
    setStrictRead(options.name);
    try {
      return map(...args);
    } finally {
      setStrictRead(false);
    }
  }) : map;
  const data = {
    _owner: createOwner(),
    _len: 0,
    _list: list2,
    _items: [],
    _map: wrappedMap,
    _mappings: [],
    _nodes: [],
    _key: keyFn,
    _rows: keyFn || options?.keyed === false ? [] : void 0,
    _indexes: indexes && options?.keyed !== false ? [] : void 0,
    _byIndex: options?.keyed === false,
    _fallback: options?.fallback
  };
  const node = computed(
    updateKeyedMap.bind(data),
    false ? { name: options.name } : void 0
  );
  node._config &= ~CONFIG_AUTO_DISPOSE;
  return accessor(node);
}
var pureOptions = { ownedWrite: true };
function trySmallMove(data, newItems, newLen, start) {
  const oldItems = data._items;
  const oldEnd = data._len - 1;
  const srcPos = [];
  const dstPos = [];
  const runs = [];
  let budget = 256;
  let i = start;
  let j = start;
  while (i <= oldEnd && j <= newLen - 1) {
    const oldItem = oldItems[i];
    const newItem = newItems[j];
    if (oldItem === newItem) {
      const from2 = i;
      do
        j++;
      while (++i <= oldEnd && j < newLen && oldItems[i] === newItems[j]);
      runs.push(from2, j - i + from2, i - from2);
      continue;
    }
    let del = -1;
    let lim = Math.min(32 - srcPos.length, oldEnd - i, budget);
    for (let a = 1; a <= lim; a++) {
      if (oldItems[i + a] === newItem) {
        del = a;
        break;
      }
    }
    budget -= del === -1 ? lim : del;
    let ins = -1;
    lim = Math.min(32 - dstPos.length, newLen - 1 - j, budget);
    for (let a = 1; a <= lim; a++) {
      if (newItems[j + a] === oldItem) {
        ins = a;
        break;
      }
    }
    budget -= ins === -1 ? lim : ins;
    if (del !== -1 && (ins === -1 || del <= ins)) {
      while (del-- > 0) srcPos.push(i++);
      continue;
    }
    if (ins !== -1) {
      while (ins-- > 0) dstPos.push(j++);
      continue;
    }
    if (budget <= 0 || srcPos.length === 32 || dstPos.length === 32) return false;
    srcPos.push(i++);
    dstPos.push(j++);
  }
  for (; i <= oldEnd; i++) {
    if (srcPos.length === 32) return false;
    srcPos.push(i);
  }
  for (; j <= newLen - 1; j++) {
    if (dstPos.length === 32) return false;
    dstPos.push(j);
  }
  return commitSmallMove(data, newItems, newLen, start, srcPos, dstPos, runs);
}
function commitSmallMove(data, newItems, newLen, start, srcPos, dstPos, runs) {
  const oldItems = data._items;
  let i;
  let j;
  let consumed;
  if (dstPos.length !== 0) {
    consumed = new Array(srcPos.length);
    for (j = 0; j < dstPos.length; j++) {
      let found = -1;
      for (i = 0; i < srcPos.length; i++) {
        if (!consumed[i] && oldItems[srcPos[i]] === newItems[dstPos[j]]) {
          found = i;
          break;
        }
      }
      if (found === -1) return false;
      consumed[found] = true;
      dstPos[j] = dstPos[j] << 6 | found;
    }
  }
  for (i = 0; i < srcPos.length; i++) {
    const item = oldItems[srcPos[i]];
    if (item === void 0) return false;
    for (j = start - 1; (j = oldItems.indexOf(item, j + 1)) !== -1; )
      if (!srcPos.includes(j)) return false;
  }
  if (false) smallMoveHits++;
  const oldMappings = data._mappings;
  const oldNodes = data._nodes;
  const mappings = oldMappings.slice(0, newLen);
  const nodes = oldNodes.slice(0, newLen);
  for (let r = 0; r < runs.length; r += 3) {
    const ro = runs[r];
    const rn = runs[r + 1];
    if (ro !== rn) {
      for (let a = 0; a < runs[r + 2]; a++) {
        mappings[rn + a] = oldMappings[ro + a];
        nodes[rn + a] = oldNodes[ro + a];
      }
    }
  }
  for (j = 0; j < dstPos.length; j++) {
    const p = dstPos[j] >> 6;
    const q = srcPos[dstPos[j] & 63];
    mappings[p] = oldMappings[q];
    nodes[p] = oldNodes[q];
  }
  data._mappings = mappings;
  data._nodes = nodes;
  data._len = newLen;
  data._items = newItems;
  for (i = 0; i < srcPos.length; i++) {
    if (consumed === void 0 || !consumed[i]) oldNodes[srcPos[i]].dispose();
  }
  return true;
}
function stageRemoval(data, newItems, start, end, newEnd, temp, tempNodes, rows, indexes) {
  const key = data._key;
  const oldItems = data._items;
  const nodes = data._nodes;
  const removed = [];
  let i = start;
  for (let j = start; j <= newEnd; i++, j++) {
    const nk = key ? key(newItems[j]) : newItems[j];
    while (i <= end && (key ? key(oldItems[i]) : oldItems[i]) !== nk) removed.push(nodes[i++]);
    if (i > end) {
      tempNodes.fill(void 0);
      return null;
    }
    temp[j] = data._mappings[i];
    tempNodes[j - start] = nodes[i];
    if (rows) rows[j - start] = data._rows[i];
    if (indexes) indexes[j - start] = data._indexes[i];
  }
  for (; i <= end; i++) removed.push(nodes[i]);
  return removed;
}
function commitWindow(data, newItems, newLen, start, end, newEnd, tempNodes, rows, indexes) {
  const nodes = data._nodes;
  const liveRows = data._rows;
  const liveIndexes = data._indexes;
  const oldLen = data._len;
  const dif = newLen - oldLen;
  let i, j;
  if (dif > 0) {
    nodes.length = newLen;
    if (liveRows) liveRows.length = newLen;
    if (liveIndexes) liveIndexes.length = newLen;
    for (i = oldLen - 1, j = newLen - 1; i > end; i--, j--) {
      nodes[j] = nodes[i];
      if (liveRows) liveRows[j] = liveRows[i];
      if (liveIndexes) liveIndexes[j] = liveIndexes[i];
    }
  } else if (dif < 0) {
    for (i = end + 1, j = newEnd + 1; i < oldLen; i++, j++) {
      nodes[j] = nodes[i];
      if (liveRows) liveRows[j] = liveRows[i];
      if (liveIndexes) liveIndexes[j] = liveIndexes[i];
    }
    nodes.length = newLen;
    if (liveRows) liveRows.length = newLen;
    if (liveIndexes) liveIndexes.length = newLen;
  }
  for (j = start; j <= newEnd; j++) {
    nodes[j] = tempNodes[j - start];
    if (liveRows) writeRow(liveRows[j] = rows[j - start], newItems[j]);
    if (liveIndexes) setSignal(liveIndexes[j] = indexes[j - start], j);
  }
  for (j = newEnd + 1; j < newLen; j++) {
    if (liveRows) writeRow(liveRows[j], newItems[j]);
    if (liveIndexes && dif !== 0) setSignal(liveIndexes[j], j);
  }
}
var writeRow = (row, v) => row._value === v && row._pendingValue === NOT_PENDING || setSignal(row, v);
function updateKeyedMap() {
  this._owner._parentComputed = getOwner();
  let newItems = this._list() || [];
  newItems[$TRACK];
  const newLen = newItems.length;
  laneRows(this);
  runWithOwner(this._owner, updateKeyedRows.bind(this, newItems, newLen));
  return this._mappings;
}
function bindings(o, s) {
  for (let c = o._firstChild; c !== null; c = c._nextSibling)
    s = bindings(
      c,
      c._type !== EFFECT_RENDER ? s : c._statusFlags & STATUS_UNINITIALIZED ? s | (c._config & CONFIG_HELD && 1) : s | 2
    );
  return s;
}
function laneRows(d) {
  if (!laneStageHook || passLane === null || !(d._owner._parentComputed._config & CONFIG_HELD))
    return;
  let k = 0, all;
  for (let i = 0; i < d._len; i++) {
    if (bindings(d._nodes[i], 0) === 1) {
      disposeChildren(d._nodes[i], true);
      all ||= [d._items, d._rows, d._indexes, d._nodes, d._mappings = d._mappings.slice()];
      k || d._offset >= 0 && d._offset++;
    } else {
      if (all) for (const a of all) a && (a[k] = a[i]);
      k++;
    }
  }
  if (all) {
    for (const a of all) a && (a.length = k);
    d._len = k;
  }
}
function updateKeyedRows(list2, newLen) {
  const newItems = list2.slice(0);
  let i, j, slot2, rows, indexes, mapper = this._rows ? this._byIndex ? () => {
    rows[slot2] = signal(newItems[j], pureOptions);
    return this._map(accessor(rows[slot2]), j);
  } : () => {
    rows[slot2] = signal(newItems[j], pureOptions);
    indexes && (indexes[slot2] = signal(j, pureOptions));
    return this._map(
      accessor(rows[slot2]),
      indexes ? accessor(indexes[slot2]) : void 0
    );
  } : this._indexes ? () => {
    const item = newItems[j];
    indexes[slot2] = signal(j, pureOptions);
    return this._map(item, accessor(indexes[slot2]));
  } : () => {
    const item = newItems[j];
    return this._map(item);
  };
  if (newLen === 0) {
    if (this._len !== 0) {
      for (const n of this._nodes) n.dispose();
      this._nodes = [];
      this._items = [];
      this._mappings = [];
      this._len = 0;
      this._rows && (this._rows = []);
      this._indexes && (this._indexes = []);
    }
    if (this._fallback && !this._mappings.length) {
      this._nodes[0] && disposeChildren(this._nodes[0], true);
      this._mappings[0] = runWithOwner(
        this._nodes[0] = createOwner(),
        this._fallback
      );
    }
  } else if (this._len === 0) {
    const mappings = new Array(newLen);
    const nodes = new Array(newLen);
    rows = this._rows && new Array(newLen);
    indexes = this._indexes && new Array(newLen);
    try {
      for (j = 0; j < newLen; j++) {
        slot2 = j;
        mappings[j] = runWithOwner(nodes[j] = createOwner(), mapper);
      }
    } catch (err) {
      for (i = 0; i <= j; i++) nodes[i] && disposeChildren(nodes[i], true);
      throw err;
    }
    if (this._nodes[0]) this._nodes[0].dispose();
    this._mappings = mappings;
    this._nodes = nodes;
    rows && (this._rows = rows);
    indexes && (this._indexes = indexes);
    this._items = newItems;
    this._len = newLen;
  } else {
    let start, end, newEnd, item, key, newIndices, newIndicesNext, removed, created, removedItems, createdItems;
    for (start = 0, end = Math.min(this._len, newLen); start < end && (this._items[start] === newItems[start] || this._rows && compare(this._key, this._items[start], newItems[start])); start++) {
      if (this._rows) writeRow(this._rows[start], newItems[start]);
    }
    for (end = this._len - 1, newEnd = newLen - 1; end >= start && newEnd >= start && (this._items[end] === newItems[newEnd] || this._rows && compare(this._key, this._items[end], newItems[newEnd])); end--, newEnd--) ;
    if (start === newLen && this._len === newLen) {
      this._items = newItems;
      return;
    }
    if (newLen <= this._len && end - start > 64 && this._rows === void 0 && this._indexes === void 0) {
      const m = start + (newEnd - start >> 1);
      const probe = newItems[m];
      const hi = Math.min(end, m + 32);
      let k = Math.max(start, m - 32);
      while (k <= hi && this._items[k] !== probe) k++;
      if (k <= hi && trySmallMove(this, newItems, newLen, start)) return;
    }
    const dif = newLen - this._len;
    const wLen = newEnd - start + 1;
    const temp = new Array(newLen);
    const tempNodes = new Array(wLen);
    rows = this._rows ? new Array(wLen) : void 0;
    indexes = this._indexes ? new Array(wLen) : void 0;
    const pure = dif < 0 ? stageRemoval(this, newItems, start, end, newEnd, temp, tempNodes, rows, indexes) : null;
    if (pure !== null) {
      if (pure.length !== 0) removed = pure;
    } else {
      newIndices = /* @__PURE__ */ new Map();
      newIndicesNext = new Array(wLen);
      for (j = newEnd; j >= start; j--) {
        item = newItems[j];
        key = this._key ? this._key(item) : item;
        i = newIndices.get(key);
        newIndicesNext[j - start] = i === void 0 ? -1 : i;
        newIndices.set(key, j);
      }
      for (i = start; i <= end; i++) {
        item = this._items[i];
        key = this._key ? this._key(item) : item;
        j = newIndices.get(key);
        if (j !== void 0 && j !== -1) {
          temp[j] = this._mappings[i];
          tempNodes[j - start] = this._nodes[i];
          rows && (rows[j - start] = this._rows[i]);
          indexes && (indexes[j - start] = this._indexes[i]);
          j = newIndicesNext[j - start];
          newIndices.set(key, j);
        } else {
          (removed ??= []).push(this._nodes[i]);
          if (false) (removedItems ??= []).push(item);
        }
      }
      try {
        for (j = start; j <= newEnd; j++) {
          if (tempNodes[j - start] !== void 0) continue;
          (created ??= []).push(tempNodes[j - start] = createOwner());
          if (false) (createdItems ??= []).push(newItems[j]);
          slot2 = j - start;
          temp[j] = runWithOwner(tempNodes[j - start], mapper);
        }
      } catch (err) {
        if (created) for (i = 0; i < created.length; i++) disposeChildren(created[i], true);
        throw err;
      }
    }
    for (i = 0; i < start; i++) temp[i] = this._mappings[i];
    for (j = newEnd + 1; j < newLen; j++) temp[j] = this._mappings[j - dif];
    commitWindow(this, newItems, newLen, start, end, newEnd, tempNodes, rows, indexes);
    this._mappings = temp;
    this._len = newLen;
    this._items = newItems;
    if (removed) for (i = 0; i < removed.length; i++) removed[i].dispose();
    if (false)
      attrHooks.listChurn(
        this._owner._parentComputed,
        removedItems,
        createdItems,
        newLen,
        this._key !== void 0
      );
  }
}
function repeat(count, map, options) {
  const wrappedMap = false ? (i) => {
    setStrictRead(options.name);
    try {
      return map(i);
    } finally {
      setStrictRead(false);
    }
  } : map;
  const data = {
    _owner: createOwner(),
    _len: 0,
    _offset: 0,
    _count: count,
    _map: wrappedMap,
    _nodes: [],
    _mappings: [],
    _from: options?.from,
    _fallback: options?.fallback
  };
  const node = computed(updateRepeat.bind(data));
  node._config &= ~CONFIG_AUTO_DISPOSE;
  return accessor(node);
}
function updateRepeat() {
  this._owner._parentComputed = getOwner();
  const newLen = this._count();
  const from2 = this._from?.() || 0;
  laneRows(this);
  runWithOwner(this._owner, updateRepeatRows.bind(this, newLen, from2));
  return this._mappings;
}
function updateRepeatRows(newLen, from2) {
  if (!(newLen > 0)) {
    if (this._len !== 0) {
      for (const n of this._nodes) n.dispose();
      this._nodes = [];
      this._mappings = [];
      this._len = 0;
      this._offset = 0;
    }
    if (this._fallback && !this._mappings.length) {
      this._nodes[0] && disposeChildren(this._nodes[0], true);
      this._mappings[0] = runWithOwner(
        this._nodes[0] = createOwner(),
        this._fallback
      );
    }
    return;
  }
  const to = from2 + newLen;
  const prevTo = this._offset + this._len;
  const keepStart = Math.max(from2, this._offset);
  const keepEnd = Math.min(to, prevTo);
  const mappings = new Array(newLen);
  const nodes = new Array(newLen);
  for (let i = keepStart; i < keepEnd; i++) {
    nodes[i - from2] = this._nodes[i - this._offset];
    mappings[i - from2] = this._mappings[i - this._offset];
  }
  try {
    for (let i = from2; i < to; i++) {
      if (i >= keepStart && i < keepEnd) continue;
      mappings[i - from2] = runWithOwner(
        nodes[i - from2] = createOwner(),
        () => this._map(i)
      );
    }
  } catch (err) {
    for (let i = from2; i < to; i++)
      if ((i < keepStart || i >= keepEnd) && nodes[i - from2])
        disposeChildren(nodes[i - from2], true);
    throw err;
  }
  if (this._len === 0) this._nodes[0]?.dispose();
  else
    for (let i = this._offset; i < prevTo; i++)
      if (i < from2 || i >= to) this._nodes[i - this._offset].dispose();
  this._mappings = mappings;
  this._nodes = nodes;
  this._offset = from2;
  this._len = newLen;
}
function compare(key, a, b) {
  return key ? key(a) === key(b) : true;
}

// src/store/storePath.ts
var DELETE = Symbol(false ? "STORE_PATH_DELETE" : 0);
function isPrototypePollutionKey(part) {
  return part === "__proto__" || part === "constructor" || part === "prototype";
}
function updatePath(current, args, i = 0) {
  let part, prev = current;
  if (i < args.length - 1) {
    part = args[i];
    const partType = typeof part;
    const isArray = Array.isArray(current);
    if (partType === "string" && isPrototypePollutionKey(part)) return;
    if (Array.isArray(part)) {
      for (let j = 0; j < part.length; j++) {
        args[i] = part[j];
        updatePath(current, args, i);
      }
      args[i] = part;
      return;
    } else if (isArray && partType === "function") {
      for (let j = 0; j < current.length; j++) {
        if (part(current[j], j)) {
          args[i] = j;
          updatePath(current, args, i);
        }
      }
      args[i] = part;
      return;
    } else if (isArray && partType === "object") {
      const { from: from2 = 0, to = current.length - 1, by = 1 } = part;
      for (let j = from2; j <= to; j += by) {
        args[i] = j;
        updatePath(current, args, i);
      }
      args[i] = part;
      return;
    } else if (i < args.length - 2) {
      updatePath(current[part], args, i + 1);
      return;
    }
    prev = current[part];
  }
  let value2 = args[args.length - 1];
  if (typeof value2 === "function") {
    value2 = value2(prev);
    if (value2 === prev) return;
  }
  if (part === void 0 && value2 == void 0) return;
  if (value2 === DELETE) {
    delete current[part];
  } else if (part === void 0 || isWrappable(prev) && isWrappable(value2) && !Array.isArray(value2)) {
    const target = part !== void 0 ? current[part] : current;
    const keys = ownEnumerableKeys(value2);
    for (let i2 = 0; i2 < keys.length; i2++) {
      const key = keys[i2];
      if (typeof key === "string" && isPrototypePollutionKey(key)) continue;
      const desc = Object.getOwnPropertyDescriptor(value2, key);
      if (desc.get || desc.set) Object.defineProperty(target, key, desc);
      else target[key] = desc.value;
    }
  } else {
    current[part] = value2;
  }
}
var storePath = /* @__PURE__ */ Object.assign(
  function storePath2(...args) {
    return (state) => {
      updatePath(state, args);
    };
  },
  { DELETE }
);

// src/store/hooks.ts
var affectsHooks = null;
function installAffectsHooks(hooks2) {
  affectsHooks = hooks2;
}

// src/store/store.ts
var $S = Symbol();
var $DEEP = Symbol();
setSlotUnobserved(release);
var staged2 = null;
installStoreHooks(
  () => {
  },
  () => {
    const s = staged2;
    staged2 = null;
    if (s !== null) for (const n of s) release(n);
  }
);
function release(node, settled) {
  if (node._subs !== null) return;
  if (node._pendingValue !== NOT_PENDING || node._config & (CONFIG_OVERRIDE | CONFIG_HELD | CONFIG_GUESS))
    return void (staged2 ??= /* @__PURE__ */ new Set()).add(node);
  if (node._x !== null && !settled) return void (laneCarried ??= /* @__PURE__ */ new Set()).add(node);
  const t = node._host;
  const key = node._key;
  if (key === $TRACK) {
    if (t.k !== node || t.l && node._value !== t.v) return;
    t.k = null;
  } else if (key === $DEEP) {
    if (t.dv !== node) return;
    t.dv = null;
  } else if (t.n?.[key] === node) {
    if (!Object.is(node._value, seed(t, key))) return;
    delete t.n[key];
    t.q--;
  } else if (t.h?.[key] === node) {
    if (t.c !== null || node._value !== (valueOf(t, key) !== ABSENT)) return;
    delete t.h[key];
    t.q--;
  } else return;
  if (t.q === 0) {
    t.n = t.h = null;
    if (t._fam !== null && t.k === null) t._fam.live.delete(t);
  }
}
var laneCarried = null;
function releaseSettled(live2) {
  const s = laneCarried;
  if (s !== null) {
    laneCarried = null;
    for (const n of s) {
      const derive = n._host._fam?.node;
      live2(n) || derive && !(derive._flags & REACTIVE_DISPOSED) ? (laneCarried ??= /* @__PURE__ */ new Set()).add(n) : release(n, true);
    }
  }
}
var ABSENT = Symbol(false ? "ABSENT" : 0);
var DELEGATE = {};
var targets = /* @__PURE__ */ new WeakMap();
var hasOwn = Object.prototype.hasOwnProperty;
var lookupGetter = Object.prototype.__lookupGetter__;
var propertyIsEnumerable = Object.prototype.propertyIsEnumerable;
var writing = 0;
var guess = null;
var guessed2 = null;
var under = null;
var echo = null;
function installGuesses(w, g, u, e) {
  echo = e;
  guess = w;
  guessed2 = g;
  under = u;
}
var userWrite = false;
var directCommit = false;
var isStoreProxy = (v) => v !== null && typeof v === "object" && v[$STORE] !== void 0;
function wrapStore(v, fam = null, u = null) {
  const map = fam?.map ?? targets;
  let t = map.get(v);
  if (t === void 0) {
    if (isStoreProxy(v)) {
      const vf = v[$STORE]._fam;
      if (fam === null || vf === fam || u === null) return v;
      return fam.map.get(chainSlot(u, v, false)).p;
    }
    const r = Array.isArray(v);
    t = {
      v,
      n: null,
      h: null,
      k: null,
      p: null,
      r,
      _fam: fam,
      dk: null,
      gone: false,
      pl: void 0,
      mk: null,
      dv: null,
      s: false,
      c: null,
      cv: null,
      hd: null,
      // Every field up front: one hidden class for every target.
      w: false,
      ws: 0,
      rt: null,
      x: false,
      q: 0,
      o: null,
      l: r && !!fam?.opt,
      da: null,
      ks: null,
      over: false,
      lg: null,
      u,
      d: false,
      sv: null
    };
    const shell = r ? [] : {};
    shell[$S] = t;
    t.rt = u === null ? t : u.rt;
    t.p = new Proxy(shell, BASE);
    map.set(v, t);
  }
  return t.p;
}
var wrap = wrapStore;
var held = (t, v) => !isStoreProxy(v) ? v : t._fam === null ? v[$STORE]._fam === null ? v[$STORE].v : v : v[$STORE]._fam === t._fam ? v[$STORE].v : chainSlot(t, v);
function reach(t, p) {
  if (writing !== 0 && t._fam === null && t.ws === session) {
    const ct = p[$STORE];
    if (ct) ct.ws = session;
  }
  return p;
}
function child(t, v) {
  if (t.s) {
    const ct = t._fam === null || !isWrappable(v) ? void 0 : t._fam.map.get(
      isStoreProxy(v) && v[$STORE]._fam !== t._fam ? chainSlot(t, v, false) : v
    );
    return ct !== void 0 && ct.c !== null ? ct.p : v;
  }
  if (!isWrappable(v) || isRawValue(v)) return v;
  const p = wrap(v, t._fam, t);
  reach(t, p);
  if (false) {
    const ct = p[$STORE];
    if (ct !== t && !devRoot.has(ct)) devRoot.set(ct, devRoot.get(t) ?? t);
  }
  return p;
}
var scopes = [];
var session = 0;
var sessions = 0;
var scopeOf = (t) => t._fam ?? t.rt;
function inDraft(t) {
  if (writing !== 0) {
    const s = scopeOf(t);
    if (scopes[0] === s || scopes.includes(s) || t._fam === null && t.ws === session) return true;
    if (userWrite && t._fam?.ow && !scopes[scopes.length - 1].opt) return true;
  }
  return writeOverride && t._fam !== null;
}
var unwrapStore = (v) => isStoreProxy(v) ? v[$STORE].v : v;
var writerView = false;
var placed = /* @__PURE__ */ new WeakMap();
var draftRead = null;
function peek(node, t, mode = 0) {
  if (writerView && guessed2 !== null && t._fam?.opt) return guessed2(node);
  if (guessed2 !== null && t._fam?.opt && inDraft(t)) {
    if (userWrite) {
      const v = guessed2(node);
      if (mode && context === null) {
        const p = mode === 1 ? placed.get(t.v) : void 0;
        if (p !== void 0) {
          const o = isWrappable(p[1]) ? p[1][node._key] : void 0;
          if (isWrappable(v)) v !== o && placed.set(v, [p[0], o]);
          else if (!Object.is(v, o)) read(p[0]);
        }
        if (node._config & CONFIG_GUESS && (mode === 1 || v === ABSENT !== (under(node) === ABSENT)))
          read(node);
      }
      return v;
    }
    if (node._config & CONFIG_GUESS) return under(node);
  }
  if (inDraft(t)) {
    if (node._pendingValue === NOT_PENDING) return node._value;
    if (mode === 1 && userWrite && (node._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD)
      draftRead = txOf(node);
    return node._pendingValue;
  }
  if (standing !== null && stoodIn(node, context)) return node._value;
  return tracking || false ? untrack(() => read(node)) : read(node);
}
function seed(t, key) {
  return t.c !== null ? DELEGATE : hasOwn.call(t.v, key) ? t.v[key] : ABSENT;
}
var chainEq = (t, key) => (a, b) => {
  const through = (v) => v === DELEGATE ? untrack(() => innerValue(t, key)) : v;
  return Object.is(through(a), through(b));
};
var innerValue = (t, key) => inner(t, () => valueOf(t.c[$STORE], key));
function nodeOf(t, key, init = seed(t, key)) {
  const n = t.n ??= /* @__PURE__ */ Object.create(null);
  let node = n[key];
  if (node === void 0) {
    node = n[key] = slot(t, init, t.c !== null ? chainEq(t, key) : Object.is, key);
    t.q = (t.q || 0) + 1;
    if (!hasOwn.call(t.v, key)) t.x = true;
    if (t._fam !== null) t._fam.live.add(t);
  }
  return node;
}
function holdsKeys(t) {
  const k = t.k;
  const obs = getObserver();
  if (k === null || obs === null || inDraft(t)) return false;
  const l = k._subsTail;
  return l !== null && l._sub === obs && (!(obs._flags & REACTIVE_RECOMPUTING_DEPS) || l._gen === obs._depGen);
}
var obsParent = storeParents;
function rootOf(t) {
  for (let p; (p = obsParent.get(t)) !== void 0; ) t = p[0];
  return t;
}
function noteParent(c, t, key) {
  const ct = c?.[$STORE];
  if (ct !== void 0 && ct !== t && !obsParent.has(ct) && rootOf(t) !== ct)
    obsParent.set(ct, [t, key]);
}
function slot(t, v, eq2, key) {
  for (let p = t; p !== null && !p.d; p = p.u) p.d = true;
  const s = slotSignal(v, eq2, t, key, false);
  if (t._fam !== null) s._config |= CONFIG_NO_SNAPSHOT;
  if (false) {
    const r = rootOf(t);
    if (typeof key !== "symbol")
      s._name = (obsNames.get(r) ?? "store") + "." + String(key);
    s._loc = obsLocs.get(r);
    s._owner = storeOwners.get(r) ?? null;
  }
  if (affectsHooks !== null) affectsHooks._born(t, s, key);
  return s;
}
GlobalQueue._storeEngine = {
  node: (t, key) => t.l && L.ix(key) !== -2 ? keyNode(t) : nodeOf(t, key),
  target: (v, fam) => isStoreProxy(v) ? v[$STORE] : isWrappable(v) ? (fam?.map ?? targets).get(v) : void 0,
  keys: keysOf,
  value: valueOf,
  sub: (t) => subChains.get(t)?.values() ?? [],
  view: (on) => void (writerView = on)
};
function valueOf(t, key, mode = 0) {
  if (t.l) {
    const i = L.ix(key);
    if (i !== -2) return L.value(t, i, mode);
  }
  const node = t.n?.[key];
  const v = node !== void 0 ? peek(node, t, mode) : seed(t, key);
  return v === DELEGATE ? innerValue(t, key) : v;
}
function keysOf(t) {
  const n = t.n;
  if (t.r) {
    if (!t.w && !t.x && t.c === null && t.k === null) return ownOf(t.v);
    const len = valueOf(t, "length");
    const keys2 = [];
    for (let i = 0; i < len; i++) if (valueOf(t, i) !== ABSENT) keys2.push("" + i);
    keys2.push("length");
    const meta = (k) => k !== "length" && !isIndex(k);
    for (const k of t.mk ??= Reflect.ownKeys(t.v).filter(meta))
      if (valueOf(t, k) !== ABSENT) keys2.push(k);
    if (n !== null) {
      for (const k of Reflect.ownKeys(n))
        if (meta(k) && !hasOwn.call(t.v, k) && peek(n[k], t, 2) !== ABSENT)
          keys2.push(k);
    }
    return keys2;
  }
  if (t.c !== null) {
    const out2 = keysOf(t.c[$STORE]).filter((key) => valueOf(t, key) !== ABSENT);
    if (n !== null) {
      for (const key of Reflect.ownKeys(n))
        if (!out2.includes(key) && valueOf(t, key) !== ABSENT) out2.push(key);
    }
    return out2;
  }
  const keys = ownOf(t.v);
  if (n === null || !(t.gone || t.x)) return keys;
  const out = t.gone ? keys.filter((key) => n[key] === void 0 || peek(n[key], t, 2) !== ABSENT) : keys;
  const at = out.length;
  if (t.x) {
    for (const key of Reflect.ownKeys(n))
      if (!hasOwn.call(t.v, key) && peek(n[key], t, 2) !== ABSENT) out.push(key);
  }
  return ordered(out, at);
}
var CHAINED = [];
var L = null;
var installList = (l) => void (L = l);
function keyNode(t) {
  if (t.k === null) {
    t.k = t.l ? slot(t, t.c !== null ? CHAINED : t.v, L.eq(t), $TRACK) : slot(t, 0, isEqual, $TRACK);
    if (t._fam !== null) t._fam.live.add(t);
  }
  return t.k;
}
function track(t) {
  if (!inDraft(t) && getObserver() !== null) {
    read(keyNode(t));
    if (t.ks)
      for (const [q, o] of t.ks)
        o._config & (CONFIG_GUESS | CONFIG_OVERRIDE) || q === question ? read(o) : t.ks.delete(q);
  }
}
function put(t, node, v) {
  for (let p = t; p !== null && p.sv !== null; p = p.u) p.sv = null;
  if (directCommit) {
    node._value = typeof v === "function" ? v(node._value) : v;
    return;
  }
  if (guess !== null && userWrite && t._fam?.opt) {
    guess(node, v);
    (t._fam.g ??= /* @__PURE__ */ new Set()).add(node);
  } else {
    if (userWrite && t._fam?.node && (node._config & (CONFIG_HELD | CONFIG_MANUAL_WRITE)) === CONFIG_HELD && txOf(node) !== flushTransaction)
      heldHit = t._fam.node;
    setSignal(node, v);
    if (t.dv !== null && node !== t.dv) setSignal(t.dv, (x) => x + 1);
    if (t._fam !== null)
      userWrite ? node._config |= CONFIG_MANUAL_WRITE : (node._config &= ~CONFIG_MANUAL_WRITE, holdWithDerive(t, node));
    if (holdIn !== null && node._pendingValue !== NOT_PENDING && !(node._config & (CONFIG_HELD | CONFIG_OVERRIDE)))
      holdNode(node, holdIn);
    if (!userWrite && !t._fam?.opt && flushTransaction === null && node._config & CONFIG_HELD)
      joinFuture(txOf(node));
  }
}
var holdIn = null;
var bumpFor = null;
var bumped = false;
function write(t, key, v, cur = write) {
  if (userWrite && t.c !== null && t._fam !== null && !t._fam.opt)
    t.r ? privatize(t) : overlays(t._fam).has(t) || overlays(t._fam).set(t, null);
  if (t.l) {
    const i = L.ix(key);
    if (i !== -2) return L.write(t, i, v);
  }
  const n0 = t.n?.[key];
  if ((!t.w || n0 === void 0) && Object.is(seed(t, key), v)) return;
  if (v === ABSENT) t.gone = true;
  const node = n0 ?? nodeOf(t, key);
  let prev = cur !== write ? cur : peek(node, t);
  if (prev === DELEGATE) prev = innerValue(t, key);
  if (echo !== null && userWrite && t._fam?.opt && isWrappable(v)) {
    const u = node._config & CONFIG_GUESS ? under(node) : node._value;
    if (u !== v && echo(u, v)) v = u;
  }
  if (Object.is(prev, v) && (userWrite || !(node._config & CONFIG_GUESS))) {
    if (userWrite && guessed2 !== null && node._config & CONFIG_GUESS && context === null)
      read(node);
    return;
  }
  if (false)
    DEV.hooks.onStoreNodeUpdate(
      t.p,
      key,
      v === ABSENT ? void 0 : v,
      prev === ABSENT ? void 0 : prev
    );
  if (false)
    noteWrite(t, key, prev, v);
  put(t, node, typeof v === "function" ? () => v : v);
  t.w = true;
  const h = t.h?.[key];
  if (h !== void 0) put(t, h, v !== ABSENT);
  if (t.k !== null && !t.l && (t.r ? key !== "length" : prev === ABSENT || v === ABSENT)) {
    if (bumpFor === t) return void (bumped = true);
    let k = t.k;
    if (userWrite && guess !== null && !t.r && t._fam?.opt && k._config & CONFIG_GUESS && k._x._q !== question) {
      const ks = t.ks ??= /* @__PURE__ */ new Map();
      let o = ks.get(question);
      if (o === void 0) {
        ks.set(question, o = slot(t, 0, isEqual, $TRACK));
        forEachDependent(k, (sub) => link(o, sub));
      }
      k = o;
    }
    put(t, k, (x) => x + 1);
  }
}
function linkedTo(c, n) {
  for (let s = n._subs; s !== null; s = s._nextSub) if (s._sub === c) return true;
  return false;
}
function feeds(n, c) {
  for (let l = n._deps; l; l = l._nextDep) {
    const d = l._dep;
    if (d === c || d._height > c._height && feeds(d, c)) return true;
  }
  return false;
}
var stands = () => false;
var serving = null;
var standing = null;
var stoodIn;
function installStands(fn, inFn) {
  stands = fn;
  stoodIn = inFn;
}
function pullFamily(t) {
  const fw = t._fam.node;
  if (fw === null || inDraft(t)) return;
  const c = context;
  if (c?._subs && feeds(fw, c)) return;
  if (fw._statusFlags & (STATUS_PENDING | STATUS_ERROR) || fw._config & CONFIG_STAGED_ERROR) {
    if (verdict === null && fw._statusFlags & STATUS_PENDING) {
      const st = stands(t);
      if (st) return void (st === 2 ? serving = context : st === 3 && (standing = context));
    }
    if (c !== null && c._type === EFFECT_RENDER && fw._statusFlags & STATUS_PENDING && fw._config & CONFIG_HELD && flushTransaction !== txOf(fw) && !linkedTo(c, fw))
      return;
    if (c?._deps !== void 0 && fw._config & CONFIG_STAGED_ERROR) link(fw, c);
    if (observeFlightHook && fw._config & CONFIG_VERDICT && !(fw._flags & EFFECT_RENDER << 21) && tracking) {
      for (let l = fw._deps; l; l = l._nextDep)
        if (l._dep._statusFlags & STATUS_PENDING) read(l._dep);
    }
    read(fw);
  } else {
    let r = context;
    if (r?._root) r = r._parentComputed;
    if (r) pullComputed(fw, r);
    untrack(() => read(fw));
    if (observeFlightHook && fw._config & CONFIG_VERDICT && !(fw._flags & EFFECT_RENDER << 21) && tracking) {
      const fam = t._fam;
      fam.w = 0;
      for (let l = fw._deps; l; l = l._nextDep)
        if (l._dep._statusFlags & STATUS_PENDING) fam.w = 1, read(l._dep);
    }
  }
}
function holdWithDerive(t, node) {
  const fw = t._fam.node;
  if (laneStageHook && passLane !== null && node._pendingValue !== NOT_PENDING && !(node._config & CONFIG_OVERRIDE)) {
    const lane = passLane;
    list(node, lane);
    node._config |= CONFIG_OVERRIDE;
    if (node !== t.k)
      for (let s = node._subs; s !== null; s = s._nextSub) {
        const c = s._sub;
        const tx = c._x?._transaction;
        if (tx?._lane ? tx === lane || tx._links !== null && tx._links === lane._links || c._flags & REACTIVE_ZOMBIE : c._type)
          c._flags |= REACTIVE_LANE_DIRTY;
      }
    return;
  }
  if (fw !== null && fw._config & CONFIG_HELD && node._pendingValue !== NOT_PENDING && !(node._config & (CONFIG_HELD | CONFIG_OVERRIDE))) {
    holdNode(node, txOf(fw));
    node._x._reask = fw._x._reask;
  }
}
function pairLate(t, node) {
  const ov = node._value;
  const nv = node._pendingValue;
  const fam = t._fam;
  const keyFn = t.r ? fam.key : null;
  if (t.s || keyFn === void 0 || !isWrappable(ov) || !isWrappable(nv) || Array.isArray(ov) !== Array.isArray(nv) || protoOf(ov) !== protoOf(nv) || keyFn !== null && keyFn(ov) !== keyFn(nv) || fam.map.has(ov) || fam.map.has(nv))
    return;
  for (const k of Reflect.ownKeys({ ...t.v, ...t.n })) {
    const m = t.n[k];
    const c = m ? m._value : t.v[k];
    if (c === nv || (m && m._pendingValue !== NOT_PENDING ? m._pendingValue : c) === ov) return;
  }
  if (!stageRow(fam, ov, nv, node)) return;
  node._pendingValue = NOT_PENDING;
  node._config &= ~CONFIG_HELD;
}
function stageRow(fam, ov, nv, node) {
  const ct = wrap(ov, fam)[$STORE];
  if (ct._fam !== fam) return false;
  const x = node._x;
  for (const k of Reflect.ownKeys({ ...ov, ...nv })) {
    const v = hasOwn.call(nv, k) ? nv[k] : ABSENT;
    if (!Object.is(hasOwn.call(ov, k) ? ov[k] : ABSENT, v)) {
      const m = nodeOf(ct, k);
      m._pendingValue = v;
      holdNode(m, x._transaction);
      m._x._reask = x._reask;
    }
  }
  ct.w = ct.gone = true;
  return true;
}
function storeRunDirect(fn) {
  const was = directCommit;
  directCommit = true;
  try {
    fn();
  } finally {
    directCommit = was;
  }
}
function writeSlot(t, key, v) {
  if (t.r) {
    const len = valueOf(t, "length");
    if (key === "length") {
      for (let i = v; i < len; i++) write(t, i, ABSENT);
    } else if (isIndex(key)) {
      if (+key >= len) write(t, "length", +key + 1);
    }
  }
  write(t, key, v);
}
function famGuessing(fam) {
  if (fam.g) {
    for (const n of fam.g) if (carries(n)) return true;
  }
  return false;
}
var Box = class {
  constructor(d) {
    this.d = d;
  }
};
var carries = (n) => n != null && (n._config & CONFIG_OVERRIDE) !== 0;
function hasGuess(t) {
  if (carries(t.k)) return true;
  if (t.n !== null) {
    for (const k of Reflect.ownKeys(t.n)) if (carries(t.n[k])) return true;
  }
  return false;
}
var polluting = (t, key) => key === "__proto__" || key === "prototype" || key === "constructor" && inDraft(t);
var protoOf = Object.getPrototypeOf;
var arraySlice = Array.prototype.slice;
function storeSlice(s, e) {
  if (s || e !== void 0) return arraySlice.call(this, s, e);
  const t = this[$STORE], n = this.length, c = new Array(n), tracked = tracking && context !== null, lean = t._fam === null && t.c === null && (!tracked || standing === null) && (getObserver() !== null || (verdict === null || affectsHooks === null) && true) && !inDraft(t);
  if (false) checkForeignRead();
  for (let i = 0, v, node; i < n; i++) {
    if (lean && (node = t.n?.[i]) !== void 0) {
      v = tracked ? read(node) : peek(node, t, 1);
      if (v === null || typeof v !== "object") {
        if (v !== ABSENT) {
          c[i] = v;
          continue;
        }
      } else if (node.pxv === v) {
        c[i] = node.px;
        continue;
      } else if (!(v instanceof Box)) {
        const p = child(t, v);
        if (signalHook !== null) noteParent(p, t, i);
        c[i] = node.px = p;
        node.pxv = v;
        continue;
      }
    }
    if ((v = this[i]) !== void 0 || i in this) c[i] = v;
  }
  return c;
}
function frameRead2(t, node, tracked) {
  let v;
  if (standing !== null && tracked && stoodIn(node, context))
    link(node, context), staleReader(context, txOf(node)), v = node._value;
  else v = tracked ? read(node) : peek(node, t, 1);
  if (serving !== null && serving === context && node._config & CONFIG_GUESS) v = guessed2(node);
  return v;
}
var ownOf = (o) => {
  const k = Object.getOwnPropertyNames(o), s = Object.getOwnPropertySymbols(o);
  return s.length ? k.concat(s) : k;
};
var NONE = /* @__PURE__ */ Object.create(null);
var isIndex = (k) => typeof k === "string" && "" + (+k >>> 0) === k;
var ordered = (keys, at) => isIndex(keys[at]) ? Reflect.ownKeys(Object.fromEntries(keys.map((k) => [k, 0]))) : keys;
var protoNode = (t) => t.o ??= slot(t, protoOf(t.v), Object.is, "[[Prototype]]");
var protoNow = (t) => t.o ? peek(t.o, t) : protoOf(t.v);
function ownKeysOf(t) {
  if (t.c !== null) return CHAIN.ownKeys({ [$S]: t });
  if (verdict !== null && affectsHooks !== null && getObserver() === null)
    affectsHooks._witness(t, void 0);
  if (t._fam !== null) pullFamily(t);
  track(t);
  return keysOf(t);
}
installStoreKeys(ownKeysOf);
var BASE = {
  get(_, key, receiver) {
    const t = _[$S];
    if (false) checkForeignRead();
    if (verdict !== null && affectsHooks !== null && getObserver() === null)
      affectsHooks._witness(t, typeof key === "symbol" ? void 0 : key);
    if (t.c !== null) return CHAIN.get(_, key, receiver);
    const sym = typeof key === "symbol";
    if (sym) {
      if (key === $STORE) return t;
      if (key === $PROXY) return receiver;
      if (key === $TARGET || key === $RECORD) return void 0;
      if (key === $REFRESH) return t._fam?.node ?? void 0;
    }
    if (t._fam !== null) pullFamily(t);
    if (sym && key === $TRACK) return track(t), void 0;
    const tracked = tracking && context !== null && !inDraft(t);
    let node = t.n?.[key];
    if (false)
      checkPostAwaitRead(node, devRoot.get(t) ?? t, void 0, key, false);
    if (false)
      warnStrictReadUntracked(strictRead3, {
        nodeName: key,
        data: { strictRead: strictRead3, property: key, source: "store" }
      });
    if (t.l && !sym) {
      const i = L.ix(key);
      if (i !== -2) return L.get(t, i, tracked);
    }
    if (node === void 0) {
      const own = hasOwn.call(t.v, key);
      if (!own && polluting(t, key)) return void 0;
      let pr = t.v;
      if (!own && !t.r && (t.o || protoOf(t.v) !== Object.prototype))
        pr = (tracked ? read(protoNode(t)) : protoNow(t)) ?? NONE;
      if (own ? !tracked && lookupGetter.call(t.v, key) !== void 0 : key in pr) {
        const v2 = Reflect.get(pr, key, receiver);
        return typeof v2 === "function" ? v2 === arraySlice ? storeSlice : v2 : child(t, v2);
      }
      if (!tracked) {
        if (!own) return void 0;
        const p2 = child(t, t.v[key]);
        if (signalHook !== null) noteParent(p2, t, key);
        return p2;
      }
      node = nodeOf(
        t,
        key,
        own && lookupGetter.call(t.v, key) !== void 0 ? new Box(Object.getOwnPropertyDescriptor(t.v, key)) : seed(t, key)
      );
    }
    if ((node._config & (CONFIG_HELD | CONFIG_GUESS)) === CONFIG_HELD && t._fam !== null)
      pairLate(t, node);
    const v = frameRead2(t, node, tracked);
    if (v === null || typeof v !== "object")
      return v !== ABSENT ? v : polluting(t, key) ? void 0 : Reflect.get(protoOf(t.v) ?? {}, key, receiver);
    if (node.pxv === v) return reach(t, node.px);
    if (v instanceof Box) return v.d.get ? v.d.get.call(receiver) : child(t, v.d.value);
    const p = child(t, v);
    if (false) subKeys.set(p[$STORE], key);
    if (signalHook !== null) noteParent(p, t, key);
    node.px = p;
    node.pxv = v;
    return p;
  },
  has(_, key) {
    const t = _[$S];
    if (t.c !== null) return CHAIN.has(_, key);
    if (verdict !== null && affectsHooks !== null && getObserver() === null)
      affectsHooks._witness(t, key);
    if (key === $STORE || key === $PROXY || key === $TRACK) return true;
    if (t._fam !== null) pullFamily(t);
    if (t.l) {
      const i = L.ix(key);
      if (i !== -2) return L.has(t, i, !inDraft(t) && getObserver() !== null);
    }
    if (!inDraft(t) && getObserver() !== null) {
      const h = t.h ??= /* @__PURE__ */ Object.create(null);
      if (h[key] === void 0) {
        const node = t.n?.[key];
        const staged3 = node !== void 0 && !(node._config & CONFIG_OVERRIDE) && node._pendingValue !== NOT_PENDING;
        const here = staged3 ? node._value !== ABSENT : node !== void 0 ? peek(node, t, 2) !== ABSENT : hasOwn.call(t.v, key);
        const p = h[key] = slot(t, here, isEqual, key);
        if (staged3 && node._pendingValue !== ABSENT !== here) {
          p._pendingValue = !here;
          const tx = node._x?._transaction;
          if (tx) list(p, tx), p._config |= node._config & CONFIG_HELD;
          else queuePendingNode(p);
        }
        t.q = (t.q || 0) + 1;
        if (t._fam !== null) t._fam.live.add(t);
      }
      return read(h[key]);
    }
    if (t.n?.[key] === void 0) return key in t.v;
    const v = valueOf(t, key, 2);
    return v !== ABSENT || !hasOwn.call(t.v, key) && key in t.v;
  },
  ownKeys: (_) => ownKeysOf(_[$S]),
  getOwnPropertyDescriptor(_, key) {
    const t = _[$S];
    if (t.c !== null) return CHAIN.getOwnPropertyDescriptor(_, key);
    if (verdict !== null && affectsHooks !== null && getObserver() === null)
      affectsHooks._witness(t, key);
    if (t.r && key === "length")
      return {
        value: valueOf(t, key),
        writable: true,
        enumerable: false,
        configurable: !Array.isArray(_)
      };
    const v = holdsKeys(t) || BASE.has(_, key) ? valueOf(t, key) : ABSENT;
    if (v === ABSENT) return void 0;
    if (v instanceof Box)
      return v.d.get || v.d.set ? { ...v.d, configurable: true } : { ...v.d, value: child(t, v.d.value), configurable: true };
    const d = Object.getOwnPropertyDescriptor(t.v, key);
    if (d && (d.get || d.set)) return d.configurable = true, d;
    return {
      value: child(t, v),
      writable: true,
      enumerable: d ? d.enumerable : true,
      configurable: true
    };
  },
  defineProperty(_, key, d) {
    const t = _[$S];
    if (!inDraft(t)) return false, true;
    if (key === "__proto__") return true;
    if (!d.get && !d.set && d.enumerable !== false && d.writable !== false)
      writeSlot(t, key, held(t, d.value));
    else write(t, key, new Box(d.get || d.set ? d : { ...d, value: unwrapStore(d.value) }));
    return true;
  },
  set(_, key, value2) {
    const t = _[$S];
    if (!inDraft(t)) return false, true;
    if (key === "__proto__") return true;
    if (t.c !== null && t.c[$STORE]._fam?.node?._statusFlags & STATUS_UNINITIALIZED)
      return false, true;
    if (t.s) return rawStore(value2), writeSlot(t, key, value2), true;
    const v = t.c !== null && isStoreProxy(value2) && unwrapStore(value2) === valueOf(t.c[$STORE], key) ? value2[$STORE].v : held(t, value2);
    if (t._fam?.opt && !userWrite && guessed2 !== null && isWrappable(v)) {
      const pv = valueOf(t, key);
      let pt = isWrappable(pv) ? t._fam.map.get(pv) : void 0;
      const kf = t._fam.key;
      const k = kf ? kf(v) : void 0;
      if (pt === void 0 || pt.r !== Array.isArray(v) || !famGuessing(t._fam) || t.l && k !== void 0 && keyAt(kf, pt) !== k) {
        pt = void 0;
        if (k !== void 0) {
          for (const c of t._fam.live)
            if (c !== t && c.r === Array.isArray(v) && hasGuess(c) && kf(c.p) === k) {
              pt = c;
              break;
            }
        }
      }
      if (pt !== void 0) {
        reconcileStore(pt.p, v, t._fam.key ?? null, 0);
        if (pv !== pt.v) writeSlot(t, key, pt.v);
        return true;
      }
      if (k !== void 0 && t.l && carries(t.k))
        for (const g of L.screen(t)) {
          const c = isWrappable(g) ? t._fam.map.get(g)?.c : null;
          if (c && kf(c) === k)
            return reconcileStore(c, v, kf, 0), writeSlot(t, key, chainSlot(t, c)), true;
        }
    }
    writeSlot(t, key, v);
    return true;
  },
  deleteProperty(_, key) {
    const t = _[$S];
    if (inDraft(t)) write(t, key, ABSENT);
    else if (false) warnOutside(t, key, "deleteProperty");
    return true;
  },
  getPrototypeOf: (_) => protoNow(_[$S]),
  setPrototypeOf: () => false
};
var inner = (t, fn) => {
  if (!inDraft(t)) return fn();
  const was = writerView;
  writerView ||= userWrite;
  try {
    return untrack(fn);
  } finally {
    writerView = was;
  }
};
function chainTracked(t) {
  if (inDraft(t) || getObserver() === null) return false;
  read(t.cv ??= slot(t, 0, isEqual, $PROXY));
  return true;
}
function chainHas(t, key) {
  if (key === $STORE || key === $PROXY || key === $TRACK) return true;
  if (t._fam !== null) pullFamily(t);
  const tr = chainTracked(t);
  if (t.l) {
    const i = L.ix(key);
    if (i !== -2) return L.has(t, i, tr);
  }
  let node = t.n?.[key];
  if (node === void 0 && tr) node = nodeOf(t, key);
  const v = node === void 0 ? DELEGATE : tr ? read(node) : peek(node, t);
  return v === DELEGATE ? inner(t, () => key in t.c) : v !== ABSENT;
}
function chainGet(t, key, receiver) {
  if (key === $STORE) return t;
  if (key === $PROXY) return receiver;
  if (key === $REFRESH) return t._fam?.node ?? void 0;
  if (t._fam !== null) pullFamily(t);
  const tr = chainTracked(t);
  if (key === $TRACK) return track(t), inner(t, () => t.c[$TRACK]);
  if (t.l) {
    const i = L.ix(key);
    if (i !== -2) return L.get(t, i, tr);
  }
  let node = t.n?.[key];
  const it = t.c[$STORE];
  if (node === void 0 && !hasOwn.call(it.v, key) && it.n?.[key] === void 0 && key in it.v)
    return t.c[key];
  if (node === void 0 && tr) node = nodeOf(t, key);
  const v = node === void 0 ? DELEGATE : tr ? read(node) : peek(node, t);
  if (tr && v !== DELEGATE && node._config & CONFIG_GUESS) inner(t, () => t.c[key]);
  if (v === DELEGATE) {
    const iv = inner(t, () => t.c[key]);
    return t._fam !== null && isStoreProxy(iv) && iv[$STORE]._fam !== t._fam ? subChain(t, key, iv) : iv;
  }
  return v === ABSENT ? void 0 : child(t, v);
}
var CHAIN = {
  get: (_, key, receiver) => chainGet(_[$S], key, receiver),
  has: (_, key) => chainHas(_[$S], key),
  ownKeys(_) {
    const t = _[$S];
    if (t._fam !== null) pullFamily(t);
    if (chainTracked(t)) track(t), Reflect.ownKeys(t.c);
    return keysOf(t);
  },
  getOwnPropertyDescriptor(_, key) {
    const t = _[$S];
    if (t.r && key === "length")
      return { value: valueOf(t, key), writable: true, enumerable: false, configurable: false };
    if (!chainHas(t, key)) return void 0;
    return { value: chainGet(t, key, t.p), writable: true, enumerable: true, configurable: true };
  }
};
var subChains = /* @__PURE__ */ new WeakMap();
var rowChains = /* @__PURE__ */ new WeakMap();
var chainRaws = /* @__PURE__ */ new WeakSet();
var chainedRaw = (v) => v === DELEGATE || chainRaws.has(v);
function subChain(t, key, iv) {
  let m = subChains.get(t);
  if (m === void 0) subChains.set(t, m = /* @__PURE__ */ new Map());
  const r = iv[$STORE].r;
  let rows;
  if (t.r && (rows = rowChains.get(t)) === void 0) rowChains.set(t, rows = /* @__PURE__ */ new WeakMap());
  let e = rows !== void 0 ? rows.get(iv) : m.get(key);
  if (!e && t.l && rows) e = L.pair(t, iv, rows);
  if (e === void 0 || e.r !== r) {
    const raw = r ? [] : {};
    chainRaws.add(raw);
    wrapStore(raw, t._fam, t);
    e = t._fam.map.get(raw);
    if (rows !== void 0) rows.set(iv, e);
    if (false) subKeys.set(e, key);
  }
  if (m.get(key) !== e) m.set(key, e);
  if (e.c !== null || !e.w) chainTo(e, iv);
  return e.p;
}
var chainStore = (proxy, next) => chainTo(proxy[$STORE], next);
function chainTo(t, next) {
  if (t.c === next) return;
  const was = t.c;
  t.c = next;
  giveWay(t, was === null);
}
function giveWay(t, keys) {
  if (t.n !== null) for (const key of Reflect.ownKeys(t.n)) put(t, t.n[key], () => DELEGATE);
  if (t.l ? t.k !== null : keys && t.k !== null)
    put(t, t.k, t.l ? () => CHAINED : (x) => x + 1);
  if (t.cv !== null) put(t, t.cv, (x) => x + 1);
}
var overlays = (fam) => fam.ov ??= /* @__PURE__ */ new Map();
function answered2(e) {
  const ov = e._fam.ov;
  if (ov === void 0 || userWrite) return;
  for (const [o, was] of ov) {
    let p = o;
    while (p !== null && p !== e) p = p.u;
    if (p === null) continue;
    ov.delete(o);
    if (o.c === null) was !== null && chainTo(o, was);
    else giveWay(o, true);
  }
}
function privatize(t) {
  const it = t.c[$STORE];
  overlays(t._fam).set(t, t.c);
  unchain(t, (key) => {
    const iv = valueOf(it, key);
    return isWrappable(iv) && !it.s && !isRawValue(iv) ? unwrapStore(subChain(t, key, child(it, iv))) : iv;
  });
}
function chainSlot(t, nv, write3 = true) {
  const m = t._fam.cm ??= /* @__PURE__ */ new WeakMap();
  let raw = m.get(nv);
  if (raw === void 0) {
    m.set(nv, raw = Array.isArray(nv) ? [] : {});
    chainRaws.add(raw);
    wrapStore(raw, t._fam, t);
    chainTo(t._fam.map.get(raw), nv);
  } else if (write3) {
    const e = t._fam.map.get(raw);
    chainTo(e, nv);
    answered2(e);
  }
  return raw;
}
function unchain(t, own = (key) => valueOf(t.c[$STORE], key)) {
  const it = t.c[$STORE];
  const fix = (node, key) => {
    if (node._value === DELEGATE) node._value = own(key);
    if (node._pendingValue === DELEGATE) node._pendingValue = own(key);
  };
  if (t.n !== null) for (const key of Reflect.ownKeys(t.n)) fix(t.n[key], key);
  const row = (key) => t.l && L.ix(key) !== -2;
  for (const key of keysOf(it)) if (t.n?.[key] === void 0 && !row(key)) nodeOf(t, key, own(key));
  for (const key of ownOf(t.v))
    if (t.n?.[key] === void 0 && !row(key)) nodeOf(t, key, ABSENT);
  if (t.l) L.unchain(t, keysOf(it), own);
  t.c = null;
  t.w = t.gone = true;
  if (t.cv !== null) put(t, t.cv, (x) => x + 1);
}
function replace(t, next) {
  if (next === t.v && t.n === null && t.k === null) return;
  for (const key of keysOf(t)) if (!hasOwn.call(next, key)) write(t, key, ABSENT);
  for (const key of ownOf(next)) write(t, key, t.s ? next[key] : held(t, next[key]));
}
var obsReconciling = 0;
function storeSetter(proxy, fn, guard = true) {
  if (writeHook !== null) writeHook(proxy);
  if (false) devGuardOwnedWrite();
  const prevUser = userWrite;
  userWrite = guard;
  const open = L === null ? 0 : L.mark();
  const t0 = proxy[$STORE];
  scopes.push(scopeOf(t0));
  writing++;
  const ps = session, pw = t0.ws;
  t0.ws = session = ++sessions;
  let result;
  try {
    result = fn(proxy);
    if (false) devGuardStoreSetterResult(result);
    if (result !== void 0 && result !== proxy && isWrappable(result)) {
      const t = proxy[$STORE];
      replace(t, unwrapStore(result));
    }
  } finally {
    if (L !== null) L.close(open);
    if (!--writing && draftRead !== null) joinFuture(draftRead), draftRead = null;
    scopes.pop();
    session = ps;
    t0.ws = pw;
    userWrite = prevUser;
    if (false) flushWrites();
  }
  if (landed3 !== null && writing === 0) landed3();
  const fw = heldHit;
  if (fw !== null && writing === 0) {
    heldHit = null;
    if (!(fw._flags & REACTIVE_DIRTY)) {
      fw._flags = fw._flags & ~REACTIVE_CHECK | REACTIVE_DIRTY;
      insertIntoHeap(fw, dirtyQueue);
      schedule();
    }
  }
}
var heldHit = null;
var landed3 = null;
function makeStore(value2, shallow, options) {
  const raw = unwrapStore(value2);
  if (shallow) {
    if (Array.isArray(raw)) for (const v of raw) rawStore(v);
    else for (const k in raw) rawStore(raw[k]);
  }
  const proxy = wrap(raw);
  if (signalHook !== null) signalHook(proxy[$STORE]);
  if (shallow) proxy[$STORE].s = true;
  if (false) observeStore(proxy, options);
  return [proxy, (fn) => storeSetter(proxy, fn)];
}
function rawStore(v) {
  if (!isWrappable(v) || isStoreProxy(v)) return;
  if (false)
    throw new Error(
      "shallow store: an ingested record is already tracked as a deep store \u2014 one value cannot present both wrapped and raw"
    );
  markRaw(v);
}
function listRoot(proxy) {
  const t = proxy[$STORE];
  if (!t.r && t.c === null) {
    t._fam.map.set(t.v = [], t);
    t.r = true;
    if (t.l = !!t._fam.opt) L.root(t);
  }
}
function reconcileStore(proxy, next, keyFn, root2 = 1) {
  if (true) return reconcileTarget(proxy[$STORE], next, keyFn, root2);
  obsReconciling++;
  try {
    reconcileTarget(proxy[$STORE], next, keyFn, root2);
  } finally {
    obsReconciling--;
  }
}
var sentFor = null;
var sentSet = null;
function resent(t, next, pv) {
  if (t.r) {
    if (next.length < 9) return next.includes(pv);
    if (sentFor !== next) sentFor = next, sentSet = new Set(next);
    return sentSet.has(pv);
  }
  for (const k in next) if (next[k] === pv) return true;
  return false;
}
var curOf = (t, key) => !t.w && t.c === null ? seed(t, key) : valueOf(t, key);
function keyOf(map, keyFn, p) {
  if (!isWrappable(p)) return void 0;
  const pt = map.get(p);
  return pt !== void 0 && (pt.w || pt.c !== null) ? keyAt(keyFn, pt) : keyFn(p);
}
function keyAt(keyFn, pt) {
  const k = keyFn.k;
  if (k !== void 0 && pt.c === null && pt.o === null) {
    const v = valueOf(pt, k);
    if (v === ABSENT ? !(k in pt.v) : v === null || typeof v !== "object")
      return v === ABSENT ? void 0 : v;
  }
  return keyFn(pt.p);
}
var kept = (t, next, map, pv, nv) => t._fam === null && map.get(pv)?.sv === nv && !map.has(nv) && !resent(t, next, pv);
function merge2(t, next, map, keyFn, pv, nv, paired) {
  if (pv === nv) {
    if (isWrappable(nv)) {
      const pt2 = map.get(pv);
      if (pt2?.w) pt2.ws = t.ws, reconcileTarget(pt2, nv, keyFn, 0), pt2.w = false;
    }
    return nv;
  }
  if (typeof nv !== "object" || nv === null) return nv;
  if (t._fam === null && map.get(pv) === void 0 && !isStoreProxy(nv)) return nv;
  if (kept(t, next, map, pv, nv)) return pv;
  if (t._fam !== null && isStoreProxy(nv) && nv[$STORE]._fam !== t._fam) return chainSlot(t, nv);
  if (isStoreProxy(nv) && isStoreProxy(nv = held(t, nv))) return nv;
  if (pv === nv || !isWrappable(pv) || !isWrappable(nv) || Array.isArray(pv) !== Array.isArray(nv))
    return nv;
  const pt = map.get(pv);
  if (pt === void 0 || pt.c !== null || map.has(nv) || resent(t, next, pv)) return nv;
  if (!pt.d && keyFn !== null && t._fam === null && !paired) return nv;
  if (keyFn !== null && !paired) {
    const pk = pt.w || pt.c !== null ? keyAt(keyFn, pt) : keyFn(pv);
    if (pk !== void 0 && pk !== keyFn(nv)) return nv;
  }
  pt.ws = t.ws;
  reconcileTarget(pt, nv, keyFn, 0);
  if (t._fam === null) pt.sv = nv;
  return pv;
}
function reconcileTarget(t, next, keyFn, root2) {
  const proxy = t.p;
  if (root2 === 1 && t._fam !== null) {
    if (isStoreProxy(next) && next[$STORE]._fam !== t._fam) return chainTo(t, next), answered2(t);
    if (t.c !== null) unchain(t);
  }
  next = unwrapStore(next);
  if (next === t.v && t.n === null && !(t.l && (t.k !== null || t.da !== null))) return;
  if (root2 && keyFn !== null) {
    const k = keyFn(proxy);
    if (k !== void 0 && k !== keyFn(next)) {
      if (root2 > 1)
        throw new Error(false ? "Cannot reconcile states with different identity" : "");
      return replace(t, next);
    }
  }
  if (t.s && t._fam === null) {
    if (t.r) {
      const len = valueOf(t, "length");
      for (let i = 0; i < next.length; i++) rawStore(next[i]), write(t, i, next[i]);
      for (let i = next.length; i < len; i++) write(t, i, ABSENT);
      write(t, "length", next.length);
    } else {
      for (const key of keysOf(t)) if (!hasOwn.call(next, key)) write(t, key, ABSENT);
      for (const key of ownOf(next)) rawStore(next[key]), write(t, key, next[key]);
    }
    return;
  }
  const map = t._fam?.map ?? targets;
  if (t.r) {
    const len = curOf(t, "length");
    const sf = sentFor, ss = sentSet;
    const bf = bumpFor, bd = bumped;
    if (t._fam === null) bumpFor = t, bumped = false;
    let byKey = null;
    let made2 = null;
    let oldKeys = null;
    let oldVals = null;
    for (let i = 0; i < next.length; i++) {
      const nv = next[i];
      let cur = i >= len ? ABSENT : oldVals !== null ? oldVals[i] : void 0;
      if (i < len && oldVals === null)
        cur = !t.w && t.c === null && (cur = t.v[i]) !== void 0 ? cur : curOf(t, i);
      let pv = i < len ? cur : void 0;
      if (pv === nv && (typeof nv !== "object" || nv === null || !map.get(nv)?.w)) continue;
      if (kept(t, next, map, pv, nv)) continue;
      const nk = keyFn !== null && isWrappable(nv) ? keyFn(nv) : void 0;
      if (nk !== void 0 && (oldKeys !== null && i < len ? oldKeys[i] : keyOf(map, keyFn, pv)) !== nk) {
        if (byKey === null) {
          byKey = /* @__PURE__ */ new Map();
          oldKeys = [];
          oldVals = [];
          for (let j = i; j < len; j++) {
            const p = oldVals[j] = j === i ? cur : curOf(t, j);
            const k = keyOf(map, keyFn, p);
            oldKeys[j] = k;
            if (k !== void 0 && !byKey.has(k)) byKey.set(k, p);
          }
          if (t.l) made2 = L.made(t, byKey, (g) => keyOf(map, keyFn, g));
          if (guessed2 !== null && t._fam?.opt && famGuessing(t._fam)) {
            for (const c of t._fam.live)
              if (c !== t && hasGuess(c)) {
                const k = keyOf(map, keyFn, c.v);
                if (k !== void 0 && !byKey.has(k)) byKey.set(k, c.v);
              }
          }
        }
        pv = byKey.get(nk);
      }
      const hi = holdIn;
      if (made2?.has(pv)) holdIn = L.hold(t);
      const m = merge2(t, next, map, keyFn, pv, nv, nk !== void 0);
      holdIn = hi;
      if (t._fam !== null) write(t, i, m);
      else if (!Object.is(cur, m)) write(t, i, m, cur);
    }
    sentFor = sf, sentSet = ss;
    for (let i = next.length; i < len; i++) write(t, i, ABSENT);
    if (bumpFor === t) {
      const hit = bumped;
      bumpFor = bf, bumped = bd;
      if (hit && t.k !== null) put(t, t.k, (x) => x + 1);
    }
    write(t, "length", next.length);
    return;
  }
  if (t.c !== null) {
    for (const key of keysOf(t)) if (!hasOwn.call(next, key)) write(t, key, ABSENT);
  } else {
    for (const key of t.mk ??= ownOf(t.v)) if (!hasOwn.call(next, key)) write(t, key, ABSENT);
    const n = t.n;
    if (n !== null && t.x) {
      for (const key of Reflect.ownKeys(n))
        if (!hasOwn.call(t.v, key) && !hasOwn.call(next, key)) write(t, key, ABSENT);
    }
  }
  const keys = ownOf(next);
  const hides = Object.keys(next).length !== keys.length;
  for (const key of keys) {
    const pv = curOf(t, key);
    const nv = next[key];
    if (hides && !propertyIsEnumerable.call(next, key)) {
      if (!(pv instanceof Box && !pv.d.enumerable && Object.is(pv.d.value, nv)))
        write(
          t,
          key,
          new Box({ value: nv, writable: true, enumerable: false, configurable: true })
        );
    } else if (typeof nv !== "object" || nv === null) {
      if (pv !== nv) write(t, key, nv, t._fam === null ? pv : write);
    } else if (pv !== nv || map.get(nv)?.w) {
      const m = merge2(t, next, map, keyFn, pv === ABSENT ? void 0 : pv, nv);
      if (t._fam !== null) write(t, key, m);
      else if (!Object.is(pv, m)) write(t, key, m, pv);
    }
  }
  const np = protoOf(next);
  if (t.c === null && np !== protoNow(t)) put(t, protoNode(t), () => np), t.w = true;
}
function setProp(copy, raw, k, v) {
  let d = v instanceof Box ? v.d : Object.getOwnPropertyDescriptor(raw, k);
  if (d !== void 0 && (d.get || d.set)) {
    if (v instanceof Box) return void Object.defineProperty(copy, k, d);
    d = void 0;
  }
  if (v instanceof Box) v = v.d.value;
  if (d === void 0 || d.enumerable && d.writable) copy[k] = v;
  else if (typeof k === "symbol" && !d.enumerable) return;
  else Object.defineProperty(copy, k, { ...d, value: v, configurable: true });
}
function storeSnapshot(value2, seen = /* @__PURE__ */ new Map(), fam = isStoreProxy(value2) ? value2[$STORE]._fam : null) {
  if (isStoreProxy(value2)) fam = value2[$STORE]._fam;
  const raw = unwrapStore(value2);
  if (raw === null || typeof raw !== "object") return raw;
  const t = (fam?.map ?? targets).get(raw);
  if (t === void 0) return raw;
  if (seen.has(raw)) return seen.get(raw);
  if (t.c !== null) {
    const it = t.c[$STORE];
    const copy2 = t.r ? [] : Object.create(Object.getPrototypeOf(raw));
    seen.set(raw, copy2);
    if (t.r) copy2.length = valueOf(t, "length");
    for (const k of keysOf(t)) {
      if (t.r && k === "length") continue;
      if (t.l && L.ix(k) !== -2) {
        copy2[k] = storeSnapshot(valueOf(t, k), seen, fam);
        continue;
      }
      const node = t.n?.[k];
      const own = node !== void 0 && peek(node, t) !== DELEGATE;
      const iv = own ? void 0 : valueOf(it, k);
      const sc = own ? void 0 : t.r && isObj(iv) ? rowChains.get(t)?.get((it._fam?.map ?? targets).get(iv)?.p) : subChains.get(t)?.get(k);
      copy2[k] = own ? storeSnapshot(valueOf(t, k), seen, fam) : sc !== void 0 && unwrapStore(sc.c) === iv ? storeSnapshot(sc.p, seen, fam) : storeSnapshot(iv, seen, it._fam);
    }
    return copy2;
  }
  seen.set(raw, raw);
  let copy = null;
  const keys = keysOf(t);
  if (t.pl ??= plainData(raw, t.r)) {
    const w = t.w;
    if (w) copy = copyOf(t, raw, keys, seen, 0);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (t.r && k === "length") continue;
      const v = w ? valueOf(t, k) : raw[k];
      if (v instanceof Box) {
        if (copy === null) copy = copyOf(t, raw, keys, seen, i);
        setProp(copy, raw, k, v);
        continue;
      }
      const c = v !== null && typeof v === "object" ? storeSnapshot(v, seen, fam) : v;
      if (copy === null && c !== v) copy = copyOf(t, raw, keys, seen, i);
      if (copy !== null) copy[k] = c;
    }
    return copy ?? raw;
  }
  const start = () => {
    if (copy === null) {
      copy = t.r ? [] : Object.create(protoNow(t));
      seen.set(raw, copy);
      if (t.r) copy.length = valueOf(t, "length");
      for (const k of keys) if (k !== "length" || !t.r) setProp(copy, raw, k, valueOf(t, k));
    }
  };
  if (t.w) start();
  for (const k of keys) {
    if (t.r && k === "length") continue;
    const d = Object.getOwnPropertyDescriptor(copy ?? raw, k);
    if (d === void 0 || d.get || d.set) continue;
    const v = d.value;
    const s = storeSnapshot(v, seen, fam);
    if (s !== v) start(), Object.defineProperty(copy, k, { ...d, value: s });
  }
  return copy ?? raw;
}
function plainData(o, r) {
  for (const k of ownOf(o)) {
    if (r && k === "length") continue;
    const d = Object.getOwnPropertyDescriptor(o, k);
    if (d.get || d.set || !d.enumerable || !d.writable) return false;
  }
  return true;
}
function copyOf(t, raw, keys, seen, n) {
  const copy = t.r ? [] : Object.create(protoNow(t));
  seen.set(raw, copy);
  if (t.r) copy.length = valueOf(t, "length");
  for (let i = 0; i < n; i++) {
    const k = keys[i];
    if (!(t.r && k === "length")) copy[k] = raw[k];
  }
  return copy;
}
var isObj = (v) => v !== null && typeof v === "object";
function storeDeep(value2) {
  const seen = /* @__PURE__ */ new Set();
  const walk2 = (v) => {
    const t = isStoreProxy(v) ? v[$STORE] : void 0;
    if (t === void 0 || seen.has(t)) return;
    seen.add(t);
    if (t._fam === null && t.c === null && !inDraft(t) && getObserver() !== null) {
      read(t.dv ??= slot(t, 0, isEqual, $DEEP));
      for (const k of keysOf(t)) {
        const n = t.n?.[k];
        if (n !== void 0 && n._x === null && !isObj(n._value) && (n._pendingValue === NOT_PENDING || !isObj(n._pendingValue)))
          continue;
        const c = valueOf(t, k);
        if (c !== null && typeof c === "object" && !(c instanceof Box)) walk2(child(t, c));
      }
      return;
    }
    const shell = { [$S]: t };
    for (const k of ownKeysOf(t)) walk2(BASE.get(shell, k, t.p));
  };
  walk2(value2);
  return untrack(() => storeSnapshot(value2));
}

// src/store/projection.ts
var storeAsk = null;
function installAsk(fn) {
  storeAsk = fn;
}
var protoOf2 = Object.getPrototypeOf;
function wrapDraft(inner2, isActive, aroundWrite, shallow, afterWrite, asking) {
  const mutate = (op) => {
    if (!isActive()) return true;
    setWriteOverride(true);
    const prevQ = question;
    if (asking !== void 0) setQuestion(asking());
    try {
      aroundWrite ? aroundWrite(op) : op();
    } finally {
      setWriteOverride(false);
      setQuestion(prevQ);
    }
    if (afterWrite) afterWrite();
    return true;
  };
  const read2 = (op) => {
    setWriteOverride(true);
    try {
      return op();
    } finally {
      setWriteOverride(false);
    }
  };
  const traps = {
    get(_, prop) {
      const value2 = read2(() => inner2[prop]);
      return !shallow && prop !== $STORE && isWrappable(value2) ? wrapDraft(value2, isActive, aroundWrite, false, afterWrite, asking) : value2;
    },
    has: (_, prop) => read2(() => prop in inner2),
    set: (_, prop, value2) => mutate(() => {
      inner2[prop] = value2;
    }),
    deleteProperty: (_, prop) => mutate(() => {
      delete inner2[prop];
    }),
    ownKeys: () => read2(() => Reflect.ownKeys(inner2)),
    getPrototypeOf: () => protoOf2(inner2),
    getOwnPropertyDescriptor(target, prop) {
      const d = read2(() => Reflect.getOwnPropertyDescriptor(inner2, prop));
      if (d) {
        d.configurable = prop !== "length" || !Array.isArray(target);
        if (!d.configurable) d.writable = true;
      }
      return d;
    },
    defineProperty: (_, prop, desc) => mutate(() => {
      Reflect.defineProperty(inner2, prop, desc);
    })
  };
  return new Proxy(Array.isArray(inner2) ? [] : {}, traps);
}
function cloneState(v, shallow) {
  return shallow ? Array.isArray(v) ? v.slice() : { ...v } : JSON.parse(JSON.stringify(v));
}
function wakeFamily(fam) {
  const fw = fam.node;
  const error = new NotReadyError(fw);
  fam._woke = true;
  const skip = storeAsk?.(fam);
  forEachFamilyNode(fam, (n) => {
    if (n._subs === null || skip?.(n)) return;
    addPendingSource(n, fw);
    propagateStatus(n, STATUS_PENDING, error);
  });
}
function errorFamily(fam, error) {
  forEachFamilyNode(fam, (n) => {
    if (n._subs === null) return;
    forEachDependent(n, (sub) => {
      sub._statusFlags & STATUS_ERROR && sub._x._error === error || enqueueSub(sub);
    });
  });
  schedule();
}
function settleFamily(fam) {
  if (!fam._woke) return;
  fam._woke = false;
  const fw = fam.node;
  forEachFamilyNode(fam, (n) => {
    if (n._subs !== null) settlePendingSource(n, fw);
  });
  insertSubs(fw);
}
function familyStatus(status, error) {
  if (status & STATUS_PENDING) wakeFamily(this);
  else if (!status) settleFamily(this);
  else if (status & STATUS_ERROR) errorFamily(this, error);
}
var Live = class extends Set {
  get size() {
    const read2 = (n) => n?._subs != null;
    for (const t of this)
      if (read2(t.k) || [t.n, t.h].some((m) => m && Object.values(m).some(read2))) return 1;
    return 0;
  }
};
function forEachFamilyNode(fam, fn) {
  for (const t of fam.live) {
    const nodes = t.n;
    if (nodes !== null) for (const key of Reflect.ownKeys(nodes)) fn(nodes[key]);
    const has2 = t.h;
    if (has2 !== null) for (const key of Reflect.ownKeys(has2)) fn(has2[key]);
    if (t.k !== null) fn(t.k);
  }
}
function runProjectionComputed(wrappedStore, fn, key, wrapCommit, aroundDraftWrite) {
  const owner = getOwner();
  const target = wrappedStore[$STORE];
  const fam = target._fam;
  const run = fam.run = (fam.run || 0) + 1;
  if (observeFlightHook && (fam._woke || fam.w)) {
    fam.w = 0;
    owner._config &= ~CONFIG_VERDICT;
    if (passLane?._parent._verdict === passLane) setPassLane(null);
  }
  let result;
  const shadow = owner._loading ? cloneState(target.v, target.s) : null;
  const asking = () => question || (owner._x !== null && owner._x._inFlight !== null ? owner._x._q : 0);
  const draft = wrapDraft(
    wrappedStore,
    () => fam.run === run && !isDisposed(owner),
    aroundDraftWrite,
    target.s,
    // A write after the run returned (a continuation, a callback) arms the
    // drain itself when no landing will.
    () => {
      if (!(owner._statusFlags & STATUS_PENDING) && !owner._loading) schedule();
    },
    asking
  );
  const first = run === 1;
  const pass2 = () => storeSetter(
    draft,
    (s) => {
      result = fn(shadow ?? s);
      const commit = (v, wake = 1) => {
        if (shadow && (v === void 0 || v === shadow))
          v = cloneState(shadow, target.s);
        if (v !== s && v !== void 0) {
          const write3 = () => {
            const prevQ = question;
            setQuestion(asking());
            try {
              storeSetter(
                wrappedStore,
                (st) => (Array.isArray(v) && !isStoreProxy(v) && listRoot(st), reconcileStore(st, v, fam.key ?? null)),
                false
              );
            } finally {
              setQuestion(prevQ);
            }
          };
          wrapCommit ? wrapCommit(write3, v) : write3();
        }
        if ((!first || !(owner._statusFlags & STATUS_UNINITIALIZED)) && !(laneServedHook && owner._statusFlags & STATUS_PENDING && laneServedHook(owner, null, true)))
          settleFamily(fam);
        if (wake) insertSubs(owner);
      };
      const land2 = (value2, uninitialized, fail) => landBySetter(owner, value2, commit, uninitialized, fail);
      const sync = handleAsync(owner, result, land2, (error, pending) => {
        if (first && owner._statusFlags & STATUS_UNINITIALIZED) return;
        if (pending) wakeFamily(fam);
        else errorFamily(fam, error);
      });
      if (!owner._loading)
        commit(sync, owner._statusFlags & (STATUS_PENDING | STATUS_ERROR));
    },
    false
  );
  try {
    first ? storeRunDirect(pass2) : pass2();
  } catch (e) {
    if (!first) e instanceof NotReadyError ? wakeFamily(fam) : errorFamily(fam, e);
    throw e;
  }
  if (owner._statusFlags & STATUS_PENDING && owner._x._inFlight !== null && !owner._loading && !first)
    wakeFamily(fam);
  return owner;
}
function createProjectionInternal(fn, seed2, options, opt) {
  seed2 ||= {};
  let seedStore = null;
  if (isStoreProxy(seed2)) {
    seedStore = seed2;
    const raw = seed2[$STORE].v;
    seed2 = Array.isArray(raw) ? [] : Object.create(Object.getPrototypeOf(raw));
  }
  const keyOption = options?.key === void 0 ? "id" : options.key;
  const fam = {
    map: /* @__PURE__ */ new WeakMap(),
    node: null,
    live: new Live(),
    st: familyStatus,
    _shallow: !!options?.shallow,
    opt,
    // The row key, for a child paired after the adoption (store.ts
    // `adoptChild`, #3712) as the adoption pairs them.
    key: typeof keyOption === "function" ? keyOption : keyOption === null ? null : (row) => isWrappable(row) ? row[keyOption] : void 0
  };
  const store = wrapStore(seed2, fam);
  if (seedStore !== null) chainStore(store, seedStore);
  if (fam._shallow) {
    store[$STORE].s = true;
    markRawIngest(seed2);
  }
  let nodeOptions;
  if (options?.seedLoadingValue) nodeOptions = { loadingValue: void 0 };
  if (false)
    storeOwners.set(store[$STORE], getOwner());
  if (false) {
    nodeOptions = { ...nodeOptions, name: options.name, loc: options.loc };
    nameStore(store, options.name, options.loc);
  }
  if (fn) {
    const node = computed(() => {
      if (!fam.node) fam.node = getOwner();
      runProjectionComputed(store, fn, keyOption);
    }, nodeOptions);
    node._config &= ~CONFIG_AUTO_DISPOSE;
    fam.node = node;
    node._fam = fam;
  }
  return store;
}
function makeProjection(fn, seed2, options) {
  return createProjectionInternal(fn, seed2, options);
}
function makeDerivedStore(fn, seed2, options) {
  const store = createProjectionInternal(fn, seed2, options);
  store[$STORE]._fam.ow = true;
  return [store, (f) => storeSetter(store, f)];
}
GlobalQueue._slotFlight = (n) => {
  const derive = n._host?._fam?.node;
  return (derive?._statusFlags & STATUS_PENDING) !== 0 && !(derive._flags & REACTIVE_DISPOSED);
};

// src/store/list.ts
var isObj2 = (v) => v !== null && typeof v === "object";
var ix = (key) => typeof key === "number" ? key : key === "length" ? -1 : typeof key === "string" && "" + (+key >>> 0) === key ? +key : -2;
var protoOf3 = Object.getPrototypeOf;
function same(t, a, b) {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a === CHAINED) a = untrack(() => allRows(t, a));
  if (b === CHAINED) b = untrack(() => allRows(t, b));
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}
function rowAt(t, r, i) {
  if (r === CHAINED && t.c !== null) {
    if (i < 0) return inner(t, () => t.c.length);
    const iv = inner(t, () => i in t.c ? t.c[i] : ABSENT);
    return isStoreProxy(iv) && iv[$STORE]._fam !== t._fam ? unwrapStore(subChain(t, i, iv)) : iv;
  }
  if (i < 0) return r.length;
  const v = r[i];
  return v === void 0 && !(i in r) ? ABSENT : v;
}
function allRows(t, r) {
  if (r !== CHAINED) return r;
  const out = [];
  for (let i = 0, n = rowAt(t, r, -1); i < n; i++) out[i] = rowAt(t, r, i);
  return out;
}
function rowsOf(t) {
  if (t.da !== null && inDraft(t)) return t.da;
  if (t.k === null) return t.c !== null ? CHAINED : t.v;
  const r = peek(t.k, t);
  return Array.isArray(r) ? r : [];
}
function navigated(t, i, v) {
  const k = t.k;
  if (!userWrite || context !== null || k === null || !(k._config & CONFIG_GUESS)) return;
  const u = rowAt(t, under(k), i);
  if (Object.is(v, u)) return;
  if (i >= 0 && isWrappable(v)) placed.set(v, [k, u]);
  else read(k);
}
function cellOf(t, r, i) {
  return i >= 0 && t.n !== null && i < rowAt(t, r, -1) ? t.n[i] : void 0;
}
function value(t, i, mode) {
  const r = rowsOf(t);
  if (r !== t.da) {
    const c = cellOf(t, r, i);
    if (c !== void 0) {
      const v2 = peek(c, t, mode || 1);
      if (v2 !== DELEGATE) return v2;
    }
  }
  const v = rowAt(t, r, i);
  if (r !== t.da && inDraft(t)) navigated(t, i, v);
  return v;
}
function get(t, i, tracked) {
  const k = t.k;
  if (k !== null && (k._config & (CONFIG_HELD | CONFIG_GUESS)) === CONFIG_HELD) pairLate2(t, k);
  if (!tracked) {
    const v2 = value(t, i, 1);
    return v2 === ABSENT ? void 0 : shown(t, i, v2);
  }
  const r = frameRead2(t, keyNode(t), true);
  const c = cellOf(t, r, i);
  if (c !== void 0) {
    const g = frameRead2(t, c, true);
    if (g !== DELEGATE) return g;
  }
  const v = rowAt(t, r, i);
  return v === ABSENT ? void 0 : shown(t, i, v);
}
function shown(t, i, v) {
  if (!isObj2(v)) return v;
  const p = child(t, v);
  if (signalHook !== null) noteParent(p, t, i);
  return p;
}
function has(t, i, tracked) {
  return i < 0 || rowAt(t, tracked ? read(keyNode(t)) : rowsOf(t), i) !== ABSENT;
}
var listGuess = null;
var onListGuess = (fn) => void (listGuess = fn);
var drafts = [];
function write2(t, i, v) {
  const cur = rowsOf(t);
  const k = t.k;
  const lands = !userWrite && cur !== t.da && carries(k);
  if (i < 0) {
    if (rowAt(t, cur, -1) === v && !lands) return;
  } else {
    const p = rowAt(t, cur, i);
    if (echo !== null && userWrite && isWrappable(v)) {
      const u = rowAt(t, k === null ? cur : k._config & CONFIG_GUESS ? under(k) : k._value, i);
      if (u !== v && u !== p && isWrappable(u) && echo(u, v)) v = u;
    }
    if (userWrite && guess !== null && i < rowAt(t, cur, -1)) {
      const kf = t._fam.key;
      const pk = kf && isWrappable(p) ? keyOf(t._fam.map, kf, p) : void 0;
      if (pk !== void 0 && p !== v && isWrappable(v) && !isStoreProxy(v) && kf(v) === pk)
        return replace(wrapStore(p, t._fam, t)[$STORE], v);
      if (t.da === null && !isObj2(p) && !isObj2(v) && p !== ABSENT && v !== ABSENT) {
        let c = t.n?.[i];
        if (Object.is(c !== void 0 ? peek(c, t, 1) : p, v)) return;
        if (c === void 0) {
          c = nodeOf(t, i, DELEGATE);
          if (k !== null) forEachDependent(k, (sub) => link(c, sub));
        }
        return put(t, c, () => Object.is(v, p) ? DELEGATE : v);
      }
    }
    if (Object.is(p, v) && !lands) {
      if (userWrite && context === null && cur !== t.da && carries(k)) read(k);
      return;
    }
  }
  let d = t.da;
  if (d === null) {
    d = t.da = allRows(t, cur).slice();
    for (let j = 0; j < d.length; j++) if (!(j in d)) d[j] = ABSENT;
    drafts.push(t);
  }
  if (v === ABSENT) t.gone = true;
  if (i < 0) {
    const n = d.length;
    d.length = v;
    for (let j = n; j < v; j++) d[j] = ABSENT;
  } else {
    for (let j = d.length; j < i; j++) d[j] = ABSENT;
    d[i] = v;
  }
  t.w = true;
  if (writing === 0) close(0);
}
function close(from2) {
  while (drafts.length > from2) {
    const t = drafts.pop();
    const d = t.da;
    const a = keyNode(t);
    const prev = peek(a, t, 1);
    t.da = null;
    const carried = (a._config & CONFIG_GUESS) !== 0;
    if (same(t, prev, d) && (userWrite || !carried)) continue;
    const committed = userWrite && listGuess !== null ? allRows(t, carried ? under(a) : a._value) : null;
    put(t, a, () => d);
    if (committed !== null) listGuess(t, allRows(t, prev), d, committed, carried);
  }
}
function pairLate2(t, node) {
  const ov = node._value;
  const nv = node._pendingValue;
  const fam = t._fam;
  const keyFn = fam.key;
  if (t.s || !keyFn || !Array.isArray(nv) || ov === CHAINED || nv === CHAINED) return;
  let out = null;
  for (let i = 0, n = Math.min(ov.length, nv.length); i < n; i++) {
    const o = ov[i];
    const v = nv[i];
    if (o === v || !isWrappable(o) || !isWrappable(v) || Array.isArray(o) !== Array.isArray(v) || protoOf3(o) !== protoOf3(v) || keyFn(o) !== keyFn(v) || fam.map.has(o) || fam.map.has(v) || nv.includes(o) || ov.includes(v))
      continue;
    if (stageRow(fam, o, v, node)) (out ??= nv.slice())[i] = o;
  }
  if (out === null) return;
  if (same(t, ov, out)) {
    node._pendingValue = NOT_PENDING;
    node._config &= ~CONFIG_HELD;
  } else node._pendingValue = out;
}
function screen(t) {
  const k = t.k;
  if (guessed2 === null || k === null) return null;
  const r = carries(k) ? guessed2(k) : k._config & CONFIG_HELD && k._pendingValue !== NOT_PENDING ? k._value : null;
  return r === null ? null : allRows(t, r);
}
function unchain2(t, keys, own) {
  const rows = [];
  for (const key of keys) {
    const i = ix(key);
    if (i >= 0) rows[i] = own(key);
  }
  const k = keyNode(t);
  if (k._value === CHAINED) k._value = rows;
  if (k._pendingValue === CHAINED) k._pendingValue = rows;
}
var eq = (t) => (a, b) => same(t, a, b);
function root(t) {
  if (t.k !== null) t.k._equals = eq(t), put(t, t.k, () => t.v);
}
function made(t, byKey, keyOf2) {
  const shown2 = screen(t);
  let out = null;
  if (shown2 !== null)
    for (const g of shown2) {
      const k = keyOf2(g);
      if (k !== void 0 && !byKey.has(k)) byKey.set(k, g), (out ??= /* @__PURE__ */ new Set()).add(g);
    }
  return out;
}
function pair(t, row, rows) {
  const fam = t._fam;
  const kf = fam.key;
  const shown2 = kf ? screen(t) : null;
  if (shown2 === null) return;
  const k = untrack(() => kf(row));
  if (k === void 0) return;
  const raw = unwrapStore(row);
  for (const g of shown2) {
    if (!isObj2(g) || isStoreProxy(g) || chainRaws.has(g) || protoOf3(g) !== protoOf3(raw)) continue;
    if (keyOf(fam.map, kf, g) !== k) continue;
    const e = wrapStore(g, fam, t)[$STORE];
    if (e.c !== null || e._fam !== fam) continue;
    chainRaws.add(g);
    rows.set(row, e);
    const n = e.n;
    if (n !== null)
      for (const key of Reflect.ownKeys(n)) {
        const c = n[key];
        const sv = untrack(() => row[key]);
        if (c._pendingValue !== NOT_PENDING || c._config & (CONFIG_GUESS | CONFIG_HELD) || !Object.is(c._value, isStoreProxy(sv) ? unwrapStore(sv) : sv))
          continue;
        c._value = DELEGATE;
        c._equals = chainEq(e, key);
        for (let s = c._subs; s !== null; s = s._nextSub)
          if (!(s._sub._flags & REACTIVE_RECOMPUTING_DEPS))
            for (let p = row; isStoreProxy(p); p = p[$STORE].c)
              link(nodeOf(p[$STORE], key), s._sub);
      }
    chainStore(e.p, row);
    return e;
  }
}
var hold = (t) => resolveTx(txOf(t.k)._parent ?? txOf(t.k));
var listEngine = {
  ix,
  eq,
  unchain: unchain2,
  root,
  made,
  hold,
  value,
  get,
  has,
  write: write2,
  mark: () => drafts.length,
  close,
  screen,
  pair
};

// src/store/optimistic.ts
function echoes(a, b) {
  if (a === b) return true;
  if (!isWrappable(a) || !isWrappable(b)) return false;
  a = unwrapStore(a);
  b = unwrapStore(b);
  if (a === b) return true;
  if (chainedRaw(a) || chainedRaw(b)) return false;
  const ak = Object.keys(a);
  if (Array.isArray(a) !== Array.isArray(b) || ak.length !== Object.keys(b).length) return false;
  for (const k of ak)
    if (!Object.prototype.hasOwnProperty.call(b, k) || !echoes(a[k], b[k])) return false;
  return true;
}
var echo2 = (a, b) => {
  try {
    return echoes(a, b);
  } catch {
    return false;
  }
};
GlobalQueue._echoes = echo2;
installGuesses(optimisticWrite, guessedValueOf, underOf, echo2);
function settle(store, fn) {
  const r = readGuesses.length;
  const w = guessesWaiting();
  storeSetter(store, fn);
  if (actionDepth && readGuesses.length > r && guessesWaiting() === w) {
    const fam = store[$STORE]._fam;
    optimisticWrite(fam.tn ??= signal(0), (x) => x + 1);
  }
}
function live(fam) {
  const out = [];
  if (fam.g)
    for (const n of fam.g)
      n._config & CONFIG_OVERRIDE || pendingGuessOf(n) !== NOT_PENDING ? out.push(n) : fam.g.delete(n);
  return out;
}
function reasked(d) {
  if (d._flags & REACTIVE_REASK || d._x?._reask) return true;
  const ps = d._x?._pendingSources;
  if (!ps?.size) return false;
  for (const s of ps)
    if (s === d || !(s._flags & REACTIVE_REASK || s._x?._reask)) return false;
  return true;
}
var sameAction = (a, b) => resolveTx(a._parent) === resolveTx(b._parent);
installAsk((fam) => {
  const g = live(fam);
  if (g.length === 0) return;
  if (reasked(fam.node)) return (n) => n._subs._sub._x?._transaction?._lane;
  let a = ~clock;
  for (const n of g) {
    if (passLane === null) a = clock + 1;
    else if (sameAction(txOf(n), passLane)) return;
  }
  if ((fam._asked = a) > 0) asked.add(fam), joinFuture(null);
});
GlobalQueue._slotMerge = (n) => {
  const d = n._host?._fam?.node?._x?._transaction;
  const g = txOf(n);
  if (!d?._lane || sameAction(d, g)) return;
  const h = resolveTx(g._parent);
  merge(resolveTx(d._parent), h);
  d.over = resolveTx(h);
  d._held = true;
};
installList(listEngine);
onListGuess((t, view, rows, committed, carried) => {
  const d = t._fam.node;
  const kf = t._fam.key;
  if (!kf) return;
  if (d && d._statusFlags & STATUS_PENDING && !reasked(d)) t.over = true;
  const kOf = (r) => isWrappable(r) ? kf(r) : void 0;
  const kept2 = new Set(rows.map(kOf));
  const base = new Set(committed);
  const removed = /* @__PURE__ */ new Set();
  [...view, ...committed].forEach((r, i) => {
    const k = kOf(r);
    if (k !== void 0 && (!kept2.has(k) || i < view.length && base.has(r))) removed.add(k);
  });
  const qs = carried && t.lg ? t.lg.qs : /* @__PURE__ */ new Set();
  t.lg = { rows, removed, qs: qs.add(question) };
});
function edited(t, truth2) {
  const kf = t._fam.key;
  const kOf = (r) => isWrappable(r) ? kf(r) : void 0;
  const { rows, removed } = t.lg;
  const byKey = new Map(truth2.map((r) => [kOf(r), r]));
  const used = /* @__PURE__ */ new Set();
  const next = [];
  for (const g of rows) {
    const k = kOf(g);
    if (k !== void 0 && byKey.has(k))
      next.push(t._fam.map.has(g) ? g : byKey.get(k)), used.add(k);
    else if (k === void 0 || !removed.has(k)) next.push(g);
  }
  for (const r of truth2) {
    const k = kOf(r);
    if (!used.has(k) && !removed.has(k)) next.push(r);
  }
  return next;
}
GlobalQueue._laneRebase = (el, truth2, older) => {
  const t = el._host;
  if (t === void 0 || !t.l || el !== t.k || !t._fam.key) return void 0;
  if (older && !t.over && t.lg?.qs.has(question)) return true;
  if (t.lg && (t.over || older)) {
    const l = txOf(el);
    const d = t._fam.node?._x?._transaction;
    if (t.over && d) l.over = d;
    const e = edited(t, truth2);
    if (!el._equals(guessedValueOf(el), e)) setLaneValue(el, l, e), laneDirty(el, l);
    return true;
  }
  return older || fold(el, truth2);
};
function fold(el, truth2) {
  const l = txOf(el);
  if (!l._shown) return false;
  const guess2 = guessedValueOf(el);
  if (!el._equals(guess2, truth2) && !echo2(guess2, truth2)) l.folded = foldedRead;
  else GlobalQueue._confirmed?.(l);
  if (l.folded) insertSubs(el);
  joinFuture(resolveTx(l._parent ?? l));
  return true;
}
function foldedRead(c, el) {
  if (!(el._config & CONFIG_GUESS) || passLane !== null || c._type === EFFECT_RENDER || c._config & CONFIG_CHILDREN_FORBIDDEN || el._host?._fam?.node === c)
    return NOT_PENDING;
  const l = txOf(el);
  joinPassAt(c, resolveTx(l._parent ?? l));
  if (el._pendingValue !== NOT_PENDING) return el._pendingValue;
  return covered(el);
}
var asked = /* @__PURE__ */ new Set();
var prevPark = storeParkHook;
var prevCommit = storeCommitHook;
installStoreHooks(
  (t) => {
    prevPark?.(t);
    for (const fam of asked) {
      if (fam._asked !== clock + 1) {
        asked.delete(fam);
        continue;
      }
      for (const n of live(fam))
        for (let s = n._subs; s !== null; s = s._nextSub)
          if (s._gen === s._sub._depGen) {
            merge(txOf(n)._parent, t);
            break;
          }
    }
  },
  () => {
    prevCommit?.();
    releaseSettled(
      (n) => pendingGuessOf(n) !== NOT_PENDING || transactions.some((u) => u._nodes.includes(n)) || lanes.some((l) => l._nodes.includes(n))
    );
  }
);
function held2(c, seen = /* @__PURE__ */ new Set()) {
  for (let s = c._subs; s; s = s._nextSub) {
    const r = s._sub;
    if (r._statusFlags & STATUS_PENDING && (r._type === EFFECT_RENDER || !r._type && !seen.has(r) && (seen.add(r), held2(r, seen))))
      return true;
  }
}
var HELD_STRIDE = 4;
var standR = null;
var standG = 0;
var standsOf = (t) => {
  const f = t._fam;
  if (live(f).length === 0) return t.over = false;
  const a = f._asked;
  const own = (n) => n !== null && n !== void 0 && n._config & CONFIG_OVERRIDE;
  const has2 = () => own(t.k) || t.n !== null && Reflect.ownKeys(t.n).some((k) => own(t.n[k]));
  if (a === clock + 1 && (passLane === null ? !has2() : !live(f).some((n) => n._config & CONFIG_OVERRIDE && sameAction(txOf(n), passLane))) || a === ~clock)
    return false;
  const c = context;
  const d = f.node;
  const foreignReask = () => c?._depsTail !== void 0 && c._type !== EFFECT_RENDER && d._x?._reask && d._x._transaction && !live(f).some((n) => {
    const l = txOf(n);
    return resolveTx(l._parent ?? l) === txOf(d);
  });
  const keep = (st) => (link(d, c), staleReader(c, txOf(d)), (f.h ??= /* @__PURE__ */ new WeakMap()).set(c, c._depGen * HELD_STRIDE + st), st);
  if (c?._deps !== void 0 && linkedTo(c, d)) {
    const h = f.h?.get(c);
    if (h !== void 0) {
      const st = h - c._depGen * HELD_STRIDE;
      if (st === 2 || st === 3) return st;
      if (h % HELD_STRIDE === 3 && foreignReask()) return keep(3);
      f.h.delete(c);
    }
    return false;
  }
  if (t.over && c?._statusFlags & STATUS_PENDING) {
    if (c._type === EFFECT_RENDER) read(d);
    else if (held2(c)) {
      if (!d._x?._transaction) read(d);
      else return keep(2);
    }
  } else if (foreignReask()) return keep(3);
  return reasked(d) ? 3 : true;
};
installStands(
  (t) => {
    const st = standsOf(t);
    if (st === 3) {
      const c = context;
      standG = (standR = c?._root ? c._parentComputed : c)?._depGen ?? 0;
    }
    return st;
  },
  (node, c) => (c?._root ? c._parentComputed : c) === standR && standG === standR._depGen && (node._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD
);
function makeOptimisticStore(first, second, third) {
  const derived = typeof first === "function";
  const store = createProjectionInternal(
    derived ? first : null,
    derived ? second : first,
    derived ? third : second,
    true
  );
  return [
    store,
    (fn) => (false, settle(store, fn))
  ];
}

// src/store/utils.ts
function trueFn() {
  return true;
}
var SOURCE_PLAIN = 0;
var SOURCE_OMIT = 1;
var SOURCE_PROXY = 2;
var SOURCE_MEMO = 3;
var SOURCE_MERGE = 4;
var EMPTY = Object.freeze({});
function leafOf(s, kind) {
  return kind === SOURCE_MEMO ? (s = s()) || EMPTY : s;
}
var OmitView = class {
  constructor(source, kind, hidden) {
    this.source = source;
    this.kind = kind;
    this.hidden = hidden;
  }
  /** see `MergeView.table` */
  table = 0;
  /** see `tableOwnKeys` / `tableDescriptor` */
  keys = void 0;
  descs = void 0;
};
function isHidden2(view, key) {
  const h = view.hidden;
  return typeof h === "function" ? h(key) : h.includes(key);
}
function combineHidden(a, b) {
  if (typeof a !== "function" && typeof b !== "function") {
    const out = a.slice();
    for (let i = 0; i < b.length; i++) out.push(b[i]);
    return out;
  }
  return (key) => (typeof a === "function" ? a(key) : a.includes(key)) || (typeof b === "function" ? b(key) : b.includes(key));
}
function viewSource(view) {
  return leafOf(view.source, view.kind);
}
function recordOf(o) {
  return o[$RECORD];
}
function omitView(o) {
  if (!o || !($PROXY in o)) return void 0;
  const r = o[$RECORD];
  return r instanceof OmitView ? r : void 0;
}
function leafKeys(leaf, kind) {
  if (kind === SOURCE_PLAIN) return Object.keys(leaf);
  if (kind === SOURCE_PROXY || leaf[$PROXY] === leaf) {
    const t = leaf[$STORE];
    return t?.p === leaf ? storeKeys(t) : Reflect.ownKeys(leaf);
  }
  return Object.keys(leaf);
}
function sourceKeys(s, kind) {
  if (kind === SOURCE_OMIT) {
    if (s.kind === SOURCE_MERGE) return mergeKeysOf(s.source, false, s);
    const keys = leafKeys(viewSource(s), s.kind);
    const out = [];
    for (let i = 0; i < keys.length; i++) if (!isHidden2(s, keys[i])) out.push(keys[i]);
    return out;
  }
  return leafKeys(leafOf(s, kind), kind);
}
function sourceHas(s, kind, key) {
  if (kind === SOURCE_OMIT) {
    if (isHidden2(s, key)) return false;
    return s.kind === SOURCE_MERGE ? mergeHas(s.source, key) : key in viewSource(s);
  }
  return key in leafOf(s, kind);
}
function sourceGet(s, kind, key) {
  if (kind === SOURCE_OMIT) {
    if (isHidden2(s, key)) return void 0;
    return s.kind === SOURCE_MERGE ? mergeGet(s.source, key) : viewSource(s)[key];
  }
  return leafOf(s, kind)[key];
}
function entryHasStaticKeys(s, kind) {
  if (kind === SOURCE_PLAIN) return true;
  if (kind !== SOURCE_OMIT) return false;
  if (s.kind === SOURCE_PLAIN) return true;
  return s.kind === SOURCE_MERGE && mergeHasStaticKeys(s.source);
}
function mergeHasStaticKeys(view) {
  const f = view.sources, k = view.kinds;
  for (let i = 0; i < f.length; i++) if (!entryHasStaticKeys(f[i], k[i])) return false;
  return true;
}
function hasStaticKeys(o) {
  if (!($PROXY in o)) return true;
  const r = recordOf(o);
  if (r instanceof MergeView) return mergeHasStaticKeys(r);
  return r !== void 0 && entryHasStaticKeys(r, SOURCE_OMIT);
}
function isStatic(o, key) {
  if ($PROXY in o) {
    if (viewOf(o) === void 0) return false;
    const desc2 = Reflect.getOwnPropertyDescriptor(o, key);
    return desc2 === void 0 ? hasStaticKeys(o) : desc2.get === void 0;
  }
  const desc = Reflect.getOwnPropertyDescriptor(o, key);
  return desc === void 0 || desc.get === void 0 && desc.set === void 0;
}
function accessorDescriptor(get2, enumerable = true) {
  return { configurable: true, enumerable, get: get2, set: trueFn };
}
function sourceDescriptor(s, kind, key, present = false) {
  if (kind === SOURCE_OMIT) {
    if (isHidden2(s, key)) return void 0;
    return sourceDescriptor(s.source, s.kind, key, present);
  }
  if (kind === SOURCE_MERGE) return mergeDescriptor(s, key);
  if (kind === SOURCE_MEMO) {
    return present || key in leafOf(s, kind) ? accessorDescriptor(() => leafOf(s, kind)[key]) : void 0;
  }
  if (kind === SOURCE_PROXY) {
    if (recordOf(s) !== void 0) return Reflect.getOwnPropertyDescriptor(s, key);
    return present || key in s ? accessorDescriptor(() => s[key]) : void 0;
  }
  const desc = Reflect.getOwnPropertyDescriptor(s, key);
  if (desc === void 0) return void 0;
  if (desc.get !== void 0 || desc.set !== void 0)
    return accessorDescriptor(() => s[key], desc.enumerable);
  if (desc.configurable) return desc;
  return { configurable: true, enumerable: desc.enumerable, writable: true, value: desc.value };
}
var MergeView = class {
  constructor(sources, kinds) {
    this.sources = sources;
    this.kinds = kinds;
  }
  /** key → the plain leaf that owns it (later sources win), built by an
   * enumeration or once the reads have paid for it (see `resolvedTable`)
   * when every leaf has static keys; `null` when one doesn't. Until then
   * the slot counts the per-key trap reads so far. One slot rather than a
   * counter field of its own: a view is built per source per component
   * layer, and each field initializer is a measurable share of a
   * constructor that small in the lower JIT tiers. */
  table = 0;
  /** see `tableOwnKeys` / `tableDescriptor` */
  keys = void 0;
  descs = void 0;
};
function mergeView(o) {
  if (!o || !($PROXY in o)) return void 0;
  const r = o[$RECORD];
  return r instanceof MergeView ? r : void 0;
}
function viewOf(o) {
  return o && $PROXY in o ? o[$RECORD] : void 0;
}
function resolvedTable(o) {
  if (!o || !($PROXY in o)) return void 0;
  const r = recordOf(o);
  if (r instanceof OmitView) return omitTable(r);
  return r === void 0 ? void 0 : mergeTable(r);
}
function mergeTable(view) {
  let table = view.table;
  if (typeof table !== "object") {
    const f = view.sources, k = view.kinds;
    for (let i = 0; i < f.length; i++) {
      if (!entryHasStaticKeys(f[i], k[i])) {
        view.table = null;
        return void 0;
      }
    }
    table = /* @__PURE__ */ new Map();
    collectTable(table, view, void 0);
    view.table = table;
  }
  return table === null ? void 0 : table;
}
function collectTable(table, view, filters) {
  const f = view.sources, k = view.kinds;
  for (let i = 0; i < f.length; i++) {
    const leaf = f[i];
    if (k[i] === SOURCE_OMIT) {
      if (leaf.kind === SOURCE_MERGE) {
        if (filters === void 0) filters = [leaf];
        else filters.push(leaf);
        collectTable(table, leaf.source, filters);
        filters.pop();
        continue;
      }
      const src = leaf.source;
      const keys = Reflect.ownKeys(src);
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        if (!isHidden2(leaf, key) && !hiddenByAny(filters, key)) tableSet(table, key, src);
      }
    } else {
      const keys = Reflect.ownKeys(leaf);
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        if (!hiddenByAny(filters, key)) tableSet(table, key, leaf);
      }
    }
  }
}
function hiddenByAny(filters, key) {
  if (filters !== void 0) {
    for (let i = filters.length - 1; i >= 0; i--) if (isHidden2(filters[i], key)) return true;
  }
  return false;
}
function tableSet(table, key, leaf) {
  if (table.has(key)) table.delete(key);
  table.set(key, leaf);
}
function omitTable(view) {
  let table = view.table;
  if (typeof table !== "object") {
    const src = view.source;
    if (view.kind === SOURCE_MERGE) {
      if (!mergeHasStaticKeys(src)) {
        view.table = null;
        return void 0;
      }
      table = /* @__PURE__ */ new Map();
      collectTable(table, src, [view]);
    } else if (view.kind === SOURCE_PLAIN) {
      table = /* @__PURE__ */ new Map();
      const keys = Reflect.ownKeys(src);
      for (let j = 0; j < keys.length; j++) {
        const key = keys[j];
        if (!isHidden2(view, key)) table.set(key, src);
      }
    } else {
      view.table = null;
      return void 0;
    }
    view.table = table;
  }
  return table === null ? void 0 : table;
}
var propertyIsEnumerable2 = Object.prototype.propertyIsEnumerable;
function tableOwnKeys(view, table) {
  let keys = view.keys;
  if (keys === void 0) {
    keys = view.keys = [];
    for (const [key, leaf] of table)
      if (propertyIsEnumerable2.call(leaf, key)) keys.push(key);
  }
  return keys;
}
function tableDescriptor(view, table, key) {
  const leaf = table.get(key);
  if (leaf === void 0) return void 0;
  let descs = view.descs;
  if (descs === void 0) descs = view.descs = /* @__PURE__ */ new Map();
  let cached = descs.get(key);
  if (cached === void 0) {
    cached = sourceDescriptor(leaf, SOURCE_PLAIN, key);
    if (cached === void 0) return void 0;
    descs.set(key, cached);
    return cached;
  }
  if (cached.get !== void 0) return cached;
  return {
    configurable: true,
    enumerable: cached.enumerable,
    writable: cached.writable,
    value: leaf[key]
  };
}
var READS_FOR_TABLE = 16;
function mergeReadTable(view) {
  const table = view.table;
  if (typeof table === "object") return table === null ? void 0 : table;
  if (table + 1 < READS_FOR_TABLE) {
    view.table = table + 1;
    return void 0;
  }
  return mergeTable(view);
}
function omitReadTable(view) {
  const table = view.table;
  if (typeof table === "object") return table === null ? void 0 : table;
  if (table + 1 < READS_FOR_TABLE) {
    view.table = table + 1;
    return void 0;
  }
  return omitTable(view);
}
function tableOf(view) {
  const table = view.table;
  return typeof table === "object" && table !== null ? table : void 0;
}
var MISSING = Symbol();
function mergeLookup(view, property) {
  const table = tableOf(view);
  if (table !== void 0) {
    const leaf = table.get(property);
    return leaf === void 0 ? MISSING : leaf[property];
  }
  const f = view.sources, k = view.kinds;
  for (let i = f.length - 1; i >= 0; i--) {
    const kind = k[i];
    if (kind === SOURCE_PLAIN) {
      const s = f[i];
      if (property in s) return s[property];
      continue;
    }
    if (kind === SOURCE_OMIT) {
      const v = f[i];
      if (isHidden2(v, property)) continue;
      if (v.kind === SOURCE_MERGE) {
        const value2 = mergeLookup(v.source, property);
        if (value2 !== MISSING) return value2;
        continue;
      }
      const s = viewSource(v);
      if (property in s) return s[property];
    } else {
      const s = leafOf(f[i], kind);
      if (property in s) return s[property];
    }
  }
  return MISSING;
}
function mergeGet(view, property) {
  const value2 = mergeLookup(view, property);
  return value2 === MISSING ? void 0 : value2;
}
function mergeHas(view, property) {
  const table = tableOf(view);
  if (table !== void 0) return table.has(property);
  const f = view.sources, k = view.kinds;
  for (let i = f.length - 1; i >= 0; i--) if (sourceHas(f[i], k[i], property)) return true;
  return false;
}
function mergeDescriptor(view, property) {
  const table = tableOf(view);
  if (table !== void 0) return tableDescriptor(view, table, property);
  const f = view.sources, k = view.kinds;
  for (let i = f.length - 1; i >= 0; i--) {
    if (!sourceHas(f[i], k[i], property)) continue;
    return sourceDescriptor(f[i], k[i], property, true) ?? accessorDescriptor(() => mergeGet(view, property));
  }
  return void 0;
}
function mergeKeysOf(view, enumerable, filter) {
  const out = [];
  collectKeys(view, filter === void 0 ? void 0 : [filter], enumerable, out, null);
  return out;
}
function collectKeys(view, filters, enumerable, keys, owners) {
  const f = view.sources, k = view.kinds;
  for (let i = 0; i < f.length; i++) {
    let leaf = f[i], kind = k[i];
    let filter;
    if (kind === SOURCE_OMIT) {
      if (leaf.kind === SOURCE_MERGE) {
        if (filters === void 0) filters = [leaf];
        else filters.push(leaf);
        collectKeys(leaf.source, filters, enumerable, keys, owners);
        filters.pop();
        continue;
      }
      filter = leaf;
      kind = leaf.kind;
      leaf = leaf.source;
    }
    leaf = leafOf(leaf, kind);
    const ks = enumerable ? ownEnumerableKeys(leaf) : leafKeys(leaf, kind);
    for (let j = 0; j < ks.length; j++) {
      const key = ks[j];
      if (filter !== void 0 && isHidden2(filter, key)) continue;
      if (hiddenByAny(filters, key)) continue;
      addKey(keys, owners, key, leaf);
    }
  }
}
function addKey(keys, owners, key, owner) {
  const at = keys.indexOf(key);
  if (at !== -1) {
    keys.splice(at, 1);
    if (owners !== null) owners.splice(at, 1);
  }
  keys.push(key);
  if (owners !== null) owners.push(owner);
}
function sourceOwners(s, keys, owners) {
  if ($PROXY in s) {
    const view = viewOf(s);
    if (view === void 0) {
      const ks2 = leafKeys(s, SOURCE_PROXY);
      for (let i = 0; i < ks2.length; i++) addKey(keys, owners, ks2[i], s);
      return;
    }
    if (view instanceof OmitView) {
      if (view.kind === SOURCE_MERGE) return collectKeys(view.source, [view], false, keys, owners);
      const leaf = viewSource(view);
      const ks2 = leafKeys(leaf, view.kind);
      for (let i = 0; i < ks2.length; i++)
        if (!isHidden2(view, ks2[i])) addKey(keys, owners, ks2[i], leaf);
      return;
    }
    return collectKeys(view, void 0, false, keys, owners);
  }
  const ks = Object.keys(s);
  for (let i = 0; i < ks.length; i++) addKey(keys, owners, ks[i], s);
}
function mergeEnumerableKeys(view, filter) {
  const table = mergeTable(view);
  if (table === void 0) return mergeKeysOf(view, true, filter);
  const keys = tableOwnKeys(view, table);
  if (filter === void 0) return keys;
  const out = [];
  for (let i = 0; i < keys.length; i++) if (!isHidden2(filter, keys[i])) out.push(keys[i]);
  return out;
}
var mergeTraps = {
  get(view, property, receiver) {
    if (typeof property === "symbol") {
      if (property === $PROXY) return receiver;
      if (property === $RECORD) return view;
      if (property === $TARGET || property === $STORE) return void 0;
    }
    const state = view.table;
    let table;
    if (typeof state !== "object") {
      if (state + 1 < READS_FOR_TABLE) {
        view.table = state + 1;
        const f = view.sources, k = view.kinds;
        for (let i = f.length - 1; i >= 0; i--) {
          if (k[i] !== SOURCE_PLAIN) return mergeGet(view, property);
          const v = f[i][property];
          if (v !== void 0 || property in f[i]) return v;
        }
        return void 0;
      }
      table = mergeTable(view);
      if (table === void 0) return mergeGet(view, property);
    } else if (state === null) return mergeGet(view, property);
    else table = state;
    const leaf = table.get(property);
    return leaf === void 0 ? void 0 : leaf[property];
  },
  has(view, property) {
    if (property === $PROXY) return true;
    if (property === $TARGET || property === $RECORD) return false;
    const table = mergeReadTable(view);
    if (table !== void 0) return table.has(property);
    return mergeHas(view, property);
  },
  set: trueFn,
  deleteProperty: trueFn,
  getOwnPropertyDescriptor(view, property) {
    if (property === $PROXY || property === $TARGET || property === $RECORD) return void 0;
    const table = mergeReadTable(view);
    if (table !== void 0) return tableDescriptor(view, table, property);
    return mergeDescriptor(view, property);
  },
  ownKeys(view) {
    return mergeEnumerableKeys(view);
  }
};
var omitTraps = {
  get(view, property, receiver) {
    if (property === $PROXY) return receiver;
    if (property === $RECORD) return view;
    if (property === $TARGET || property === $STORE) return void 0;
    if (view.kind === SOURCE_MERGE) {
      const table = omitReadTable(view);
      if (table !== void 0) {
        const leaf = table.get(property);
        return leaf === void 0 ? void 0 : leaf[property];
      }
      if (isHidden2(view, property)) return void 0;
      return mergeGet(view.source, property);
    }
    if (isHidden2(view, property)) return void 0;
    return viewSource(view)[property];
  },
  has(view, property) {
    if (property === $PROXY) return true;
    if (property === $TARGET || property === $RECORD) return false;
    if (view.kind === SOURCE_MERGE) {
      const table = omitReadTable(view);
      if (table !== void 0) return table.has(property);
      if (isHidden2(view, property)) return false;
      return mergeHas(view.source, property);
    }
    if (isHidden2(view, property)) return false;
    return property in viewSource(view);
  },
  set: trueFn,
  deleteProperty: trueFn,
  getOwnPropertyDescriptor(view, property) {
    if (property === $PROXY || property === $TARGET || property === $RECORD) return void 0;
    if (view.kind === SOURCE_MERGE) {
      const table = omitReadTable(view);
      if (table !== void 0) return tableDescriptor(view, table, property);
    }
    return sourceDescriptor(view, SOURCE_OMIT, property);
  },
  ownKeys(view) {
    if (view.kind === SOURCE_MERGE) {
      const table = omitTable(view);
      if (table !== void 0) return tableOwnKeys(view, table);
      return mergeEnumerableKeys(view.source, view);
    }
    if (view.kind === SOURCE_PROXY) return sourceKeys(view, SOURCE_OMIT);
    const keys = Reflect.ownKeys(viewSource(view));
    const out = [];
    for (let i = 0; i < keys.length; i++) if (!isHidden2(view, keys[i])) out.push(keys[i]);
    return out;
  }
};
function mergeSources(o) {
  const r = mergeView(o);
  return r === void 0 ? void 0 : r.sources;
}
function merge3(...sources) {
  if (sources.length === 1 && typeof sources[0] !== "function") return sources[0];
  const flattened = new Array(sources.length);
  const kinds = new Array(sources.length);
  let n = 0;
  let only = void 0;
  let count = 0;
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (!s) continue;
    count++;
    only = s;
    if (typeof s === "function") {
      flattened[n] = false ? createMemo(s, { name: "merge", _extraConfig: CONFIG_KEY_BAG2 }) : createMemo(s);
      kinds[n++] = SOURCE_MEMO;
      continue;
    }
    if ($PROXY in s) {
      const r = recordOf(s);
      if (r instanceof MergeView) {
        for (let j = 0; j < r.sources.length; j++) {
          flattened[n] = r.sources[j];
          kinds[n++] = r.kinds[j];
        }
      } else if (r !== void 0) {
        flattened[n] = r;
        kinds[n++] = SOURCE_OMIT;
      } else {
        flattened[n] = s;
        kinds[n++] = SOURCE_PROXY;
      }
      continue;
    }
    flattened[n] = s;
    kinds[n++] = SOURCE_PLAIN;
  }
  if (n !== flattened.length) {
    flattened.length = n;
    kinds.length = n;
  }
  if (SUPPORTS_PROXY) {
    if (count === 1 && typeof only !== "function") return only;
    return new Proxy(new MergeView(flattened, kinds), mergeTraps);
  }
  const defined = /* @__PURE__ */ Object.create(null);
  let nonTargetKey = false;
  let lastIndex = flattened.length - 1;
  for (let i = lastIndex; i >= 0; i--) {
    const source = flattened[i];
    if (!source) {
      i === lastIndex && lastIndex--;
      continue;
    }
    const sourceKeys2 = Object.getOwnPropertyNames(source);
    for (let j = sourceKeys2.length - 1; j >= 0; j--) {
      const key = sourceKeys2[j];
      if (key === "__proto__" || key === "constructor") continue;
      if (!defined[key]) {
        nonTargetKey = nonTargetKey || i !== lastIndex;
        const desc = Object.getOwnPropertyDescriptor(source, key);
        defined[key] = desc.get ? {
          enumerable: true,
          configurable: true,
          get: desc.get.bind(source)
        } : desc;
      }
    }
  }
  if (!nonTargetKey) return flattened[lastIndex];
  const target = {};
  const definedKeys = Object.keys(defined);
  for (let i = definedKeys.length - 1; i >= 0; i--) {
    const key = definedKeys[i], desc = defined[key];
    if (desc.get) Object.defineProperty(target, key, desc);
    else target[key] = desc.value;
  }
  return target;
}
function omit(props, ...keys) {
  let hidden = keys.length === 1 && typeof keys[0] === "function" ? keys[0] : keys;
  if (SUPPORTS_PROXY) {
    let source = props;
    let kind = SOURCE_PLAIN;
    if (typeof props === "function") kind = SOURCE_MEMO;
    else if ($PROXY in props) {
      kind = SOURCE_PROXY;
      const r = recordOf(props);
      if (r instanceof OmitView) {
        source = r.source;
        kind = r.kind;
        hidden = combineHidden(r.hidden, hidden);
      } else if (r !== void 0) {
        source = r;
        kind = SOURCE_MERGE;
      }
    }
    return new Proxy(new OmitView(source, kind, hidden), omitTraps);
  }
  const result = {};
  const propNames = Object.getOwnPropertyNames(props);
  const isHiddenKey = typeof hidden === "function" ? hidden : hidden.length > 4 && propNames.length > hidden.length ? /* @__PURE__ */ ((blocked2) => (key) => blocked2.has(key))(new Set(hidden)) : (key) => hidden.includes(key);
  for (const propName of propNames) {
    if (!isHiddenKey(propName)) {
      const desc = Object.getOwnPropertyDescriptor(props, propName);
      if (!desc.get && !desc.set && desc.enumerable && desc.writable && desc.configurable) {
        result[propName] = desc.value;
      } else if (desc.get || desc.set) {
        Object.defineProperty(result, propName, {
          enumerable: desc.enumerable,
          configurable: true,
          get: desc.get && desc.get.bind(props),
          set: desc.set && desc.set.bind(props)
        });
      } else Object.defineProperty(result, propName, desc);
    }
  }
  return result;
}

// src/store/index.ts
function storeIsShallow(proxy) {
  return isStoreProxy(proxy) && proxy[$STORE].s === true;
}
function storeHasFamily(proxy) {
  return isStoreProxy(proxy) && proxy[$STORE]._fam != null;
}
function storeHasOptimisticFamily(proxy) {
  return isStoreProxy(proxy) && !!proxy[$STORE]._fam?.opt;
}
function createOptimisticStore(a, b, c) {
  return makeOptimisticStore(a, b, c);
}
function createProjection(fn, seed2, options) {
  return makeProjection(fn, seed2, options);
}
function createStore(first, second, third) {
  if (typeof first === "function") {
    return makeDerivedStore(first, second, third);
  }
  return makeStore(first, second?.shallow, second);
}
var keyFns = /* @__PURE__ */ new Map();
var named = (k) => {
  let fn = keyFns.get(k);
  if (fn === void 0) keyFns.set(k, fn = Object.assign((i) => i?.[k], { k }));
  return fn;
};
function reconcile(value2, key = "id") {
  return (state) => {
    if (isStoreProxy(state)) {
      const k = key;
      reconcileStore(state, value2, k === null ? null : typeof k === "string" ? named(k) : k, 2);
      return;
    }
    if (state == null) throw new Error(false ? "Cannot reconcile null or undefined state" : "");
    throw new Error(false ? "reconcile target is not a store proxy" : "");
  };
}
function snapshot(value2) {
  return isStoreProxy(value2) ? storeSnapshot(value2) : value2;
}
function deep(value2) {
  return isStoreProxy(value2) ? storeDeep(value2) : value2;
}

// src/affects-marks.ts
var active = 0;
function repoll(node, seen = /* @__PURE__ */ new Set(), readers = CONFIG_VERDICT | CONFIG_AUTHORITATIVE) {
  for (let s = node._subs; s !== null; s = s._nextSub) {
    const sub = s._sub;
    if (seen.has(sub)) continue;
    seen.add(sub);
    if (sub._config & readers) enqueueSub(sub);
    if (!sub._type) repoll(sub, seen, readers);
    const fam = sub._fam;
    if (fam) {
      for (const t of fam.live)
        for (const o of [t.n, t.h, { k: t.k, d: t.dk }])
          if (o) for (const k of Reflect.ownKeys(o)) o[k] && repoll(o[k], seen, CONFIG_VERDICT);
    }
  }
}
function marked2(el, seen) {
  if (el._x !== null && el._x._marks !== 0) return true;
  const c = el;
  if (c._statusFlags & STATUS_ERROR || seen.has(el)) return false;
  seen.add(el);
  if (c._config & CONFIG_SLOT_NODE) {
    const derive = c._host?._fam?.node;
    return derive != null && marked2(derive, seen);
  }
  const tail = c._flags & REACTIVE_RECOMPUTING_DEPS ? c._depsTail : void 0;
  if (tail !== null)
    for (let d = c._deps ?? null; d !== null; d = d._nextDep) {
      if (marked2(d._dep, seen)) return true;
      if (d === tail) break;
    }
  return false;
}
function mark(node) {
  ext(node)._marks++;
  active++;
}
function unmark(node, readers) {
  active--;
  if (--node._x._marks !== 0) return false;
  repoll(node, void 0, readers);
  return true;
}
GlobalQueue._marked = (el) => active !== 0 && marked2(el, /* @__PURE__ */ new Set());
GlobalQueue._mark = mark;

// src/store/affects.ts
var $AFFECTS = Symbol(false ? "STORE_AFFECTS" : 0);
var scopes2 = /* @__PURE__ */ new Map();
function scopeOf2(carrier, key) {
  let entry = scopes2.get(carrier);
  if (entry === void 0)
    scopes2.set(carrier, entry = { _scope: /* @__PURE__ */ new Set(), _inherited: [], _key: key });
  return entry;
}
function storeMarks(t, key) {
  const e = GlobalQueue._storeEngine;
  const node = e.node(t, key === void 0 ? $AFFECTS : key);
  const entry = scopeOf2(node, key);
  if (key !== void 0) return entry._scope.add(t.v), [node];
  const found = [node];
  const visited = /* @__PURE__ */ new Set();
  const walk2 = (v, fam) => {
    let ct = e.target(v, fam);
    let it;
    if (fam && ct !== void 0 && ct._fam !== fam) it = ct, ct = fam.map.get(v);
    const raw = it ? v : ct !== void 0 ? ct.v : v;
    if (raw === null || typeof raw !== "object" || visited.has(raw)) return;
    visited.add(raw);
    entry._scope.add(raw);
    if (ct !== void 0) {
      if (ct.n !== null) {
        for (const k of Reflect.ownKeys(ct.n)) if (k !== $AFFECTS) found.push(ct.n[k]);
      }
      if (ct.h !== null) for (const k of Reflect.ownKeys(ct.h)) found.push(ct.h[k]);
      if (ct.k !== null) found.push(ct.k);
      if (ct.c) for (const st of e.sub(ct)) walk2(st.p, fam);
    }
    if (it)
      for (const k of e.keys(it)) {
        const ft = e.target(e.value(it, k), it._fam);
        if (ft !== void 0) walk2(ft.p, fam);
      }
    else if (ct !== void 0) {
      if (!ct.c) for (const k of e.keys(ct)) walk2(e.value(ct, k), ct._fam ?? fam);
    } else
      for (const k of Reflect.ownKeys(raw)) {
        const d = Object.getOwnPropertyDescriptor(raw, k);
        if (d.get === void 0) walk2(d.value, fam);
      }
  };
  e.view(true);
  try {
    walk2(t.p, t._fam);
  } finally {
    e.view(false);
  }
  return found;
}
function covering(t, key, skip) {
  for (const [carrier, entry] of scopes2) {
    if (carrier === skip || entry._key !== void 0 && entry._key !== key) continue;
    if (entry._scope.has(t.v)) return carrier;
    const c = t.c;
    if (c && entry._scope.has(c[$STORE].v)) return carrier;
    for (let p = t; (p.c || p.v[$STORE]) && (p = p.u) !== null; )
      if (entry._scope.has(p.v)) return carrier;
  }
  return null;
}
var hooks = {
  // A node born on a record a live mark covers inherits it (released with
  // the carrier's last registration).
  _born(t, node, key) {
    if (scopes2.size === 0 || key === $AFFECTS) return;
    const carrier = covering(t, key, node);
    if (!carrier) return;
    GlobalQueue._mark(node);
    scopes2.get(carrier)._inherited.push(node);
  },
  // An untracked probe (`isPending(() => s.x)` with no observer) reading a
  // record a live mark covers: no node carries the mark for it — the
  // verdict is told directly.
  _witness(t, key) {
    if (t.n?.[$AFFECTS]?._x?._marks || covering(t, key)) GlobalQueue._witnessMark();
  }
};
function installStoreAffects() {
  installAffectsHooks(hooks);
}
function releaseMarkScope(carrier) {
  const entry = scopes2.get(carrier);
  if (entry === void 0) return;
  scopes2.delete(carrier);
  releaseMarksHook(entry._inherited);
}

// src/affects.ts
var ambient = [];
function release2(nodes) {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (unmark(n, CONFIG_VERDICT)) releaseMarkScope(n);
  }
  nodes.length = 0;
}
function register(node) {
  mark(node);
  const t = flushTransaction;
  if (t === null) ambient.push(node);
  else {
    const u = resolveTx(t);
    (u._marks ??= []).push(node);
  }
  repoll(node, void 0, CONFIG_VERDICT);
}
function affects(target, key) {
  if (false)
    invalid(
      'affects() takes a single optional key \u2014 extra keys are not a path. Mark each slot with its own affects(record, key) call, or pass the nested record itself: affects(state.user, "name").'
    );
  const t = target?.[$STORE];
  if (t !== void 0) {
    installStoreAffects();
    const nodes = storeMarks(t, key);
    for (let i = 0; i < nodes.length; i++) register(nodes[i]);
    schedule();
    return;
  }
  const node = target?.[$REFRESH];
  if (!node) {
    if (false)
      invalid(
        "affects() expects a Solid source accessor or a store. Pass the store proxy (optionally with a property key) or the original accessor, not a wrapper function or an already-read value."
      );
    return;
  }
  if (false)
    invalid(
      "affects() keys are only valid on store targets. An accessor is a single slot \u2014 pass it alone, or target the store record that owns the property."
    );
  register(node);
  schedule();
}
installMarkHooks(
  (nodes) => {
    const done = [];
    for (let i = 0; i < nodes.length; i++) (inFlight2(nodes[i]) ? ambient : done).push(nodes[i]);
    nodes.length = 0;
    release2(done);
  },
  (parked) => {
    if (ambient.length === 0) return;
    if (parked !== null) {
      const list2 = parked._marks ??= [];
      for (let i = 0; i < ambient.length; i++) list2.push(ambient[i]);
      ambient.length = 0;
      return;
    }
    let kept2 = 0;
    const done = [];
    for (let i = 0; i < ambient.length; i++) {
      const n = ambient[i];
      if (inFlight2(n)) ambient[kept2++] = n;
      else done.push(n);
    }
    ambient.length = kept2;
    if (done.length !== 0) release2(done);
  }
);
function inFlight2(n) {
  return (n._statusFlags & STATUS_PENDING) !== 0 || (n._config & CONFIG_SLOT_NODE) !== 0 && GlobalQueue._slotFlight?.(n) === true;
}

// src/deferred.ts
var lagging = /* @__PURE__ */ new Set();
function lagOf(c, seen) {
  if (lagging.has(c)) return c;
  if (seen.has(c)) return;
  seen.add(c);
  if (c._config & CONFIG_SLOT_NODE) return lagOf(c._host?._fam?.node ?? c, seen);
  const tail = c._flags & REACTIVE_RECOMPUTING_DEPS ? c._depsTail : void 0;
  if (tail !== null)
    for (let d = c._deps ?? null; d !== null; d = d._nextDep) {
      const l = lagOf(d._dep, seen);
      if (l) return l;
      if (d === tail) break;
    }
}
GlobalQueue._lagging = (c) => lagging.size !== 0 ? lagOf(c, /* @__PURE__ */ new Set()) : void 0;
function createDeferred(fn, options) {
  let node;
  let flight = null;
  let marked3 = false;
  let answered3 = false;
  const land2 = (r, held3) => {
    if (r === null || flight !== r) return;
    flight = null;
    lagging.delete(node);
    if (held3) {
      for (let d = node._deps; d !== null; d = d._nextDep)
        if (d._dep._config & CONFIG_HELD) {
          holdNode(node, txOf(d._dep));
          break;
        }
    }
    if (marked3) {
      marked3 = false;
      unmark(node);
      schedule();
    }
  };
  const ask = (r) => {
    flight = r;
    lagging.add(node);
    if (!marked3 && !(node._flags & REACTIVE_REASK)) {
      marked3 = true;
      mark(node);
      repoll(node);
    }
  };
  const serve2 = (r) => {
    const v = handleAsync(node, r);
    return node._config & CONFIG_HELD && node._pendingValue !== NOT_PENDING ? node._pendingValue : v;
  };
  const end = () => node._flags & REACTIVE_DISPOSED && land2(flight);
  return accessor(
    computed((prev) => {
      node = getOwner();
      node._config |= CONFIG_REDERIVE;
      cleanup(end);
      const open = answered3 ||= !(node._statusFlags & STATUS_UNINITIALIZED) && !node._loading;
      if (open) node._loading = true, node._config |= CONFIG_LAGS;
      try {
        const r = fn(prev);
        if (open && typeof r === "object" && r !== null) {
          if (isThenable(r)) {
            ask(r);
            const done = () => land2(r, true);
            r.then(done, done);
            return serve2(r);
          }
          const iterate = r[Symbol.asyncIterator];
          if (iterate) {
            const it = iterate.call(r);
            let first = true;
            const done = () => land2(s, true);
            const s = {
              // Registered ahead of the engine's own reaction to the same
              // promise, as for a plain flight: verdict and value in one flush.
              next: (v) => {
                const p = it.next(v);
                if (first) {
                  first = false;
                  if (isThenable(p)) p.then(done, done);
                  else done();
                }
                return p;
              },
              return: (v) => it.return?.(v) ?? Promise.resolve({ done: true, value: v })
            };
            ask(s);
            return serve2({ [Symbol.asyncIterator]: () => s });
          }
        }
        land2(flight);
        return r;
      } catch (e) {
        if (open && e instanceof NotReadyError) ask(e);
        else land2(flight);
        throw e;
      }
    }, options)
  );
}

// src/from.ts
function toSubscribe(source) {
  if (typeof source === "function") return source;
  const $$observable = Symbol.observable;
  const interop = ($$observable && source?.[$$observable]) ?? source?.["@@observable"];
  const obs = typeof interop === "function" ? interop.call(source) : source;
  if (obs && typeof obs.subscribe === "function")
    return (next, error, complete) => obs.subscribe({ next, error, complete });
  return null;
}
var DONE = { value: void 0, done: true };
function bindToOwner(finish) {
  const owner = getOwner();
  if (!owner) return;
  onSupersede(finish);
  if (!(owner._config & CONFIG_CHILDREN_FORBIDDEN)) cleanup(finish);
}
function wrapIterable(source) {
  return {
    [Symbol.asyncIterator]() {
      const it = source[Symbol.asyncIterator]();
      let closed = false;
      const pending = /* @__PURE__ */ new Set();
      const finish = () => {
        if (closed) return DONE;
        closed = true;
        for (const resolve2 of pending) resolve2(DONE);
        pending.clear();
        try {
          const returned = it.return?.();
          if (isThenable(returned)) returned.then(void 0, () => {
          });
        } catch {
        }
        return DONE;
      };
      bindToOwner(finish);
      return {
        next(...args) {
          if (closed) return Promise.resolve(DONE);
          const step = it.next(...args);
          if (!isThenable(step)) return step;
          return new Promise((resolve2, reject) => {
            pending.add(resolve2);
            step.then(
              (r) => pending.delete(resolve2) && resolve2(r),
              (e) => pending.delete(resolve2) && reject(e)
            );
          });
        },
        return() {
          return Promise.resolve(finish());
        }
      };
    }
  };
}
var toCleanup = (t) => typeof t === "function" ? t : t && typeof t.unsubscribe === "function" ? () => t.unsubscribe() : () => {
};
function from(source) {
  const subscribe = toSubscribe(source);
  if (!subscribe) {
    if (source && typeof source[Symbol.asyncIterator] === "function")
      return wrapIterable(source);
    throw new TypeError("from(): expected a subscribe function, an Observable or an AsyncIterable");
  }
  return {
    [Symbol.asyncIterator]() {
      let latest2;
      let has2 = false;
      let done = false;
      let failed = false;
      let failure;
      let waiting2 = null;
      let unsubscribe = null;
      let closed = false;
      let queued = false;
      const close2 = () => {
        if (closed) return;
        closed = true;
        done = true;
        const c = unsubscribe;
        unsubscribe = null;
        try {
          c?.();
        } catch {
        }
      };
      const settle2 = () => {
        if (!waiting2) return;
        const w = waiting2;
        if (has2) {
          waiting2 = null;
          has2 = false;
          w.resolve({ value: latest2, done: false });
        } else if (failed) {
          waiting2 = null;
          failed = false;
          w.reject(failure);
        } else if (done) {
          waiting2 = null;
          w.resolve({ value: void 0, done: true });
        }
      };
      const teardown = subscribe(
        (value2) => {
          if (done) return;
          latest2 = value2;
          has2 = true;
          if (waiting2 && !queued) {
            queued = true;
            queueMicrotask(() => {
              queued = false;
              settle2();
            });
          }
        },
        (err) => {
          if (done) return;
          failed = true;
          failure = err;
          done = true;
          settle2();
          close2();
        },
        () => {
          if (done) return;
          done = true;
          settle2();
          close2();
        }
      );
      unsubscribe = toCleanup(teardown);
      if (closed) {
        const c = unsubscribe;
        unsubscribe = null;
        try {
          c();
        } catch {
        }
      }
      const finish = () => {
        close2();
        has2 = false;
        if (waiting2) {
          const w = waiting2;
          waiting2 = null;
          w.resolve(DONE);
        }
        return DONE;
      };
      bindToOwner(finish);
      return {
        next() {
          if (has2) {
            has2 = false;
            return { value: latest2, done: false };
          }
          if (failed) {
            failed = false;
            return Promise.reject(failure);
          }
          if (done) return Promise.resolve({ value: void 0, done: true });
          return new Promise((resolve2, reject) => {
            waiting2 = { resolve: resolve2, reject };
          });
        },
        return() {
          return Promise.resolve(finish());
        }
      };
    }
  };
}

// src/flatten.ts
function flatten(children, options) {
  if (typeof children === "function" && !children.length) {
    if (options?.doNotUnwrap) return children;
    do {
      children = children();
    } while (typeof children === "function" && !children.length);
  }
  if (options?.skipNonRendered && (children == null || children === true || children === false || children === ""))
    return;
  if (Array.isArray(children)) {
    let results = [];
    if (flattenArray(children, results, options)) {
      return () => {
        let nested = [];
        flattenArray(results, nested, { ...options, doNotUnwrap: false });
        return nested;
      };
    }
    return results;
  }
  return children;
}
function flattenArray(children, results = [], options) {
  let notReady = null;
  let needsUnwrap = false;
  for (let i = 0; i < children.length; i++) {
    try {
      let child2 = children[i];
      if (typeof child2 === "function" && !child2.length) {
        if (options?.doNotUnwrap) {
          results.push(child2);
          needsUnwrap = true;
          continue;
        }
        do {
          child2 = child2();
        } while (typeof child2 === "function" && !child2.length);
      }
      if (Array.isArray(child2)) {
        needsUnwrap = flattenArray(child2, results, options) || needsUnwrap;
      } else if (options?.skipNonRendered && (child2 == null || child2 === true || child2 === false || child2 === "")) {
      } else results.push(child2);
    } catch (e) {
      if (!(e instanceof NotReadyError)) throw e;
      notReady = e;
    }
  }
  if (notReady) throw notReady;
  return needsUnwrap;
}

// src/boundaries.ts
var BOUNDARY = Symbol(false ? "boundary" : "");
var REVEAL = Symbol(false ? "reveal" : "");
var revealHooks = null;
function setRevealHooks(h) {
  revealHooks = h;
}
var collecting = /* @__PURE__ */ new Set();
var boundaryOf = (node) => node._context[BOUNDARY];
var behindError = (b) => !!b && (b._type === STATUS_ERROR && b._fallback || behindError(b._parent));
var isCollecting = (b) => b._type === STATUS_ERROR || !b._initialized || b._armed || behindError(b._parent);
var freshAbove = (b) => !!b && (b._type & STATUS_PENDING ? isCollecting(b) : freshAbove(b._parent));
var erroredOf = (b) => b && b._type !== STATUS_ERROR ? erroredOf(b._parent) : b;
var keeps = (b, r) => STATUS_PENDING | ((b._type === STATUS_ERROR ? erroredOf(r._context?.[BOUNDARY]) === b : r._context?.[BOUNDARY] === b && behindError(b._parent)) ? STATUS_ERROR : 0);
function record(b, node, source = node) {
  b._readers.set(node, source);
  collecting.add(b);
}
function caught(b, node, error, source = node) {
  if (b._type === STATUS_ERROR) {
    const lane = laneStageHook ? passLane ?? (node._x?._transaction?._lane ? txOf(node) : null) : null;
    if (laneStageHook && !b._fallback) b._lane = lane;
    error ??= node._x?._error;
    source = error?.source ?? node;
    if (source._flags & REACTIVE_DISPOSED) source = node;
    const caught2 = unwrapStatusError(error);
    if (laneStageHook && lane) laneStageHook(b._error, lane, true, false);
    setSignal(b._error, caught2);
    reportClientError(caught2, b._owner, source);
  } else b._initialized = false;
  record(b, node, source);
  if (b._armed) flip(b);
  if (!b._fallback) redraw(b);
  if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
}
function flip(b) {
  b._initialized = false;
  b._lane = b._armLane;
  const o = b._output;
  if (!b._lane && o._config & CONFIG_HELD && txOf(o) !== flushTransaction) unhold(o);
  if (laneStageHook && b._lane !== null && b._output !== null)
    laneStageHook(b._output, b._lane, true, false);
}
function redraw(b) {
  if (b._output !== null && !(b._output._flags & (REACTIVE_DISPOSED | REACTIVE_ZOMBIE))) {
    enqueueSub(b._output);
    schedule();
  }
}
function catchStatus(node, flags, error) {
  if (flags === 0) {
    if (collecting.size) {
      for (let b = boundaryOf(node); b; b = b._parent)
        if (!(b._readers.get(node)?._statusFlags & keeps(b, node)) && b._readers.delete(node) && !prune(b, 0)) {
          if (b._fallback) redraw(b);
          if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
        }
    }
    return false;
  }
  for (let b = boundaryOf(node); b; b = b._parent) {
    if (!(b._type & flags)) {
      if (b._fallback && b._type > flags) record(b, node);
      continue;
    }
    if (isCollecting(b)) {
      caught(b, node, error);
      return b._armed ? CAUGHT_REARMED : true;
    }
    record(b, node);
  }
  return false;
}
function armedOver(node) {
  for (let b = boundaryOf(node); b; b = b._parent)
    if (b._type & STATUS_PENDING && isCollecting(b)) return b._armed;
}
function hiddenBy(r, seen) {
  for (let b = boundaryOf(r); b; b = b._parent)
    if (b._fallback) return b;
  let h, s = r._subs;
  if (seen || r._config & CONFIG_REDERIVE)
    for (seen ||= /* @__PURE__ */ new Set(), h = r._type != EFFECT_RENDER; s && (h = seen.size == seen.add(s._sub).size || hiddenBy(s._sub, seen)); )
      s = s._nextSub;
  return h;
}
function heldRun(node) {
  const b = hiddenBy(node);
  if (b === void 0 || b._output._config & (laneStageHook ? CONFIG_HELD | CONFIG_OVERRIDE : CONFIG_HELD))
    return false;
  (b._runs ??= /* @__PURE__ */ new Set()).add(node);
  return true;
}
function release3(b) {
  if (b._runs === null) return;
  for (const n of b._runs) {
    const type = n._type;
    globalQueue.enqueue(
      type === EFFECT_TRACKED ? EFFECT_USER : type,
      type === EFFECT_TRACKED ? n._run : n._boundRunEffect ??= GlobalQueue._runEffect.bind(null, n)
    );
  }
  b._runs = null;
}
function caughtBelow(b, r, s) {
  if (!(s._statusFlags & (STATUS_ERROR | STATUS_PENDING) || r._statusFlags & STATUS_ERROR)) {
    for (let l = boundaryOf(r); l && l !== b; l = l._parent)
      if (l._type & STATUS_PENDING && isCollecting(l)) return !(l._output._config & CONFIG_HELD);
  }
  return false;
}
function reads(n, s, seen) {
  for (let l = n._deps, h; l; l = l._nextDep)
    if ((h = l._dep) === s || (seen ||= /* @__PURE__ */ new Set()).size < seen.add(h).size && reads(h, s, seen))
      return 1;
}
function prune(b, pass2) {
  const mask = b._type | STATUS_PENDING;
  for (const [r, s] of b._readers) {
    if (!((r._flags | s._flags) & REACTIVE_DISPOSED || r._flags & REACTIVE_ZOMBIE && !(mask & STATUS_ERROR))) {
      const k = keeps(b, r);
      if ((r._statusFlags & k || s._statusFlags & k && reads(r, s)) && !(mask & STATUS_ERROR && caughtBelow(b, r, s)) || mask & STATUS_ERROR && s._config & CONFIG_STAGED_ERROR || r._config & CONFIG_VERDICT && r._flags & REACTIVE_IN_HEAP) {
        if (pass2 === 0) break;
        continue;
      }
      if ((s !== b._tree || b._armed) && (s._config & (CONFIG_HELD | CONFIG_OVERRIDE)) === CONFIG_HELD) {
        if (!pass2 || !b._initialized) continue;
        joinFuture(txOf(s));
      }
    }
    b._readers.delete(r);
  }
  return b._readers.size;
}
function ready(b) {
  return b._initialized || !(b._tree._statusFlags & STATUS_PENDING) && !(b._tree._config & CONFIG_HELD && (b._output === null || b._output._statusFlags & STATUS_UNINITIALIZED)) && prune(b) === 0;
}
function boundarySeam() {
  for (const b of collecting) {
    const flags = b._output._flags;
    if (flags & REACTIVE_DISPOSED) {
      collecting.delete(b);
      continue;
    }
    if (flags & REACTIVE_ZOMBIE) continue;
    if (!b._initialized) {
      for (const [r] of b._readers)
        for (const n of r._statusFlags & STATUS_PENDING ? r._x?._pendingSources || [] : [r])
          if (!(n._config & CONFIG_HELD))
            for (let d = n._deps; d; d = d._nextDep) {
              const h = d._dep;
              if (h._config & CONFIG_HELD && (n === r || !txOf(h)._open)) record(b, h);
            }
    }
    prune(b);
    const o = b._output;
    if (b._type & STATUS_PENDING && !b._initialized && o._config & CONFIG_HELD && [...b._readers].every(
      ([, s]) => !(s._statusFlags & STATUS_PENDING) && s._config & CONFIG_HELD && txOf(s) === txOf(o)
    )) {
      b._readers.clear();
      b._initialized = true;
    }
    if (false) reportOutsideHold(b);
    b._armed = false;
    if (b._readers.size === 0) {
      collecting.delete(b);
      if (b._fallback) redraw(b);
      if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
    }
  }
}
function arm2(b) {
  if (!b._initialized) {
    if (b._fallback && b._lane === null && b._armLane === null && passLane !== null) {
      b._armLane = passLane;
      if (false) b._ahead = true;
      flip(b);
      redraw(b);
    }
    return;
  }
  b._armed = true;
  b._output._config &= ~CONFIG_FRAME;
  let lane = passLane;
  if (lane === null && globalQueue._running && getOwner()._config & CONFIG_VERDICT) {
    joinFuture(null);
    lane = GlobalQueue._verdictLane(flushTransaction);
  }
  b._armLane = lane;
  if (false) b._ahead = lane !== null;
  collecting.add(b);
  const n = b._readers.size;
  heldUnder(b._owner, flushTransaction, (r) => record(b, r));
  for (const [r] of b._readers) {
    if (b._readers.size !== n || r._statusFlags & STATUS_PENDING && !(r._flags & REACTIVE_DISPOSED)) {
      for (let a = b._parent; a !== null; a = a._parent)
        if (a._type & STATUS_PENDING) for (const [o] of b._readers) a._readers.delete(o);
      flip(b);
      redraw(b);
      return;
    }
  }
}
function reset(b) {
  for (const r of new Set(b._readers.values()))
    if (r._fn !== void 0 && !(r._flags & REACTIVE_DISPOSED)) recompute(r);
  schedule();
}
function createBoundary(type, fn, show, onFn) {
  if (false) {
    const message = "[NO_OWNER_BOUNDARY] Boundaries created outside a reactive context will never be disposed.";
    reportDiagnostic(
      emitDiagnostic({
        code: "NO_OWNER_BOUNDARY",
        kind: "lifecycle",
        severity: "warn",
        message,
        data: { boundaryType: type === STATUS_PENDING ? "loading" : "error" }
      })
    );
  }
  const owner = createOwner();
  const b = {
    _type: type,
    _parent: boundaryOf(owner) ?? null,
    _owner: owner,
    _tree: null,
    _output: null,
    _readers: /* @__PURE__ */ new Map(),
    // Loading only: an error boundary has no first-content wait (`prune`).
    _initialized: type === STATUS_ERROR,
    _armed: false,
    _armLane: null,
    _lane: null,
    _fallback: false,
    _runs: null,
    _reveal: null,
    _gated: false,
    _collapsed: false,
    _error: type === STATUS_ERROR ? signal(void 0, ERROR_SIGNAL) : null,
    _show: show,
    _fb: null
  };
  const controller = type === STATUS_PENDING ? owner._context[REVEAL] : null;
  if (getOwner())
    cleanup(() => {
      collecting.delete(b);
      if (revealHooks && controller) revealHooks._unregister(controller, b);
    });
  if (onFn) {
    let mounted = false;
    runWithOwner(
      owner,
      () => computed(() => {
        try {
          const deps = onFn();
          if (false) reportOnAccessor(b);
        } catch (e) {
          if (false) forgetThrownRead();
          if (!(e instanceof NotReadyError)) {
            if (!globalQueue.notify(getOwner(), STATUS_ERROR, STATUS_ERROR, e)) {
              if (false) haltReactivityAt2(e, getOwner());
              else haltReactivity(e);
              throw e;
            }
            return;
          }
        }
        if (mounted) arm2(b);
        else mounted = true;
      })
    )._config |= CONFIG_REDERIVE;
  }
  const context2 = { ...owner._context, [BOUNDARY]: b };
  if (revealHooks !== null) context2[REVEAL] = null;
  owner._context = context2;
  const tree = runWithOwner(owner, () => {
    const c = false ? computed(fn, { name: "children" }) : computed(fn);
    return false ? computed(() => flatten(read(c)), { name: "boundary" }) : computed(() => flatten(read(c)));
  });
  b._tree = tree;
  if (revealHooks && controller) revealHooks._register(controller, b);
  const output = computed(
    () => {
      const self = getOwner();
      if (laneStageHook && b._type === STATUS_ERROR) {
        if (b._fallback && self._config & CONFIG_OVERRIDE) b._lane ??= txOf(self);
        if (b._lane !== null) {
          setPassLane(b._lane);
          self._flags |= REACTIVE_LANE_READ;
          b._lane = null;
        }
      }
      if (!b._armed && !(self._config & CONFIG_HELD)) self._config |= CONFIG_FRAME;
      if (b._gated) {
        link(tree, self);
        if (revealHooks && b._reveal !== null) revealHooks._changed(b._reveal);
        if (b._gated) {
          if (b._collapsed) {
            b._fallback = true;
            return void 0;
          }
          return fallback(b);
        }
      }
      const shown2 = laneStageHook && !b._initialized && self._config & CONFIG_HELD && self._value !== b._fb?._value;
      const status = tree._statusFlags & (STATUS_PENDING | STATUS_ERROR);
      if (status !== 0) {
        link(tree, self);
        if (status & type) {
          if (isCollecting(b)) {
            caught(b, tree, void 0);
            return fallback(b);
          }
          record(b, tree);
        }
        if (type === STATUS_ERROR && b._fallback && !freshAbove(b)) return fallback(b);
        throw tree._x._error;
      }
      if (isCollecting(b)) {
        if (b._readers.size !== 0 && self._statusFlags & STATUS_UNINITIALIZED && !(self._config & CONFIG_HELD))
          return fallback(b);
        if (prune(b, true) !== 0 && !shown2) return fallback(b);
      }
      let value2;
      try {
        value2 = read(tree);
        if (b._error) untrack(() => isThenable(value2));
      } catch (e) {
        if (e instanceof NotReadyError ? type === STATUS_PENDING : type === STATUS_ERROR) {
          if (isCollecting(b)) {
            if (false) forgetThrownRead();
            caught(b, tree, e);
            return fallback(b);
          }
          record(b, tree);
        }
        throw e;
      }
      if (isCollecting(b)) {
        if (tree._statusFlags & type & STATUS_PENDING) caught(b, tree);
        if (b._readers.size !== 0) return shown2 && passLane ? value2 : fallback(b);
      }
      b._initialized = true;
      if (false)
        attrHooks.boundaryFallback(b, b._tree, false);
      if (b._fallback && swapHook) swapHook();
      b._fallback = false;
      const fb = b._fb;
      const drop = () => {
        if (!b._fallback && b._fb === fb) {
          if (fb._statusFlags & STATUS_ERROR) schedule();
          dispose(fb);
          b._fb = null;
        }
      };
      if (fb !== null)
        b._output._value !== fb._value ? drop() : globalQueue.enqueue(EFFECT_RENDER, drop);
      release3(b);
      if (revealHooks && b._reveal !== null) {
        const controller2 = b._reveal;
        b._reveal = null;
        revealHooks._changed(controller2);
      }
      return value2;
    },
    // Boundary structure, not a user source: its value is fallback-or-content
    // and legitimately swaps mid-hydration (resume), so it must never be
    // frozen by snapshot capture.
    false ? { name: "value", _noSnapshot: true } : { _noSnapshot: true }
  );
  output._config |= CONFIG_REDERIVE;
  tree._config |= CONFIG_FRAME;
  b._output = output;
  return accessor(output);
}
function fallback(b) {
  const out = getOwner();
  if (b._lane !== null) {
    if (false) shadowSwapSeat(out, b._lane);
    setPassLane(b._lane);
    out._flags |= REACTIVE_LANE_READ;
    b._lane = null;
  }
  if (false)
    attrHooks.boundaryFallback(b, b._tree, true, out);
  if (!b._fallback && swapHook) swapHook();
  b._fallback = true;
  if (b._fb === null)
    b._fb = runWithOwner(
      out._parent,
      () => computed(() => b._show(b), { id: out.id, lazy: 1 })
    );
  const p = passLane;
  const f = out._flags;
  const saved = false ? shadowSeatSave(out) : null;
  const v = read(b._fb);
  setPassLane(p);
  if (false) shadowSeatRestore(out, saved);
  out._flags ^= (out._flags ^ f) & (REACTIVE_PROBED | REACTIVE_LANE_READ);
  return v;
}
var ERROR_SIGNAL = { ownedWrite: true, _noSnapshot: true };
function createLoadingBoundary(fn, fallback2, options) {
  return createBoundary(STATUS_PENDING, fn, () => fallback2(), options?.on);
}
function createErrorBoundary(fn, fallback2) {
  return createBoundary(STATUS_ERROR, fn, (b) => fallback2(accessor(b._error), () => reset(b)));
}
installBoundaryHooks(
  catchStatus,
  (node, held3) => !held3 && (node._statusFlags & STATUS_UNINITIALIZED ? catchStatus(node, STATUS_PENDING) : armedOver(node)),
  hiddenBy,
  boundarySeam,
  heldRun
);

// src/reveal.ts
var FALSE_ACCESSOR = () => false;
var SEQUENTIAL_ACCESSOR = () => "sequential";
var isController = (slot2) => slot2 instanceof RevealController;
var slotReady = (slot2) => isController(slot2) ? slot2._isReady() : ready(slot2);
var slotMinReady = (slot2) => isController(slot2) ? slot2._isMinReady() : ready(slot2);
function setSlotState(slot2, controller, gated, collapsed) {
  if (isController(slot2)) {
    slot2._gated = gated;
    slot2._collapsed = collapsed;
    slot2._evaluate();
    if (!gated && slot2._ready && slot2._parent === controller) slot2._parent = null;
    return;
  }
  if (slot2._gated !== gated || slot2._collapsed !== collapsed) {
    slot2._gated = gated;
    slot2._collapsed = collapsed;
    redraw(slot2);
  }
}
var RevealController = class {
  constructor(_order, _collapse) {
    this._order = _order;
    this._collapse = _collapse;
  }
  _slots = [];
  /** The controller gating this one, until it releases this one. */
  _parent = null;
  /** The state a parent forces on this whole group. */
  _gated = false;
  _collapsed = false;
  _ready = true;
  _minReady = true;
  _evaluating = false;
  _mounting = true;
  /** A slot that has left this controller's ownership: a boundary that has
   * shown content, a nested group that is ready. Shown is shown — it counts
   * as ready whatever happens to it later (a re-arm gates nobody else). */
  _done(slot2) {
    return (isController(slot2) ? slot2._parent : slot2._reveal) !== this;
  }
  /** The slots this controller still owns, in registration order — the
   * ones the order's state is forced on. */
  _owned(fn) {
    for (let i = 0; i < this._slots.length; i++) {
      const slot2 = this._slots[i];
      if (!this._done(slot2) && fn(slot2) === false) return false;
    }
    return true;
  }
  /** Readiness is judged over every slot, done ones as ready. */
  _isReady() {
    for (let i = 0; i < this._slots.length; i++) {
      const slot2 = this._slots[i];
      if (!this._done(slot2) && !slotReady(slot2)) return false;
    }
    return true;
  }
  /** Something visible to show under its own order — what an enclosing
   * `together` waits for: `together` — every slot minimally ready;
   * `sequential` — the first slot; `natural` — any. */
  _isMinReady() {
    const order = untrack(this._order);
    const slots = this._slots;
    if (slots.length === 0) return true;
    if (order === "sequential") return this._done(slots[0]) || slotMinReady(slots[0]);
    for (let i = 0; i < slots.length; i++) {
      const min = this._done(slots[i]) || slotMinReady(slots[i]);
      if (order === "natural" ? min : !min) return order === "natural";
    }
    return order !== "natural";
  }
  _register(slot2) {
    if (this._slots.includes(slot2)) return;
    this._slots.push(slot2);
    const collapsed = untrack(this._order) === "sequential" && !!untrack(this._collapse);
    if (isController(slot2)) {
      slot2._parent = this;
      slot2._gated = true;
      slot2._collapsed = collapsed;
      slot2._evaluate();
    } else {
      slot2._reveal = this;
      slot2._gated = true;
      slot2._collapsed = collapsed;
    }
    untrack(() => this._evaluate());
  }
  _unregister(slot2) {
    const index = this._slots.indexOf(slot2);
    if (index >= 0) this._slots.splice(index, 1);
    untrack(() => this._evaluate());
  }
  /** Apply the order to the owned slots — or, gated by a parent, its state
   * to all of them. */
  _evaluate() {
    if (this._evaluating) return;
    this._evaluating = true;
    const wasReady = this._ready;
    const wasMinReady = this._minReady;
    try {
      const order = untrack(this._order);
      const collapseTail = order === "sequential" && !!untrack(this._collapse);
      if (this._gated) {
        this._owned((slot2) => setSlotState(slot2, this, true, this._collapsed));
      } else if (order === "natural") {
        this._owned((slot2) => {
          if (isController(slot2)) setSlotState(slot2, this, false, false);
          else setSlotState(slot2, this, !ready(slot2), false);
        });
      } else if (order === "together") {
        const minReady = !this._mounting && this._owned(slotMinReady);
        this._owned((slot2) => setSlotState(slot2, this, !minReady, this._mounting));
      } else {
        let pendingSeen = false;
        this._owned((slot2) => {
          if (pendingSeen) return setSlotState(slot2, this, true, collapseTail);
          if (slotReady(slot2)) return setSlotState(slot2, this, false, false);
          pendingSeen = true;
          setSlotState(slot2, this, isController(slot2) ? false : true, false);
        });
      }
    } finally {
      this._ready = this._isReady();
      this._minReady = this._isMinReady();
      this._evaluating = false;
    }
    if (this._parent !== null && (wasReady !== this._ready || wasMinReady !== this._minReady))
      this._parent._evaluate();
  }
};
function createRevealOrder(fn, options) {
  const owner = createOwner();
  const parent = owner._context[REVEAL];
  const controller = new RevealController(
    options?.order || SEQUENTIAL_ACCESSOR,
    options?.collapsed || FALSE_ACCESSOR
  );
  owner._context = { ...owner._context, [REVEAL]: controller };
  return runWithOwner(owner, () => {
    const value2 = fn();
    controller._mounting = false;
    const evaluate = computed(() => {
      controller._order();
      controller._collapse();
      controller._evaluate();
    });
    if (false) evaluate._name = "reveal order";
    if (parent) {
      parent._register(controller);
      cleanup(() => parent._unregister(controller));
    }
    return value2;
  });
}
setRevealHooks({
  _register: (controller, b) => controller._register(b),
  _unregister: (controller, b) => controller._unregister(b),
  _changed: (controller) => controller._evaluate()
});

// src/index.ts
var OBSERVE2 = false ? _OBSERVE : void 0;
var DEV2 = false ? _DEV : void 0;
export {
  $PROXY,
  $RECORD,
  $REFRESH,
  $TARGET,
  $TRACK,
  ContextNotFoundError,
  DEV2 as DEV,
  MergeView,
  NoOwnerError,
  NotReadyError,
  OBSERVE2 as OBSERVE,
  OmitView,
  ROOT_ERROR_HOOK,
  SOURCE_MEMO,
  SOURCE_MERGE,
  SOURCE_OMIT,
  SOURCE_PLAIN,
  SOURCE_PROXY,
  SUPPORTS_PROXY,
  TimeoutError,
  action,
  actionDepth,
  affects,
  checkForeignOwnerless,
  clearSnapshots,
  clock,
  configureClientErrors,
  createContext,
  createDeferred,
  createEffect,
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createOwner,
  createProjection,
  createReaction,
  createRenderEffect,
  createRevealOrder,
  createRoot,
  createSignal,
  createStore,
  createTrackedEffect,
  deep,
  enableExternalSource,
  enforceLoadingBoundary,
  flatten,
  flush,
  forgetThrownRead,
  from,
  getContext,
  getNextChildId,
  getObserver,
  getOwner,
  hasStaticKeys,
  heldRead,
  isDisposed,
  isEqual,
  isHidden,
  isPending,
  isStatic,
  isWrappable,
  latest,
  mapArray,
  markRaw,
  markSnapshotScope,
  merge3 as merge,
  mergeSources,
  mergeView,
  omit,
  omitView,
  onCleanup,
  onFlush,
  onSettled,
  peekNextChildId,
  reconcile,
  refresh,
  releaseSnapshotScope,
  repeat,
  resetErrorHalt,
  resolve,
  resolvedTable,
  runAsSolidCopy,
  runRefCallback,
  runWithOwner,
  setConsoleFooter,
  setContext,
  setReadWatch,
  setSignalIdentities,
  setSnapshotCapture,
  setSwapHook,
  setWriteHook,
  signalName,
  snapshot,
  sourceGet,
  sourceHas,
  sourceKeys,
  sourceOwners,
  storeHasFamily,
  storeHasOptimisticFamily,
  storeIsShallow,
  storeName,
  storePath,
  strictReadTracked,
  until,
  untrack,
  verdict,
  viewOf
};
