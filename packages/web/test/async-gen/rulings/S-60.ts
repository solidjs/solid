import type { Ruling } from "./types.js";
import { s, m, plain, pend, leaf, scope, show, group, settle, flush, write, task } from "./_h.js";

/** #4544's shape in the grammar: `gate` (async over `session`) holds a
 * write to `session`; the write opens a branch whose one effect reads
 * `params` — `session()` beside `isPending(session)` — and `load`, a
 * dependency-free async memo the branch owns. */
export default {
  id: "S-60",
  title:
    "A branch a held write opens is that hold's work: a probe in what it reads changes neither what it reads nor when it shows",
  rules: ["D-2", "D-25"],
  status: "standing",
  issues: ["#4544"],
  pins: [
    "tests/verdict-memo-held-branch-4544.test.ts",
    "web/test/verdict-memo-held-branch-4544.spec.tsx"
  ],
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
          note: "`gate` holds the write; the branch opens in the hold's world, born held (D-2). Its effect reads `params` — the hold's `session`, whatever `params` probes beside it — and asks `load`"
        },
        {
          after: 5,
          screen: "—",
          note: "`gate` answers; the branch the write opened still waits on its `load`, and the write waits with it, as for any branch born in a hold (re-ruled 2026-11-28: the branch reads the new `session` like every reader in it, so there is no load asked for the old one to exempt)"
        },
        {
          after: 7,
          screen: "<span>vm0:2 </span><span data-a0=vm1:2  data-a1=vm2:1 ></span>",
          note: "the load answers; the write and the branch it opened show together"
        }
      ],
      forbid: [
        {
          after: 5,
          screen: "<span>vm0:2 </span>",
          why: "the write landed without the branch it opened — only when one effect read both `load` and a memo that probes; split into two effects, or without the probe, the same page waited"
        },
        {
          after: 7,
          screen: "<span>vm0:2 </span><span data-a0=vm1:1  data-a1=vm2:1 ></span>",
          why: "`params` read the screen's `session` inside the branch whose condition read the new one (#4544: two plain reads of `session` on one screen disagree)"
        }
      ]
    }
  ],
  prose:
    "The grammar's random cases reach this shape rarely (it emits neither `isPending` memo inputs nor owned branches); the JSX pins are `web/test/verdict-memo-held-branch-4544.spec.tsx`."
} satisfies Ruling;
