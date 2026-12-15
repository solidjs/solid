let k = 0;
export const fresh = (file = "./engine.js") => import(`${file}?i=${++k}`);
export const tick = () => new Promise(r => setTimeout(r, 0));

// A fake server: every call is a request; answers are given by key.
export function server(name = "q") {
  const asks = [];
  const pend = [];
  const fn = key => {
    const kk = typeof key === "string" ? key : JSON.stringify(key);
    asks.push(kk);
    return new Promise(r => pend.push({ kk, r }));
  };
  fn.asks = asks;
  fn.answer = async (key, val) => {
    const kk = typeof key === "string" ? key : JSON.stringify(key);
    let hit = false;
    for (const p of pend) if (p.kk === kk && !p.done) (p.done = true), p.r(val ?? `${name}(${kk})`), (hit = true);
    if (!hit) throw new Error(`no pending ${kk}; asks ${asks.join(" ")}`);
    await tick();
  };
  fn.take = () => asks.splice(0);
  return fn;
}

let failures = 0,
  passes = 0;
export function eq(label, got, want) {
  const g = JSON.stringify(got),
    w = JSON.stringify(want);
  if (g === w) {
    passes++;
    console.log(`  ok   ${label}`);
  } else {
    failures++;
    console.log(`  FAIL ${label}\n       got  ${g}\n       want ${w}`);
  }
}
export function summary() {
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exitCode = failures ? 1 : 0;
}
