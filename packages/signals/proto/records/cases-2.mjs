// Parts 2 and 3: lanes, verdicts, D-25 posture, S-50/S-51/S-54/S-57.
import { E, test, step, note, mount, mountMany, comp, held, events, drain, fetchMemo, reply, summary } from "./h.mjs";
const { signal, optimistic, memo, flush, isPending, latest, begin } = E;
const b = v => (v ? "true" : "false");

function s50(order) {
  const [x, setX] = signal(0, "x");
  const [k, setK] = signal(0, "k");
  const [probe, setProbe] = signal(1, "probe");
  const m = memo(
    order === "probe-first"
      ? () => 1 + k() + (probe() ? +isPending(x) : 0) + x()
      : () => 1 + k() + x() + (probe() ? +isPending(x) : 0),
    "m"
  );
  const s = mountMany({ m: () => m(), k: () => k() });
  step("0 render", s, "m 1 | k 0");
  const A = begin("A");
  A.run(() => setX(1));
  step("1 setX(1) in an action", s, "m 2 | k 0");
  setProbe(0);
  setK(1);
  flush();
  step("2 setProbe(0); setK(1)", s, "m 2 | k 0");
  A.end();
  step("3 the action lands", s, "m 3 | k 1");
  note(`restarts ${E.stats.restarts} ${JSON.stringify(E.stats.restartsBy)}`);
}
test("S-50, probe read first", () => s50("probe-first"));
test("S-50, plain read first", () => s50("plain-first"));

function s51(order, answers) {
  const [id, setId] = signal(0, "id");
  let details, badge;
  const mk = {
    details: () => (details = fetchMemo("details", () => 1 + id())),
    badge: () => (badge = fetchMemo("badge", () => 1 + id() + +isPending(id)))
  };
  if (order === "details-first") mk.details(), mk.badge();
  else mk.badge(), mk.details();
  const s = mountMany({ id: () => id(), details: () => details(), pending: () => b(isPending(id)), badge: () => badge() });
  reply("details:1");
  reply("badge:1");
  step("0 primed", s, "id 0 | details 1 | pending false | badge 1", { asks: "" });
  setId(2);
  flush();
  step("1 setId(2)", s, "id 0 | details 1 | pending false | badge 1", {
    asks: order === "details-first" ? "details:3,badge:2" : "badge:3,badge:2,details:3"
  });
  for (const [key, want, asks] of answers) {
    reply(key);
    step(`${key} lands`, s, want, asks === undefined ? {} : { asks });
  }
  note(`asks ${E.stats.asks - 2}, parks ${E.stats.parks}, landing ${JSON.stringify(E.stats.landing)}`);
}
test("S-51, details declared first (rows 2-4)", () =>
  s51("details-first", [
    ["details:3", "id 0 | details 1 | pending false | badge 1", "badge:2"],
    ["badge:2", "id 0 | details 1 | pending true | badge 2", "badge:3"],
    ["badge:3", "id 2 | details 3 | pending false | badge 3", ""]
  ]));
test("S-51, details declared first, badge(2) before details(3)", () =>
  s51("details-first", [
    ["badge:2", "id 0 | details 1 | pending true | badge 2", "details:3"],
    ["details:3", "id 0 | details 1 | pending true | badge 2", "badge:3"],
    ["badge:3", "id 2 | details 3 | pending false | badge 3", ""]
  ]));
test("S-51, badge declared first: the frame's question asked at the write, adopted", () =>
  s51("badge-first", [
    ["details:3", "id 0 | details 1 | pending false | badge 1", "badge:3,badge:2"],
    ["badge:2", "id 0 | details 1 | pending true | badge 2", "badge:3"],
    ["badge:3", "id 2 | details 3 | pending false | badge 3", ""]
  ]));
test("S-51, badge declared first, frame answers first", () =>
  s51("badge-first", [
    ["badge:3", "id 0 | details 1 | pending false | badge 1", "badge:2,details:3"],
    ["details:3", "id 0 | details 1 | pending false | badge 1", "badge:2"],
    ["badge:2", "id 2 | details 3 | pending false | badge 3", ""]
  ]));

test("S-54", () => {
  const [a, setA] = optimistic(0, "a");
  const [bb, setB] = optimistic(0, "b");
  const left = fetchMemo("left", () => 1 + a());
  const right = fetchMemo("right", () => 1 + bb());
  const total = memo(() => 1 + left() + right(), "total");
  const s = mountMany({ left: () => left(), total: () => total(), pending: () => b(isPending(left)) });
  reply("left:1");
  reply("right:1");
  step("0 primed", s, "left 1 | total 3 | pending false");
  const A = begin("A");
  A.run(() => {
    setA(1);
    setB(1);
  });
  step("1 action: setA(1), setB(1)", s, "left 1 | total 3 | pending true", { asks: "left:2,right:2" });
  reply("left:2");
  step("2 left(2) lands", s, "left 1 | total 3 | pending true");
  reply("right:2");
  step("3 right(2) lands", s, "left 2 | total 5 | pending false");
  A.end();
  step("4 the action lands", s, "left 2 | total 5 | pending true", { asks: "left:1,right:1" });
  while (E.openAsks.length) reply(E.openAsks[0].key);
  step("refetches answer", s, "left 1 | total 3 | pending false");
});

test("S-57 case 1", () => {
  const [ordinary, setOrdinary] = signal(0, "ordinary");
  const [view, setView] = optimistic(1, "view");
  const label = fetchMemo("label", () => 1 + view() + ordinary());
  const s = mountMany({ view: () => view(), ordinary: () => ordinary(), label: () => label() });
  reply("label:2");
  step("0 primed", s, "view 1 | ordinary 0 | label 2");
  const A = begin("A");
  A.run(() => setView(5));
  step("1 action: setView(5)", s, "view 1 | ordinary 0 | label 2", { asks: "label:6" });
  setOrdinary(10);
  flush();
  step("2 setOrdinary(10)", s, "view 1 | ordinary 0 | label 2", { asks: "label:16" });
  reply("label:16");
  step("3 label(16) lands", s, "view 5 | ordinary 10 | label 16", { asks: "" });
  A.end();
  step("5 the action lands: the guess reverts as A's write", s, "view 5 | ordinary 10 | label 16", { asks: "label:12" });
  reply("label:12");
  step("revert's question answers", s, "view 1 | ordinary 10 | label 12");
});

test("S-57 case ′", () => {
  const [ordinary, setOrdinary] = signal(0, "ordinary");
  const [view, setView] = optimistic(1, "view");
  const label = memo(() => 1 + view() + ordinary(), "label");
  const s = mountMany({ view: () => view(), ordinary: () => ordinary(), label: () => label() });
  step("0 render", s, "view 1 | ordinary 0 | label 2");
  const A = begin("A");
  A.run(() => setView(11));
  step("1 action: setView(11)", s, "view 11 | ordinary 0 | label 12");
  const B = begin("B");
  B.run(() => setOrdinary(2));
  step("2 action: setOrdinary(2)", s, "view 11 | ordinary 0 | label 12");
  B.end();
  step("3 B lands", s, "view 11 | ordinary 2 | label 14");
  A.end();
  step("4 A lands", s, "view 1 | ordinary 2 | label 4");
});

function s57own(form) {
  const [ordinary, setOrdinary] = signal(0, "ordinary");
  const [view, setView] = optimistic(1, "view");
  const body = () => (view() > 1 ? comp("V" + view()) : "o" + ordinary());
  let s;
  if (form === "memo") {
    const shown = memo(body, "show");
    s = mount(() => shown());
  } else s = mount(body);
  step("0 render", s, "o0");
  const A = begin("A");
  A.run(() => setView(5));
  step("1 action: setView(5)", s, "o0", { asks: "V5", events: "create V5" });
  setOrdinary(10);
  flush();
  if (form === "memo") {
    // the memo's one pending value is the lane's: the write is held on it (S-57, D-9)
    step("2 setOrdinary(10): held with the lane", s, "o0", { asks: "V5" });
  } else {
    // the effect keeps the lane's record and re-runs on the screen (D-3)
    step("2 setOrdinary(10): shows", s, "o10", { asks: "V5" });
  }
  E.answer("V5");
  step("3 V5 answers: the lane reveals", s, "V5", { asks: "" });
  A.end();
  step("4 A lands: the guess reverts", s, "o10", { events: "cleanup V5" });
  note(`records max/effect ${E.stats.maxRecordsPerEffect}, merges ${E.stats.merges}`);
}
test("S-57 with ownership, Show memo", () => s57own("memo"));
test("S-57 with ownership, render effect", () => s57own("effect"));

test("optimistic write over a hold (D-33)", () => {
  const [n, setN] = optimistic(0, "n");
  const d = fetchMemo("d", () => n());
  const s = mountMany({ n: () => n(), d: () => d() });
  reply("d:0");
  setN(1);
  flush();
  step("plain write held on d(1)", s, "n 0 | d 0", { asks: "d:1" });
  const A = begin("A");
  A.run(() => setN(2));
  step("guess over the held slot", s, "n 0 | d 0");
  const seen = [];
  const tick = label => {
    seen.push(s());
    step(label, s);
  };
  while (E.openAsks.length) {
    reply(E.openAsks[0].key);
    tick("answer");
  }
  A.end();
  tick("A ends");
  while (E.openAsks.length) {
    reply(E.openAsks[0].key);
    tick("answer");
  }
  const torn = seen.filter(x => {
    const [, nv, dv] = x.match(/n (\S+) \| d (\S+)/);
    return nv !== dv;
  });
  if (torn.length) step(`TORN ${torn.join(" ; ")}`, () => "x", "y");
  step("end", s, "n 1 | d 1");
});

test("shared verdict readers reveal together; sync write beside them", () => {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const d = fetchMemo("d", () => x());
  const pm = memo(() => "m" + b(isPending(x)), "pm");
  const s = mountMany({ d: () => d(), p1: () => b(isPending(x)), p2: () => `${b(isPending(x))}/${y()}`, pm: () => pm() });
  reply("d:0");
  held(() => setX(1), "T");
  step("T: x=1", s, "d 0 | p1 true | p2 true/0 | pm mtrue", { asks: "d:1" });
  setY(1);
  flush();
  step("y=1 beside the verdict", s, "d 0 | p1 true | p2 true/1 | pm mtrue");
  reply("d:1");
  step("T lands", s, "d 1 | p1 false | p2 false/1 | pm mfalse");
});

function twoHoldsLane(order) {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const [view, setView] = optimistic("v1", "view");
  const s = mount(() => (x() ? comp("A") : y() ? comp("B") : view()));
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  const G = begin("G");
  G.run(() => setView("v2"));
  step("x=1, y=1, guess view", s, "v2", { asks: "A,B" });
  note(`records on the effect: ${E.recordCount(s.effect || { records: new Map() })}, max ${E.stats.maxRecordsPerEffect}`);
  for (const k of order) {
    E.answer(k);
    step(`${k} answers`, s, k, {});
  }
  G.end();
  step("G ends", s, "A");
}
test("two holds and a lane on one effect, A first", () => twoHoldsLane(["A"]));
test("two holds and a lane on one effect, B first", () => twoHoldsLane(["B", "A"]));
summary();
