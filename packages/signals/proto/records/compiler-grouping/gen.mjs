// Generates bench sources: K attribute bindings on one row template.
// pattern "distinct": binding j reads the row's own signal j.
// pattern "shared": every binding reads the one selection signal.
import { writeFileSync } from "fs";
export function source(K, pattern) {
  const tds = [];
  const attrs = j => pattern === "distinct" ? `r.s[${j}][0]()` : `sel() === r.i ? "on${j}" : "off"`;
  // spread bindings over the tr and its cells (one template root, as a real row)
  let trAttrs = "", cells = "";
  for (let j = 0; j < K; j++) {
    if (j % 2 === 0) trAttrs += ` data-a${j}={${attrs(j)}}`;
    else cells += `<td title={${attrs(j)}}>c</td>`;
  }
  if (pattern === "jsfb") { trAttrs = ` class={sel() === r.i ? "danger" : ""}`; cells = `<td class="col-md-1" textContent={r.i}/><td class="col-md-4"><a textContent={r.s[0][0]()}/></td><td class="col-md-1"><a><span class="remove" aria-hidden="true"/></a></td><td class="col-md-6"/>`; }
  return `
import { render, For } from "@solidjs/web";
import { createSignal, flush, getOwner } from "solid-js";
const K = ${K};
let dispose, data, setSel;
window.bench = {
  mount(N) {
    const [sel, s] = createSignal(-1); setSel = s;
    data = Array.from({ length: N }, (_, i) => ({ i, s: Array.from({ length: K }, () => createSignal(0)) }));
    const el = document.getElementById("app");
    dispose = render(() => { window.__root = getOwner(); return <table><tbody><For each={data}>{r => <tr${trAttrs}>${cells}</tr>}</For></tbody></table>; }, el);
    flush();
  },
  unmount() { dispose(); dispose = null; flush(); },
  one(v) { for (const r of data) r.s[0][1](v); flush(); },
  all(v) { for (const r of data) for (const x of r.s) x[1](v); flush(); },
  select(i) { setSel(i); flush(); },
  links() {
    let nodes = 0, links = 0, effects = 0;
    const walk = o => { for (let c = o._firstChild; c; c = c._nextSibling) { nodes++; if (c._effectFn) effects++; for (let d = c._deps; d; d = d._nextDep) links++; walk(c); } };
    walk(window.__root); return { nodes, links, effects };
  },
  check() { const tr = document.querySelector("tbody tr"); return tr.outerHTML.slice(0, 200); }
};`;
}
