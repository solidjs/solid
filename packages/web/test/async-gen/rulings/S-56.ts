import type { Ruling } from "./types.js";
import { s, m, plain, lat, leaf, loading, settle, flush, task } from "./_h.js";

/** `comments` is an optimistic async memo over `sel`, still loading. A guess
 * is written before its first answer. */
export default {
  id: "S-56",
  title:
    "A guess before the first answer is refused: there is no answer for it to be an edit of, and the fallback stays",
  rules: ["F-11", "D-22", "D-2"],
  status: "standing",
  pins: [
    "tests/createOptimistic.test.ts",
    "tests/uninitialized-visibility.test.ts",
    "tests/superseded-before-first-commit.test.ts"
  ],
  names: { s0: "sel", m0: "comments" },
  cases: [
    {
      scenario: {
        signals: [3],
        memos: [
          { async: true, deps: [{ src: s(0), how: "plain" }], poison: null, optimistic: true }
        ],
        tree: loading(leaf(plain(m(0)), lat(m(0)))),
        steps: [
          { t: "guess", o: m(0), v: 9 },
          flush, // 0,1 the guess, before any answer
          settle(),
          task // 2,3 the first answer lands
        ]
      },
      frames: [
        { after: "render", screen: "[L]", note: "first load" },
        {
          after: 1,
          screen: "—",
          note: "a guess is an edit of an answer, and `comments` has none yet: the write is refused (dev: `OPTIMISTIC_WRITE_BEFORE_LOAD`; production ignores it), a function-form setter is not run, and the fallback stays (ruled 2026-11-28, reversing 2026-11-07). The same for a derived optimistic store"
        },
        {
          after: 3,
          screen: "<span>vm0:4 lm0:4 </span>",
          note: "the first answer lands and shows"
        }
      ],
      allow: ["throw"],
      forbid: [
        {
          after: 1,
          screen: "<span>vm0:9 lm0:9 </span>",
          why: "the guess shown in place of the fallback, as the first value the node produced (the 2026-11-07 ruling, shipped in 2.0.0): `comments()` has no value there, and the optimistic store form already refused the same write"
        }
      ]
    }
  ]
} satisfies Ruling;
