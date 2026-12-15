// node strip.js in out : removes //@opt ... //@end regions
import fs from "node:fs";
const [, , i, o] = process.argv;
const src = fs.readFileSync(i, "utf8");
fs.writeFileSync(o, src.replace(/^\s*\/\/@opt[\s\S]*?^\s*\/\/@end\n/gm, ""));
