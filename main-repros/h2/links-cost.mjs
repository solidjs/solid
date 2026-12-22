import { C, H, Node, put, run, flush, adopt, see, stat, opt } from "./places.mjs";
const orders = { same: (n, p) => i => i, reversed: (n, p) => i => p ? n - 1 - i : i, shuffled: (n, p) => i => p ? (i * 7919 + 13) % n : i, "re-read each": null, "sync only": (n) => i => i };
for (const scan of [false, true]) { opt.scan = scan; console.log(scan ? "\nprototype's scan" : "cursor, then one local Map");
  for (const name in orders) { const out = [];
    for (const n of [10, 100, 1000, ...(scan ? [] : [10000])]) {
      const src = Array.from({ length: n }, (_, i) => new Node(i, null, 0)), flag = new Node(-1, null, 0);
      const m = new Node(n, read => { const p = read(flag); let s = 0;
        if (name === "re-read each") { for (let i = 0; i < n; i++) s += read(src[i]); for (let i = 0; i < n; i++) s += read(src[p ? n - 1 - i : i]); return s; }
        const f = orders[name](n, p); for (let i = 0; i < n; i++) s += read(src[f(i)]); return s; });
      run(m, C); Object.assign(stat, { ops: 0, maps: 0, links: 0 });
      put(flag, name === "sync only" ? C : H, 1); flush([m]);
      out.push(`n=${n}: ${(stat.ops / (name === "re-read each" ? 2 * n : n)).toFixed(1)}/read, maps ${stat.maps}, new links ${stat.links}, record ${m.rec ? "yes" : "no"}`);
    }
    console.log("  " + name.padEnd(13), out.join(" | ")); } }
