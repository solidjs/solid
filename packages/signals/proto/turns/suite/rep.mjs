import fs from "node:fs";
export default class R {
  onFinished(files) {
    const out = [];
    const walk = (t, f) => { if (t.type === "test") { const e = t.result?.errors?.[0]; out.push({ f, name: t.name, state: t.result?.state || t.mode, msg: e?.message?.slice(0, 300), exp: e?.expected, act: e?.actual }); } else for (const c of t.tasks || []) walk(c, f); };
    for (const f of files) { if (!f.tasks.length && f.result?.state === "fail") out.push({ f: f.name, name: "FILE", state: "fail", msg: f.result.errors?.[0]?.message?.slice(0, 300) }); walk(f, f.name); }
    fs.writeFileSync(process.env.OUT, JSON.stringify(out));
  }
}
