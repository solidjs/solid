import { createRequire } from "module";
import { writeFileSync, mkdirSync } from "fs";
import { source } from "./gen.mjs";
const require = createRequire("/home/user/gm/scripts/size/x.js");
const { rolldown } = require("rolldown");
const compiler = require("/home/user/gm/packages/compiler/index.js");
const P = "/home/user/gm/packages/";
const prod = { "solid-js/internal": P+"solid/dist/internal.js", "solid-js": P+"solid/dist/solid.js", "@solidjs/web": P+"web/dist/web.js", "@solidjs/signals": P+"signals/dist/prod/index.js" };
const dev = { "solid-js/internal": P+"solid/dist/internal.js", "solid-js/attribution": P+"solid/dist/attribution.js", "solid-js": P+"solid/dist/solid.dev.js", "@solidjs/web": P+"web/dist/web.dev.js", "@solidjs/signals": P+"signals/dist/dev.js" };
mkdirSync("out", { recursive: true });
const mode = process.env.SOLID_UNGROUP ? "u" : "g";
for (const build of ["prod", "dev"]) for (const pattern of (process.env.PATS||"distinct,shared").split(",")) for (const K of (process.env.KS||"1,2,4,8,16").split(",").map(Number)) {
  const id = `/home/user/ugb/src-${pattern}-${K}.jsx`;
  writeFileSync(id, source(K, pattern));
  const b = await rolldown({ input: id, platform: "browser", treeshake: true, logLevel: "silent",
    resolve: { alias: build === "prod" ? prod : dev, conditionNames: build === "dev" ? ["development","browser","import"] : undefined },
    plugins: [{ name: "c", load: i => i.endsWith(".jsx") ? { code: compiler.transform(require("fs").readFileSync(i, "utf8"), { filename: "b.jsx", generate: "dom", hydratable: false, dev: false }).code, moduleType: "js" } : null }] });
  const { output } = await b.generate({ format: "iife", minify: build === "prod" });
  writeFileSync(`out/${build}-${mode}-${pattern}-${K}.js`, output[0].code);
  await b.close();
}
