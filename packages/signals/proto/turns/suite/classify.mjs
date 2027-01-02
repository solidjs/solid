// Sort the repository's signals test files: which can run against the prototype at all?
import fs from "node:fs"; import path from "node:path";
const root = "/home/user/solid/packages/signals/tests";
const supported = new Set("createRoot flush createSignal createRenderEffect createMemo action isPending latest createEffect createOptimistic refresh untrack mapArray onCleanup".split(" "));
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".test.ts") || e.name.endsWith(".test.tsx") ? [path.join(d, e.name)] : []);
const out = { applicable: [], unsupported: {} };
for (const f of walk(root)) {
  const src = fs.readFileSync(f, "utf8"); const why = new Set();
  for (const m of src.matchAll(/import\s+(type\s+)?([\s\S]*?)\s+from\s+"([^"]+)"/g)) {
    const [, isType, what, from] = m;
    if (from === "vitest" || isType) continue;
    if (!/^(\.\.\/)+src\/index\.js$/.test(from)) { why.add("imports " + from.replace(/^(\.\.\/)+/, "")); continue; }
    const names = what.replace(/[{}]/g, "").split(",").map(s => s.trim()).filter(Boolean);
    for (const n of names) { if (n.startsWith("type ")) continue; const base = n.split(/\s+as\s+/)[0]; if (!supported.has(base)) why.add(base); }
  }
  if (/import\(/.test(src)) why.add("dynamic import");
  if (why.size) out.unsupported[path.relative(root, f)] = [...why]; else out.applicable.push(path.relative(root, f));
}
fs.writeFileSync("/tmp/vt/classified.json", JSON.stringify(out, null, 1));
const count = {}; for (const w of Object.values(out.unsupported)) for (const x of w) count[x] = (count[x] || 0) + 1;
console.log("files", out.applicable.length + Object.keys(out.unsupported).length, "applicable", out.applicable.length, "unsupported", Object.keys(out.unsupported).length);
console.log(Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => k + ":" + v).join("  "));
