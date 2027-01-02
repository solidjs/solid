import fs from "node:fs";
const files = fs.readFileSync("/tmp/vt/files.txt", "utf8").trim().split("\n");
const all = [], hang = [];
for (const f of files) { const r = JSON.parse(fs.readFileSync("/tmp/vt/out/" + f.replace(/\//g, "_") + ".json", "utf8")); if (r.hang) hang.push(f); else for (const t of r) all.push({ ...t, f }); }
const flat = s => { try { return JSON.stringify([...(String(s).match(/"[^"]*"|'[^']*'|-?\d+(\.\d+)?|true|false/g) || [])].sort()); } catch { return s; } };
const cls = t => t.state === "pass" ? "pass" : t.state !== "fail" ? "skipped" : /UNSUPPORTED by the prototype/.test(t.msg || "") ? "unsupported" : /timed out/i.test(t.msg || "") ? "timeout" : t.exp !== undefined && t.act !== undefined && t.exp !== t.act && flat(t.exp) === flat(t.act) ? "order only" : /AssertionError|expected/.test(t.msg || "") ? "assertion" : "error";
const c = {}; const byF = {};
for (const t of all) { const k = cls(t); t.k = k; c[k] = (c[k] || 0) + 1; ((byF[t.f] ||= {})[k] = (byF[t.f][k] || 0) + 1); }
console.log("tests", all.length, JSON.stringify(c), "hung files", hang.join(","));
fs.writeFileSync("/tmp/vt/all.json", JSON.stringify(all));
fs.writeFileSync("/tmp/vt/byfile.json", JSON.stringify(byF, null, 1));
const rows = Object.entries(byF).filter(([, v]) => v.assertion || v.error || v.timeout).sort((a, b) => ((b[1].assertion || 0) + (b[1].error || 0)) - ((a[1].assertion || 0) + (a[1].error || 0)));
console.log("files with real failures", rows.length, "files all pass", Object.values(byF).filter(v => Object.keys(v).every(k => k === "pass" || k === "skipped")).length);
for (const [f, v] of rows.slice(0, +process.argv[2] || 0)) console.log(f, JSON.stringify(v));
