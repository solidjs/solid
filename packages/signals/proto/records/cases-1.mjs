// Part 1 cases: one effect, holds owning speculative children.
import { E, test, step, note, mount, comp, held, events, drain, summary } from "./h.mjs";
const { signal, flush, answer, begin } = E;

test("own3: display write beside a hold's subtree", () => {
  const [x, setX] = signal(0, "x");
  const [label, setLabel] = signal("L1", "label");
  const s = mount(() => (x() ? comp("A") : label()));
  step("mount", s, "L1", { asks: "" });
  held(() => setX(1), "T");
  step("T: x=1", s, "L1", { asks: "A", events: "create A" });
  setLabel("L2");
  flush();
  step("label=L2", s, "L2", { asks: "A", events: "" });
  answer("A");
  step("A answers", s, "A", { asks: "", events: "" });
});

test("stale3: three display writes while the subtree waits", () => {
  const [x, setX] = signal(0, "x");
  const [label, setLabel] = signal("L1", "label");
  const s = mount(() => (x() ? comp("A") : label()));
  held(() => setX(1), "T");
  for (const l of ["L2", "L3", "L4"]) {
    setLabel(l);
    flush();
    step(`label=${l}`, s, l, { asks: "A", events: l === "L2" ? "create A" : "" });
  }
  answer("A");
  step("A answers", s, "A", { asks: "" });
});

test("conditional creation withdrawn by netting", () => {
  const [x, setX] = signal(0, "x");
  const s = mount(() => (x() ? comp("A") : "idle"));
  held(() => setX(1), "T");
  step("T: x=1", s, "idle", { asks: "A", events: "create A" });
  setX(0); // same key: joins T and nets
  flush();
  step("x=0 nets", s, "idle", { asks: "", events: "cleanup A" });
});

test("nested ownership: A owns B, both async", () => {
  const [x, setX] = signal(0, "x");
  const s = mount(() => (x() ? comp("A", { body: () => comp("B") }) : "idle"));
  held(() => setX(1), "T");
  step("T: x=1", s, "idle", { asks: "B,A", events: "create A,create B" });
  note("B asks first: its text effect is created inside A's body, before A's own text effect reads cA");
  answer("A");
  step("A answers", s, "idle", { asks: "B" });
  answer("B");
  step("B answers", s, "A", { asks: "" });
});

test("cleanup order: superseded speculative child, then the shown branch", () => {
  const [x, setX] = signal(0, "x");
  const s = mount(() => (x() ? comp("A" + x()) : "idle"));
  E.onCleanup; // (root has no cleanups)
  held(() => setX(1), "T1");
  step("x=1", s, "idle", { asks: "A1", events: "create A1" });
  held(() => setX(2), "T2");
  step("x=2 (same key, joins)", s, "idle", { asks: "A2", events: "create A2,cleanup A1" });
  answer("A2");
  step("A2 answers", s, "A2", { asks: "" });
  setX(0);
  flush();
  step("x=0 sync", s, "idle", { events: "cleanup A2" });
});

function asym(order, writes = 0) {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const [label, setLabel] = signal("L1", "label");
  const s = mount(() => (x() ? comp("A") : y() ? comp("B") : label()));
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  step("x=1, y=1", s, "L1", { asks: "A,B", events: "create A,create B" });
  for (let i = 0; i < writes; i++) {
    setLabel("L" + (i + 2));
    flush();
  }
  if (writes) step(`${writes} label writes`, s, "L" + (writes + 1), { asks: "A,B", events: "" });
  if (order === "AB") {
    answer("A");
    // sync after x=1,y=1 never creates B: T1's landing withdraws T2's record (P1)
    step("A answers: T2's record withdrawn, T2 lands y", s, "A", { asks: "", events: "cleanup B" });
  } else {
    answer("B");
    step("B answers", s, "B", { asks: "A", events: "" });
    answer("A");
    step("A answers", s, "A", { asks: "", events: "cleanup B" });
  }
}
test("asym pin, A first", () => asym("AB"));
test("asym pin, B first", () => asym("BA"));
test("asym pin, 50 display writes, A first", () => asym("AB", 50));
test("asym pin, 50 display writes, B first", () => asym("BA", 50));

function grouped(order) {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  const s = mount(() => [x() ? comp("A") : "a", y() ? comp("B") : "b"]);
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  step("x=1, y=1", s, "a|b", { asks: "A,B", events: "create A,create B" });
  const [p, q] = order === "AB" ? ["A", "B"] : ["B", "A"];
  answer(p);
  // the other hold's record read the landed signal: it re-runs in its world,
  // and the re-run recreates both children (sync's second run does too)
  step(`${p} answers: ${q}'s record rebased`, s, p === "A" ? "A|b" : "a|B", {
    asks: "A,B",
    events: `create A,create B,cleanup ${q}`
  });
  drain();
  step("drain", s, "A|B", { asks: "" });
}
function split(order) {
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  let e1, e2;
  E.render(() => {
    e1 = E.effect(() => (x() ? comp("A") : "a"), null, "p.title");
    e2 = E.effect(() => (y() ? comp("B") : "b"), null, "p.data");
  });
  const { show } = H;
  const s = () => `${show(e1.screen.value)}|${show(e2.screen.value)}`;
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  step("x=1, y=1", s, "a|b", { asks: "A,B", events: "create A,create B" });
  const [p, q] = order === "AB" ? ["A", "B"] : ["B", "A"];
  answer(p);
  step(`${p} answers`, s, p === "A" ? "A|b" : "a|B", { asks: q });
  answer(q);
  step(`${q} answers`, s, "A|B", { asks: "" });
}
import * as H from "./h.mjs";
test("grouped hidden children, A first", () => grouped("AB"));
test("grouped hidden children, B first", () => grouped("BA"));
test("split hidden children, A first", () => split("AB"));
test("split hidden children, B first", () => split("BA"));

test("tag: the retained execution keeps its closure identity", () => {
  const [x, setX] = signal(0, "x");
  const [label, setLabel] = signal("L1", "label");
  const tags = [];
  const s = mount(() => {
    const tag = {};
    tags.push(tag);
    return x() ? comp("A", { body: () => events.push("tag" + tags.length) }) : label();
  });
  held(() => setX(1), "T");
  step("x=1", s, "L1", { asks: "A", events: "create A,tag2" });
  setLabel("L2");
  flush();
  step("label=L2", s, "L2", { asks: "A" });
  answer("A");
  step("A answers", s, "A", { asks: "", events: "" });
  note(`runs of the effect body: ${tags.length} (sync would run 3: mount, x, label)`);
});

test("navigation: second click supersedes the first", () => {
  const [route, setRoute] = signal("home", "route");
  const s = mount(() => (route() === "home" ? "home" : comp(route())));
  held(() => setRoute("users"), "nav1");
  step("click users", s, "home", { asks: "users", events: "create users" });
  held(() => setRoute("posts"), "nav2");
  step("click posts", s, "home", { asks: "posts", events: "create posts,cleanup users" });
  answer("posts");
  step("posts answers", s, "posts", { asks: "" });
});

test("two holds: supersede one, withdraw other, dispose owner", () => {
  const [show, setShow] = signal(true, "show");
  const [x, setX] = signal(0, "x");
  const [y, setY] = signal(0, "y");
  let inner;
  const s = mount(() => {
    if (!show()) return "off";
    inner = E.effect(() => (x() ? comp("A" + x()) : y() ? comp("B") : "idle"), null, "inner");
    return { e: inner };
  });
  step("mount", s, "idle");
  held(() => setX(1), "T1");
  held(() => setY(1), "T2");
  step("x=1,y=1", s, "idle", { asks: "A1,B", events: "create A1,create B" });
  held(() => setX(2), "T1b");
  step("x=2 supersedes T1's child", s, "idle", { asks: "B,A2", events: "create A2,cleanup A1" });
  setY(0);
  flush();
  step("y=0 nets T2", s, "idle", { asks: "A2", events: "cleanup B" });
  setShow(false);
  flush();
  step("owner disposed", s, "off", { asks: "", events: "cleanup A2" });
});

function scaleSameKey(n) {
  const [x, setX] = signal(0, "x");
  const s = mount(() => (x() ? comp("A" + x()) : "idle"));
  for (let i = 1; i <= n; i++) held(() => setX(i), "T" + i);
  events.length = 0;
  step(`${n} same-key writes`, s, "idle", { asks: "A" + n });
  answer("A" + n);
  step("answer", s, "A" + n, { asks: "" });
}
function scaleIndependent(n) {
  const sigs = Array.from({ length: n }, (_, i) => signal(0, "s" + i));
  const s = mount(() => sigs.map(([g], i) => (g() ? comp("A" + i) : "-")).filter(v => v !== "-"));
  for (let i = 0; i < n; i++) held(() => sigs[i][1](1), "T" + i);
  const created = events.length;
  events.length = 0;
  step(`${n} independent holds`, s, "", {});
  const answers = drain();
  const made = events.filter(e => e.startsWith("create")).length;
  events.length = 0;
  step("drain", s, Array.from({ length: n }, (_, i) => "A" + i).join("|"), { asks: "" });
  note(`children created while outstanding ${created}, answers needed ${answers}, children created while landing ${made}`);
}
// K independent holds over one pure effect whose inputs are async memos
function scalePure(n) {
  const sigs = Array.from({ length: n }, (_, i) => signal(0, "s" + i));
  const ms = sigs.map(([g], i) => E.memo(() => (g() ? E.ask("m" + i) : 0), "m" + i));
  const s = mount(() => ms.reduce((a, m) => a + m(), 0));
  for (let i = 0; i < n; i++) held(() => sigs[i][1](1), "T" + i);
  step(`${n} independent holds`, s, "0", {});
  for (let i = 0; i < n; i++) E.answer("m" + i, 1);
  step("all answer", s, String(n), { asks: "" });
}
test("scaling: 40 independent holds, pure effect over async memos", () => scalePure(40));
test("scaling: 400 independent holds, pure effect over async memos", () => scalePure(400));
test("scaling: 400 same-key writes (supersession)", () => scaleSameKey(400));
test("scaling: 20 independent holds, one owning effect", () => scaleIndependent(20));
test("scaling: 40 independent holds, one owning effect", () => scaleIndependent(40));
summary();
