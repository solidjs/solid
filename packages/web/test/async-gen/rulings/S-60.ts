import type { Ruling } from "./types.js";
import { s, m, plain, pend, leaf, scope, show, group, settle, flush, write, task } from "./_h.js";

/** Reversed 2026-12-23. The branch's load has no dependencies: before, it
 * escaped the hold only because one effect read it beside a verdict reader, and
 * one effect per hole held. How the compiler groups bindings decides nothing.
 *
 * #4544's shape in the grammar: `gate` (async over `session`) holds a
 * write to `session`; the write opens a branch (born held, D-27) whose one
 * effect reads `params` — `session()` beside `isPending(session)`, a
 * verdict reader that pass — and `load`, a dependency-free async memo the
 * branch owns: what the screen's `params` asks for. */
export default {
  id: "S-60",
  title:
    "A branch born into a hold holds it for the branch's own request, whatever else the effect that shows it reads",
  rules: ["F-2", "D-25"],
  status: "standing",
  issues: ["#4544"],
  pins: ["tests/verdict-memo-held-branch-4544.test.ts"],
  names: { s0: "session", m0: "gate", m1: "params", m2: "load", L: "[loading]" },
  cases: [
    {
      scenario: {
        signals: [0],
        memos: [
          { async: true, deps: [{ src: s(0), how: "plain" }], poison: null },
          {
            async: false,
            deps: [
              { src: s(0), how: "plain" },
              { src: s(0), how: "pending" }
            ],
            poison: null
          },
          { async: true, deps: [], poison: null }
        ],
        tree: group(
          leaf(plain(m(0))),
          show(plain(s(0)), scope(plain(m(1)), plain(m(2))), { owns: [1, 2] })
        ),
        steps: [settle(), task, write(0, 1), flush, settle(), task, settle(), task]
      },
      variants: [{ gate: "memo" }, { gate: "cond" }, { split: true }],
      frames: [
        { after: 1, screen: "<span>vm0:1 </span>", note: "primed; the branch is closed" },
        {
          after: 3,
          screen: "—",
          note: "`gate` holds the write; the branch opens in the hold's world, born held (D-27), and its one effect reads `params` — a verdict reader that pass (it probed `isPending(session)` beside `session()`, F-6) — and asks `load`"
        },
        {
          after: 5,
          screen: "—",
          note: "`gate` answers. The hold's frame has the branch in it, and the branch has nothing to show yet: the hold waits for `load` (F-2)"
        },
        {
          after: 7,
          screen: "<span>vm0:2 </span><span data-a0=vm1:2  data-a1=vm2:1 ></span>",
          note: "the load answers; the hold and its branch show in one frame"
        }
      ],
      forbid: [
        {
          after: 5,
          screen: "<span>vm0:2 </span>",
          why: "the hold landed without the branch it opened (F-2): a request that depends on nothing was taken for display-ahead work because a verdict reader is read in the same effect"
        }
      ]
    }
  ],
  prose:
    "Ruled 2026-12-23, reversing the row of 2026-11-10. The branch derives from the landing's answers and holds the hold for its own unanswered request. A branch whose request is asked by a display-ahead read alone is still the display's (F-6)."
} satisfies Ruling;
