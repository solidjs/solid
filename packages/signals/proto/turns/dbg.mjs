import { setup, tick } from "./h.mjs";
const t = setup({ trace: true });
let server = [{ id: 1, done: false }, { id: 2, done: false }];
const fields = new Map(); let source;
const field = (id, name) => { const k = id + "." + name; if (!fields.has(k)) fields.set(k, t.createOptimistic(() => source().find(x => x.id === id)?.[name], k)); return fields.get(k); };
t.createRoot(() => {
  source = t.createMemo(() => t.ask("todos", undefined).then(() => server.map(x => ({ ...x }))), "source");
  t.show(() => `${field(2, "done")[0]()} ${field(2, "saving")[0]()}`);
});
await t.answer(); console.log(t.screen());
const toggle = t.action(function* (id) { field(id, "done")[1](true); field(id, "saving")[1](true); yield t.ask("save" + id).then(() => { server[1].error = true; }); t.refresh(source); });
toggle(2); await tick(); console.log(t.screen());
console.log("-- save"); await t.answer("save2"); console.log(t.screen(), t.open());
console.log("-- todos"); await t.answer("todos"); console.log(t.screen(), t.open());
