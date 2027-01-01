import { setup, tick } from "./h.mjs";
const t = setup({ trace: true });
const which = process.argv[2];
if (which === "8") {
  const [items, setItems] = t.createSignal(["a", "b"], "items");
  let setMore;
  t.createRoot(() => {
    const [more, sm] = t.createOptimistic([], "more"); setMore = sm;
    const save = t.createMemo(() => t.ask("s" + items().join("")), "save");
    t.slot(t.mapList(() => [...more(), ...items()], (x, i) => t.text(() => `${i()}:${x} `), x => x, "for"));
    t.show(() => save());
  });
  await t.answer();
  console.log("-- write"); await t.step(() => setItems(["b", "a"])); console.log(t.screen());
  console.log("-- guess"); const end = t.hold(() => setMore(["x"])); await tick(); console.log(t.screen());
  console.log("-- answer"); await t.answer(); console.log(t.screen());
}
if (which === "5") {
  const [item, setItem] = t.createSignal("a", "item");
  let setPage;
  t.createRoot(() => {
    const [page, sp] = t.createOptimistic(1, "page"); setPage = sp;
    t.slot(t.keyed(page, p => {
      const inner = t.keyed(item, i => ({ d: t.Detail(i), render() { return `item ${i} ${this.d.render()}`; } }), "item-show" + p);
      const o = { v: null, render: () => `page ${p} ${o.v ? o.v.render() : ""}` };
      t.createEffect(() => inner(), v => (o.v = v));
      return o;
    }, "page-show"));
  });
  await t.answer(); console.log(t.screen());
  console.log("-- guess"); const end = t.hold(() => setPage(2)); await tick(); console.log(t.screen(), t.open());
  console.log("-- write"); await t.step(() => setItem("b")); console.log(t.screen(), t.open());
  console.log("-- answer"); await t.answer(); console.log(t.screen(), t.open());
}
if (which === "6") {
  const [q, setQ] = t.createSignal(0, "q"), [saved, setSaved] = t.createSignal(1, "saved");
  let setG;
  t.createRoot(() => {
    const [g, sg] = t.createOptimistic(null, "guess"); setG = sg;
    const key = () => g() ?? saved();
    const a = t.createMemo(() => t.ask("a" + q()), "a"), b = t.createMemo(() => t.ask("b" + q()), "b");
    const Piece = k => t.text(() => `${k} ${k === 1 ? a() : b()}`);
    t.slot(t.createMemo(() => { const k = key(); return t.isPending(k === 1 ? b : () => 0) ? "checking" : t.untrack(() => Piece(k)); }, "hole"));
  });
  await t.answer(); console.log(t.screen());
  console.log("-- write"); try { await t.step(() => { setQ(1); setSaved(2); }); } catch (e) { console.log(e.stack.split("\n").slice(0, 8).join("\n")); }
  console.log(t.screen());
}
