import { it } from "vitest";
import { action, createMemo, createOptimistic, createRenderEffect, createRoot, createSignal, flush, latest } from "../src/index.js";
const tick = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); flush(); };
for (const mode of ["both requests out, B's answers first", "B has no request", "B guessed first, then A with a request"])
it(mode, async () => {
  const [a, setA] = createOptimistic(0), [b, setB] = createOptimistic(0);
  const scr: Record<string, unknown> = {}; const out: string[] = [];
  let ra = (_: any) => {}, rb = (_: any) => {};
  const snap = (l: string) => out.push(`${l.padEnd(26)} A ${scr.a} (${scr.da}) | B ${scr.b} (${scr.db}) | Pair ${scr.p}`);
  const d = createRoot(d => {
    const da = createMemo(() => { const v = a(); return v === 0 ? "a0" : new Promise<string>(r => (ra = () => r("a" + v))); });
    const db = createMemo(() => { const v = b(); return v === 0 || mode !== "both requests out, B's answers first" ? "b" + v : new Promise<string>(r => (rb = () => r("b" + v))); });
    const pair = createMemo(() => `${a()}:${b()}`);
    createRenderEffect(() => [a(), da()], v => { [scr.a, scr.da] = v as any; });
    createRenderEffect(() => [b(), db()], v => { [scr.b, scr.db] = v as any; });
    createRenderEffect(pair, v => { scr.p = v; });
    return d;
  });
  flush(); await tick(); snap("start");
  const ends: any[] = [];
  const act = (s: any) => action(function* () { s(1); yield new Promise(r => ends.push(r)); })();
  if (mode.startsWith("B guessed")) { act(setB); flush(); await tick(); snap("B guessed"); act(setA); }
  else { act(setA); flush(); await tick(); snap("A guessed"); act(setB); }
  flush(); await tick(); snap("both guessed");
  rb(0); await tick(); await tick(); snap("B answered");
  ra(0); await tick(); await tick(); snap("A answered");
  process.stderr.write("\n## " + mode + "\n" + out.join("\n") + "\n"); d();
});
