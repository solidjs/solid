// Ryan's additions (12-19 16:21Z).
import { E, test, step, note, mount, mountMany, comp, held, events, fetchMemo, reply, summary } from "./h.mjs";
const { signal, memo, flush, isPending, begin, onCleanup } = E;

// 1. A memo whose initial plain read decides whether it then probes the same
// signal, in both directions, starting from either posture.
function condProbe(dir, x0) {
  const [x, setX] = signal(x0, "x");
  const [k, setK] = signal(0, "k");
  const m = memo(() => {
    const v = x();
    if (dir === "probe-when-on") return `${k()}:${v ? "on/" + isPending(x) : "off"}`;
    return `${k()}:${v ? "on" : "off/" + isPending(x)}`;
  }, "m");
  const s = mountMany({ m: () => m(), k: () => k(), pend: () => String(isPending(x)) });
  const label = (kk, xv, p) => `${kk}:${xv ? (dir === "probe-when-on" ? `on/${p}` : "on") : dir === "probe-when-on" ? "off" : `off/${p}`}`;
  const probesAtMount = dir === "probe-when-on" ? !!x0 : !x0;
  step(`mount (probes: ${probesAtMount})`, s, `m ${label(0, x0, false)} | k 0 | pend false`);
  const A = begin("A");
  A.run(() => setX(x0 ? 0 : 1));
  // probing: the display seat reads x as the screen (D-25); not probing: the memo is A's work (D-1)
  step("A: x flips (held, open)", s, `m ${label(0, x0, true)} | k 0 | pend true`);
  setK(1);
  flush();
  if (probesAtMount) step("k=1: the pair agrees on the screen, k breaks free", s, `m ${label(1, x0, true)} | k 1 | pend true`);
  else step("k=1: the memo is A's pending value, k joins A (D-9, D-10)", s, `m ${label(0, x0, true)} | k 0 | pend true`);
  note(`restarts ${E.stats.restarts}, merges ${E.stats.merges}, frame questions ${E.stats.landing.memoRederive}`);
  A.end();
  step("A lands", s, `m ${label(1, x0 ? 0 : 1, false)} | k 1 | pend false`);
}
test("conditional probe, probes when on, starts probing", () => condProbe("probe-when-on", 1));
test("conditional probe, probes when on, starts not probing", () => condProbe("probe-when-on", 0));
test("conditional probe, probes when off, starts probing", () => condProbe("probe-when-off", 0));
test("conditional probe, probes when off, starts not probing", () => condProbe("probe-when-off", 1));

// 2. child creation and cleanup before a restart (S-50's posture flip, the
// child made before the plain read that flips it)
function restartChild(order) {
  const [x, setX] = signal(0, "x");
  const [k, setK] = signal(0, "k");
  const [probe, setProbe] = signal(1, "probe");
  let n = 0;
  const m = memo(() => {
    const id = ++n;
    const c = memo(() => `c${id}`, `c${id}`);
    events.push(`create c${id}`);
    onCleanup(() => events.push(`cleanup c${id}`));
    const kk = k();
    if (order === "probe-first") return `${c()} ${1 + kk + (probe() ? +isPending(x) : 0) + x()}`;
    return `${c()} ${1 + kk + x() + (probe() ? +isPending(x) : 0)}`;
  }, "m");
  const s = mountMany({ m: () => m(), k: () => k() });
  const A = begin("A");
  A.run(() => setX(1));
  events.length = 0;
  setProbe(0);
  setK(1);
  flush();
  step("flip: the aborted attempt's child is disposed before the retry", s, undefined, {
    events: "create c3,cleanup c3,create c4"
  });
  note("c2 (the shown value's child) is kept as a zombie until A commits; c3 was the aborted attempt's");
  note(`restarts ${E.stats.restarts}`);
  A.end();
  step("A lands: no re-derive, the joined run commits", s, "m c4 3 | k 1", { events: "cleanup c2" });
}
test("child created and cleaned before a restart, probe read first", () => restartChild("probe-first"));
test("child created and cleaned before a restart, plain read first", () => restartChild("plain-first"));

// 3. #4491 memo form (the discarded-execution scheduling regression: r:5)
function r4491(at) {
  const [s, setS] = signal(1, "s");
  const [on, setOn] = signal(at === "before", "on");
  const log = [];
  const frames = [];
  const m0 = memo(() => E.latest(s) + s(), "m0");
  const m1 = memo(() => {
    const v = m0();
    return E.ask(`m1:${v}`);
  }, "m1");
  E.render(() => {
    if (at !== "during") E.effect(() => `s:${s()}`, v => log.push(v), "S");
    E.effect(() => (on() ? `r:${m1()}` : "r:off"), v => log.push(v), "r");
  });
  const cut = label => {
    frames.push(log.splice(0).sort().join(" ") || "-");
    if (label) frames.push(label);
  };
  const tickAll = () => {
    while (E.openAsks.length) {
      reply(E.openAsks[0].key);
      cut();
    }
  };
  tickAll();
  cut();
  setS(2);
  flush();
  cut("--reask");
  if (at === "during" || at === "duringWrite") {
    setOn(true);
    flush();
    cut("--mounted");
  }
  if (at !== "during") {
    setS(3);
    flush();
    cut("--plain write");
  }
  tickAll();
  if (at === "afterLanding") {
    setOn(true);
    flush();
    cut("--mounted");
  }
  const fr = frames.filter(f => f !== "-");
  return fr;
}
const main4491 = {
  during: ["r:off", "--reask", "--mounted", "r:4"],
  duringWrite: ["r:off s:1", "s:2", "--reask", "--mounted", "--plain write", "r:6 s:3"],
  before: ["r:2 s:1", "--reask", "--plain write", "r:4", "r:6 s:3"],
  afterLanding: ["r:off s:1", "s:2", "--reask", "s:3", "--plain write", "r:6", "--mounted"]
};
for (const at of Object.keys(main4491))
  test(`#4491 memo form, ${at}`, () => {
    const fr = r4491(at);
    const got = fr.join(" , ");
    const want = main4491[at].join(" , ");
    step(`frames (main pins: ${want})`, () => got, undefined);
    if (fr.some(f => f.includes("r:5"))) step("shows r:5", () => "r:5", "never");
    note(`asks ${E.stats.asks}, restarts ${E.stats.restarts}, parks ${E.stats.parks}, landing ${JSON.stringify(E.stats.landing)}`);
  });

// 4. continuous display writes with one permanently hanging independent request
test("hanging request under continuous display writes", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const [label, setLabel] = signal("L0", "label");
  const s = mountMany({ p: () => (x() ? comp("A") : y() ? comp("B") : label()), q: () => label() });
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  let maxRec = 0;
  for (let i = 1; i <= 300; i++) {
    setLabel("L" + i);
    flush();
    maxRec = Math.max(maxRec, E.recordCount(s.effects.p));
    if (i === 150) E.answer("B");
  }
  step("300 writes, B answered at 150, A hangs", s, "p B | q L300", { asks: "A" });
  note(`records on p: max ${maxRec}, now ${E.recordCount(s.effects.p)}; live records max ${E.stats.maxLiveRecords}; asks ${E.stats.asks}; supersede ${E.stats.supersede}; P1 withdrawals ${E.stats.withdrawP1}`);
  E.answer("A");
  step("A finally answers", s, "p A | q L300", { asks: "" });
});
test("hanging request under continuous display writes it shows (own3)", () => {
  const [x, setX] = signal(0, "x");
  const [label, setLabel] = signal("L0", "label");
  const s = mount(() => (x() ? comp("A") : label()));
  held(() => setX(1), "T");
  for (let i = 1; i <= 300; i++) {
    setLabel("L" + i);
    flush();
  }
  step("300 writes shown, A hangs", s, "L300", { asks: "A", events: "create A" });
  note(`live records max ${E.stats.maxLiveRecords}, record runs ${E.stats.execRuns.record}, screen runs ${E.stats.execRuns.screen}, frame-eval pure ${E.stats.frameEvalPure}`);
});
summary();
