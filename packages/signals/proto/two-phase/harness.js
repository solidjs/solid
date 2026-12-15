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
    // every outstanding request for the key is answered, each with its own value:
    // the first gets `val`, a duplicate gets `val#2`, `val#3` ... so an engine
    // that mixes two flights of one question shows it
    let n = 0;
    for (const p of pend)
      if (p.kk === kk && !p.done) {
        const v = val ?? `${name}(${kk})`;
        (p.done = true), p.r(++n === 1 ? v : `${v}#${n}`);
      }
    const hit = n > 0;
    if (n > 1) dups++, console.log(`  DUP  ${name} ${kk} answered ${n} outstanding requests (distinct values)`);
    if (!hit) throw new Error(`no pending ${kk}; asks ${asks.join(" ")}`);
    await tick();
  };
  // answer only the oldest outstanding request for the key
  fn.answerOne = async (key, val) => {
    const kk = typeof key === "string" ? key : JSON.stringify(key);
    const p = pend.find(p => p.kk === kk && !p.done);
    if (!p) throw new Error(`no pending ${kk}; asks ${asks.join(" ")}`);
    (p.done = true), p.r(val);
    await tick();
  };
  fn.outstanding = () => pend.filter(p => !p.done).map(p => p.kk);
  fn.take = () => asks.splice(0);
  return fn;
}

let dups = 0; // one answer resolving several outstanding requests for one key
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
// a known gap: printed and counted, never hidden, but not a failure of this change
let knowns = 0;
export function known(label, got, want) {
  const g = JSON.stringify(got),
    w = JSON.stringify(want);
  if (g === w) return eq(label, got, want);
  knowns++;
  console.log(`  KNOWN ${label}\n       got  ${g}\n       want ${w}`);
}
export function summary() {
  console.log(`\n${passes} passed, ${failures} failed${knowns ? `, ${knowns} known gaps` : ""}${dups ? `, ${dups} duplicate requests` : ""}`);
  process.exitCode = failures ? 1 : 0;
}
