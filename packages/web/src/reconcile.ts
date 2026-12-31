// @ts-nocheck
import { diffLists } from "../../signals/src/list-diff.js";
import { $$SLOT, $$INDEX } from "./constants.js";

export default function reconcileArrays(
  parentNode: Node,
  a: Node[],
  b: Node[],
  marker?: Node | null
): void;
export default function reconcileArrays(parentNode: any, a: any[], b: any[], marker?: any) {
  const left = [],
    fresh = [];
  if (a.length) {
    diffLists(a, b, left, fresh);
    if (!left.length && !fresh.length) return;
  }
  // Connected nodes move with `moveBefore()` where the browser has it: the
  // node stays connected, so focus and other node state survive (#3997). New
  // nodes are not connected and take `insertBefore()`. It throws for a
  // detached parent, hence the parent check.
  const mv = parentNode.moveBefore && parentNode.isConnected;
  // A markerless hole retags with its parent, so a tag from another slot never sticks.
  const slot = marker || parentNode;
  const insert = (n, ref) => {
    mv && n.isConnected ? parentNode.moveBefore(n, ref) : parentNode.insertBefore(n, ref);
    if (marker || n[$$SLOT]) n[$$SLOT] = slot;
  };
  // First mount: skip the setup below, which cost spa-navigation mounts ~8%.
  if (!a.length) {
    for (const n of b) insert(n, marker);
    return;
  }
  // Ownership: an unclaimed node (no `$$SLOT`) is fair game; a tagged node
  // belongs only to the slot whose marker matches. `a[]` can name a node that
  // user code moved out of this parent (or into another slot of it); every
  // anchor read and removal below checks before touching one.
  const isLive = n => n && n.parentNode === parentNode && (!(n = n[$$SLOT]) || n === slot);
  // If `a`'s tail has migrated to another slot — same parent or otherwise —
  // its `nextSibling` points into a region we don't own, so fall back to
  // `marker`. `marker || null` keeps non-multi (root-mode) callers happy.
  let n = a[a.length - 1];
  let after = isLive(n) ? n.nextSibling : marker || null;
  if (left.length) {
    // A moved node carries the index it now has in `b`; the others leave before anything is placed.
    for (const k of fresh) b[k][$$INDEX] = k;
    for (const k of left) b[(n = a[k])[$$INDEX]] === n || (isLive(n) && n.remove());
    // A node about to be placed is no anchor.
    while (after && b[after[$$INDEX]] === after) after = after.nextSibling;
    // `after` can be a list node user code moved past the tail, removed just now.
    if (after && after.parentNode !== parentNode) after = marker || null;
  }
  // `r`: the next row that stays in place and is still ours; `q`: the first `fresh` entry past it.
  let r = 0,
    q = 0;
  for (const k of fresh) {
    if (r <= k)
      for (r = k; fresh[q] === r || (r < b.length && !isLive(b[r])); r++) fresh[q] === r && q++;
    insert(b[k], b[r] || after);
  }
}
