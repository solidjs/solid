import * as S from "ENGINE";
import { cases, run } from "./cases.mjs";
globalThis.BENCH = { names: Object.keys(cases(S)), run: (name, scale) => run(S, name, scale), owed: () => (S.debugOwed ? S.debugOwed() : null) };
