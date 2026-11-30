/**
 * @vitest-environment jsdom
 */
// Generated cases (seed 3289) that ended on a screen a fresh render of the
// final inputs does not show, or never ended. Each is pinned whole: the
// runner's laws find nothing, and the last screen is the fresh render's.
import { expect, test } from "vitest";
import { runScenario } from "./run.js";
import type { Scenario } from "./scenario.js";

const cases: { name: string; grammar: string; scenario: Scenario }[] = [
  {
    // plain #26705
    name: "a lane's unshown pass goes back to its frame: the root swaps to the error",
    grammar:
      "[s0=0 s1=1 m0=async(s0 !%4=2) m1=memo(m0 !%4=2) m2=memo(m1 !%4=1)] <Loading><Show when=latest(s0) fb><span fx[m0()]>m1() m2()</span><span>m2()</span><Loading><span>s1() isPending(m2)</span></Loading></Show></Loading> :: s0=1",
    scenario: {
      signals: [0, 1],
      memos: [
        { async: true, deps: [{ src: { k: "s", i: 0 }, how: "plain" }], poison: 2 },
        { async: false, deps: [{ src: { k: "m", i: 0 }, how: "plain" }], poison: 2 },
        { async: false, deps: [{ src: { k: "m", i: 1 }, how: "plain" }], poison: 1 }
      ],
      tree: {
        t: "loading",
        child: {
          t: "show",
          when: { how: "latest", src: { k: "s", i: 0 } },
          child: {
            t: "group",
            kids: [
              {
                t: "leaf",
                text: [
                  { how: "plain", src: { k: "m", i: 1 } },
                  { how: "plain", src: { k: "m", i: 2 } }
                ],
                attrs: [{ how: "plain", src: { k: "m", i: 0 } }],
                grouped: true
              },
              {
                t: "leaf",
                text: [{ how: "plain", src: { k: "m", i: 2 } }],
                attrs: [],
                grouped: false
              },
              {
                t: "loading",
                child: {
                  t: "leaf",
                  text: [
                    { how: "plain", src: { k: "s", i: 1 } },
                    { how: "pending", src: { k: "m", i: 2 } }
                  ],
                  attrs: [],
                  grouped: false
                }
              }
            ]
          },
          fallback: true
        }
      },
      steps: [{ t: "write", s: 0, v: 1 }]
    }
  },
  {
    // plain #11146
    name: "a node that never had a value has none after a staged error commits",
    grammar:
      "[s0=1 m0=memo(s0+s0 !%4=3) m1=async(m0+m0) m2=async(s0+s0 !%4=0)] <Errored><Show when=m2()><span>latest(m1)</span></Show></Errored> :: S6 S3 S0 m s0=3 t s0=2 s0=2",
    scenario: {
      signals: [1],
      memos: [
        {
          async: false,
          deps: [
            { src: { k: "s", i: 0 }, how: "plain" },
            { src: { k: "s", i: 0 }, how: "plain" }
          ],
          poison: 3
        },
        {
          async: true,
          deps: [
            { src: { k: "m", i: 0 }, how: "plain" },
            { src: { k: "m", i: 0 }, how: "plain" }
          ],
          poison: null
        },
        {
          async: true,
          deps: [
            { src: { k: "s", i: 0 }, how: "plain" },
            { src: { k: "s", i: 0 }, how: "plain" }
          ],
          poison: 0
        }
      ],
      tree: {
        t: "errored",
        child: {
          t: "show",
          when: { how: "plain", src: { k: "m", i: 2 } },
          child: {
            t: "leaf",
            text: [{ how: "latest", src: { k: "m", i: 1 } }],
            attrs: [],
            grouped: true
          },
          fallback: false
        }
      },
      steps: [
        { t: "settle", pick: 6 },
        { t: "settle", pick: 3 },
        { t: "settle", pick: 0 },
        { t: "micro" },
        { t: "write", s: 0, v: 3 },
        { t: "task" },
        { t: "write", s: 0, v: 2 },
        { t: "write", s: 0, v: 2 }
      ]
    }
  },
  {
    // opt #9180
    name: "a derivation whose error a re-ask set aside re-derives when the re-ask lands unchanged",
    grammar:
      "[s0=3 m0=opt:async(s0+s0) m1=memo(m0 !%4=0)] <span split[m1()]>m0() m1()</span> :: S0 t S0 t S0 t S0 t S0 t s0=3 G(m0=1) t S1 S7 s0=0 S1 m s0=3 s0=3 S1",
    scenario: {
      signals: [3],
      memos: [
        {
          async: true,
          deps: [
            { src: { k: "s", i: 0 }, how: "plain" },
            { src: { k: "s", i: 0 }, how: "plain" }
          ],
          poison: null,
          optimistic: true
        },
        { async: false, deps: [{ src: { k: "m", i: 0 }, how: "plain" }], poison: 0 }
      ],
      tree: {
        t: "leaf",
        text: [
          { how: "plain", src: { k: "m", i: 0 } },
          { how: "plain", src: { k: "m", i: 1 } }
        ],
        attrs: [{ how: "plain", src: { k: "m", i: 1 } }],
        grouped: false
      },
      steps: [
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "write", s: 0, v: 3 },
        { t: "guess", o: { k: "m", i: 0 }, v: 1 },
        { t: "task" },
        { t: "settle", pick: 1 },
        { t: "settle", pick: 7 },
        { t: "write", s: 0, v: 0 },
        { t: "settle", pick: 1 },
        { t: "micro" },
        { t: "write", s: 0, v: 3 },
        { t: "write", s: 0, v: 3 },
        { t: "settle", pick: 1 }
      ],
      optimistic: []
    }
  },
  {
    // opt #34607
    name: "a pass that stood in for its frame's is owed again when the lane ends unshown",
    grammar:
      "[s0=3 s1=1 m0=opt:memo(s0+latest(s1))] <Errored><span>m0() m0()</span><span split[isPending(m0)]>latest(s0)</span></Errored> :: S0 t S0 t S0 t s1=0 A(guess m0=2 | after s0=1)",
    scenario: {
      signals: [3, 1],
      memos: [
        {
          async: false,
          deps: [
            { src: { k: "s", i: 0 }, how: "plain" },
            { src: { k: "s", i: 1 }, how: "latest" }
          ],
          poison: null,
          optimistic: true
        }
      ],
      tree: {
        t: "errored",
        child: {
          t: "group",
          kids: [
            {
              t: "leaf",
              text: [
                { how: "plain", src: { k: "m", i: 0 } },
                { how: "plain", src: { k: "m", i: 0 } }
              ],
              attrs: [],
              grouped: true
            },
            {
              t: "leaf",
              text: [{ how: "latest", src: { k: "s", i: 0 } }],
              attrs: [{ how: "pending", src: { k: "m", i: 0 } }],
              grouped: false
            }
          ]
        }
      },
      steps: [
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "write", s: 1, v: 0 },
        {
          t: "action",
          before: [{ o: { k: "m", i: 0 }, v: 2 }],
          after: [{ s: 0, v: 1 }],
          refresh: [],
          sync: true
        }
      ],
      optimistic: []
    }
  },
  {
    // opt #15009
    name: "a fallback only a lane shows does not re-derive the output every round",
    grammar:
      "[opt:s0=2 s1=2 m0=memo(s1+s0 !%4=3) m1=opt:async(m0) m2=memo(latest(m1))] <Show when=m0() fb><span split[isPending(m0),s0()]>s1()</span></Show> :: S0 t S0 t S0 t S0 t S0 t S0 t S0 t A(guess s0=0 | after guess m1=1 | refresh m1) A(guess s0=0,guess s0=3) f s1=0 A(guess m1=2,s1=3 | after guess s0=1) R(m1)",
    scenario: {
      signals: [2, 2],
      memos: [
        {
          async: false,
          deps: [
            { src: { k: "s", i: 1 }, how: "plain" },
            { src: { k: "s", i: 0 }, how: "plain" }
          ],
          poison: 3
        },
        {
          async: true,
          deps: [{ src: { k: "m", i: 0 }, how: "plain" }],
          poison: null,
          optimistic: true
        },
        { async: false, deps: [{ src: { k: "m", i: 1 }, how: "latest" }], poison: null }
      ],
      tree: {
        t: "show",
        when: { how: "plain", src: { k: "m", i: 0 } },
        child: {
          t: "leaf",
          text: [{ how: "plain", src: { k: "s", i: 1 } }],
          attrs: [
            { how: "pending", src: { k: "m", i: 0 } },
            { how: "plain", src: { k: "s", i: 0 } }
          ],
          grouped: false
        },
        fallback: true
      },
      steps: [
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        {
          t: "action",
          before: [{ o: { k: "s", i: 0 }, v: 0 }],
          after: [{ o: { k: "m", i: 1 }, v: 1 }],
          refresh: [1]
        },
        {
          t: "action",
          before: [
            { o: { k: "s", i: 0 }, v: 0 },
            { o: { k: "s", i: 0 }, v: 3 }
          ],
          after: [],
          refresh: []
        },
        { t: "flush" },
        { t: "write", s: 1, v: 0 },
        {
          t: "action",
          before: [
            { o: { k: "m", i: 1 }, v: 2 },
            { s: 1, v: 3 }
          ],
          after: [{ o: { k: "s", i: 0 }, v: 1 }],
          refresh: []
        },
        { t: "refresh", m: 1 }
      ],
      optimistic: [0]
    }
  },
  {
    // opt #43766
    name: "a lane value declared the hold's is owed back to its reader when the lane replaces it",
    grammar:
      "[s0=3 m0=memo(latest(s0)+s0) m1=opt:async(m0+latest(m0) !%4=1) m2=async(s0+m1 !%4=1)] <span>m0() isPending(s0)</span><span></span><span>m2() isPending(s0)</span><span split[m1(),isPending(m0)]></span> :: S0 t S0 t S0 t S0 t S0 t S0 t S0 t s0=1 t A(guess m1=2,guess m1=1 | after guess m1=0) G(m1=1) s0=2 s0=2 A(guess m1=2 | after guess m1=0) t",
    scenario: {
      signals: [3],
      memos: [
        {
          async: false,
          deps: [
            { src: { k: "s", i: 0 }, how: "latest" },
            { src: { k: "s", i: 0 }, how: "plain" }
          ],
          poison: null
        },
        {
          async: true,
          deps: [
            { src: { k: "m", i: 0 }, how: "plain" },
            { src: { k: "m", i: 0 }, how: "latest" }
          ],
          poison: 1,
          optimistic: true
        },
        {
          async: true,
          deps: [
            { src: { k: "s", i: 0 }, how: "plain" },
            { src: { k: "m", i: 1 }, how: "plain" }
          ],
          poison: 1
        }
      ],
      tree: {
        t: "group",
        kids: [
          {
            t: "leaf",
            text: [
              { how: "plain", src: { k: "m", i: 0 } },
              { how: "pending", src: { k: "s", i: 0 } }
            ],
            attrs: [],
            grouped: false
          },
          {
            t: "group",
            kids: [
              { t: "group", kids: [{ t: "leaf", text: [], attrs: [], grouped: true }] },
              {
                t: "leaf",
                text: [
                  { how: "plain", src: { k: "m", i: 2 } },
                  { how: "pending", src: { k: "s", i: 0 } }
                ],
                attrs: [],
                grouped: false
              }
            ]
          },
          {
            t: "leaf",
            text: [],
            attrs: [
              { how: "plain", src: { k: "m", i: 1 } },
              { how: "pending", src: { k: "m", i: 0 } }
            ],
            grouped: false
          }
        ]
      },
      steps: [
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "write", s: 0, v: 1 },
        { t: "task" },
        {
          t: "action",
          before: [
            { o: { k: "m", i: 1 }, v: 2 },
            { o: { k: "m", i: 1 }, v: 1 }
          ],
          after: [{ o: { k: "m", i: 1 }, v: 0 }],
          refresh: []
        },
        { t: "guess", o: { k: "m", i: 1 }, v: 1 },
        { t: "write", s: 0, v: 2 },
        { t: "write", s: 0, v: 2 },
        {
          t: "action",
          before: [{ o: { k: "m", i: 1 }, v: 2 }],
          after: [{ o: { k: "m", i: 1 }, v: 0 }],
          refresh: []
        },
        { t: "task" }
      ],
      optimistic: []
    }
  },
  {
    // opt #47371
    name: "a guess is never committed as its memo's truth by a refresh inside the action",
    grammar:
      "[opt:s0=2 m0=memo(latest(s0)+s0 !%4=3) m1=opt:memo(s0)] <span split[isPending(s0)]>m0() latest(m1)</span> :: S0 t S0 t S0 t S0 t S0 t A(guess m1=1 | after guess m1=2) S0 m A(guess s0=2 | after guess m1=0 | refresh m1)",
    scenario: {
      signals: [2],
      memos: [
        {
          async: false,
          deps: [
            { src: { k: "s", i: 0 }, how: "latest" },
            { src: { k: "s", i: 0 }, how: "plain" }
          ],
          poison: 3
        },
        {
          async: false,
          deps: [{ src: { k: "s", i: 0 }, how: "plain" }],
          poison: null,
          optimistic: true
        }
      ],
      tree: {
        t: "leaf",
        text: [
          { how: "plain", src: { k: "m", i: 0 } },
          { how: "latest", src: { k: "m", i: 1 } }
        ],
        attrs: [{ how: "pending", src: { k: "s", i: 0 } }],
        grouped: false
      },
      steps: [
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        { t: "settle", pick: 0 },
        { t: "task" },
        {
          t: "action",
          before: [{ o: { k: "m", i: 1 }, v: 1 }],
          after: [{ o: { k: "m", i: 1 }, v: 2 }],
          refresh: [],
          sync: true
        },
        { t: "settle", pick: 0 },
        { t: "micro" },
        {
          t: "action",
          before: [{ o: { k: "s", i: 0 }, v: 2 }],
          after: [{ o: { k: "m", i: 1 }, v: 0 }],
          refresh: [1]
        }
      ],
      optimistic: [0]
    }
  }
];

for (const c of cases)
  test(c.name, async () => {
    const r = await runScenario(c.scenario);
    expect(r.findings.map(f => `${f.law}: ${f.detail}`)).toEqual([]);
  });
