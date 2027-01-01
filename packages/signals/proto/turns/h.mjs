// Test harness for the prototype: manual requests and a text screen.
import { createEngine } from "./engine.mjs";
export const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r)); };
export function setup(options) {
  const e = createEngine(options);
  let out = [];
  const asked = [];
  const ask = (key, value = key) => { asked.push(String(key)); return new Promise(r => out.push({ key: String(key), go: () => r(value) })); };
  // answer the requests whose key matches, oldest first; returns how many
  const answer = async (match, only) => {
    const hit = out.filter(o => match === undefined || (typeof match === "function" ? match(o.key) : o.key === String(match)));
    const take = only ? hit.slice(0, only) : hit;
    out = out.filter(o => !take.includes(o));
    take.forEach(o => o.go());
    await tick(); e.flush(); await tick();
    return take.length;
  };
  const parts = [];
  // a hole on the screen: a render effect
  const show = (fn, label) => { const i = parts.length; parts.push(""); e.createEffect(fn, v => (parts[i] = (label ? label + " " : "") + fmt(v))); };
  const fmt = v => (Array.isArray(v) ? v.map(fmt).join("") : v === undefined || v === null || v === false ? String(v) : String(v));
  const screen = () => parts.join(" | ");
  // an action whose end the test controls
  const hold = (now, then) => {
    let end;
    const act = e.action(function* () { now(); yield new Promise(r => (end = r)); if (then) then(); })();
    return async () => { end(); await tick(); e.flush(); await tick(); };
  };
  const step = async f => { f(); e.flush(); await tick(); };
  return { ...e, e, ask, answer, asked, show, screen, hold, step, open: () => out.map(o => o.key) };
}
