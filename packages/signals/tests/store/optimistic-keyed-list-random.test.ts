/**
 * Random guesses, answers and refreshes over one keyed optimistic list. Every reader of the
 * list agrees at every step, a guess shows at once, a row that stays is not remounted, and at
 * the end the screen is the server's.
 */
import { expect, it } from "vitest";
import {
  action,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createSignal,
  createRenderEffect,
  createRoot,
  createMemo,
  flush,
  isPending,
  mapArray,
  onCleanup,
  refresh,
  resetErrorHalt,
  untrack
} from "../../src/index.js";
type Row = { id: number; t: string; n: number };
const settle = async () => {
  for (let i = 0; i < 3; i++) {
    await new Promise(r => setImmediate(r));
    flush();
  }
};
function rng(s: number) {
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
async function run(seed: number, input: boolean, prog?: any[]) {
  const R = rng(seed * 7919 + 1),
    pick = (n: number) => Math.floor(R() * n);
  let server: Row[] = [1, 2, 3].map(id => ({ id, t: "t" + id, n: 0 }));
  const faults: string[] = [],
    log: string[] = [];
  const fault = (s: string) => faults.push(s);
  const asks: { k: string; go: () => void }[] = [];
  let next = 10,
    seq = 0;
  const [filter, setFilter] = createSignal(false);
  let fv = false;
  const sc: any = {};
  const live = new Map<number, number>();
  const mounts: string[] = [];
  let store!: Row[], set!: any, d!: () => void, act!: any, guessSig!: any, sig!: any;
  createRoot(dd => {
    d = dd;
    [store, set] = (createOptimisticStore as any)(
      () => {
        const f = filter();
        return new Promise<Row[]>(r =>
          asks.push({
            k: "list" + f,
            go: () => r(server.filter(x => !f || x.id !== 1).map(x => ({ ...x })))
          })
        );
      },
      [],
      { key: "id" }
    );
    [sig, guessSig] = createOptimistic(0);
    const sel = createProjection((s: any) => {
      const o: any = {};
      for (const r of store) o[r.id] = r.t;
      return o;
    }, {} as any) as any;
    act = action(function* (g: () => void, k: string, land: () => void) {
      g();
      guessSig((x: number) => x + 1);
      const ok: boolean = (yield new Promise<any>(r => asks.push({ k, go: () => r(true) }))) as any;
      if (ok) land();
      refresh(store as any);
    });
    const rows = mapArray(
      () => store,
      (r: any) => {
        const id = untrack(() => r.id);
        mounts.push("+" + id);
        live.set(id, (live.get(id) ?? 0) + 1);
        onCleanup(() => {
          mounts.push("-" + id);
          live.set(id, live.get(id)! - 1);
        });
        const o: any = { id };
        createRenderEffect(
          () => r.t,
          v => void (o.t = v)
        );
        createRenderEffect(
          () => r.n,
          v => void (o.n = v)
        );
        return o;
      }
    );
    createRenderEffect(rows, v => void (sc.rows = v.slice()));
    createRenderEffect(
      () => store.map(r => r.id + r.t + "." + r.n).join(),
      v => void (sc.join = v)
    );
    createRenderEffect(filter, v => void (sc.f = v));
    createRenderEffect(
      () => store.length,
      v => void (sc.len = v)
    );
    createRenderEffect(
      () => store.map(r => sel[r.id]).join(),
      v => void (sc.proj = v)
    );
    createRenderEffect(
      createMemo(() => sig() + "|" + store.reduce((a, r) => a + r.n, 0)),
      v => void (sc.sum = v)
    );
  });
  const text = () => sc.rows.map((o: any) => o.id + o.t + "." + o.n).join();
  const check = (at: string) => {
    if (!sc.rows) return;
    const a = text();
    log.push(at + " => " + (sc.f ? "F " : "") + a + (sc.join === a ? "" : " / " + sc.join));
    if (a !== sc.join) fault("tear rows/join " + at);
    if (sc.len !== sc.rows.length) fault("tear length " + at);
    if (
      sc.join
        .split(",")
        .filter(Boolean)
        .map((x: string) => x.replace(/^\d+/, "").replace(/\.\d+$/, ""))
        .join() !== sc.proj
    )
      fault("tear projection " + at + " " + sc.proj);
    if (+sc.sum.split("|")[1] !== sc.rows.reduce((x: number, o: any) => x + o.n, 0))
      fault("tear sum " + at);
    if (new Set(sc.rows.map((o: any) => o.id)).size !== sc.rows.length) fault("duplicate " + at);
    if (/undefined|NaN/.test(a + sc.proj)) fault("hole " + at);
    for (const o of sc.rows)
      if (live.get(o.id) !== 1)
        fault(live.get(o.id) ? "extra copy of a row " + at : "shown row cleaned up " + at);
  };
  const shownBefore = () => new Map(sc.rows.map((o: any) => [o.id, o]));
  const n = seed > 5000 ? 6 + pick(10) : 3 + pick(5),
    steps: any[] = prog ?? [];
  if (!prog)
    for (let i = 0; i < n; i++)
      steps.push([
        [
          "edit",
          "edit",
          "bump",
          "swap",
          "add",
          "del",
          "refresh",
          "out",
          "ans",
          "ans",
          "ans",
          "fail"
        ].concat(input ? ["filter"] : [])[pick(input ? 13 : 12)],
        pick(8),
        pick(8)
      ]);
  flush();
  await settle();
  asks.shift()!.go();
  await settle();
  check("load");
  const doing = async (s: any[]) => {
    const [op, a, b] = s,
      ids = sc.rows.map((o: any) => o.id),
      before = shownBefore();
    let want: ((r: any[]) => boolean) | null = null;
    const id = ids[a % (ids.length || 1)],
      v = "v" + ++seq;
    if (op === "edit" && ids.length) {
      act(
        () =>
          set((l: Row[]) => {
            const r = l.find(x => x.id === id);
            if (r) r.t = v;
          }),
        "save" + id + v,
        () => {
          const r = server.find(x => x.id === id);
          if (r) server = server.map(x => (x.id === id ? { ...x, t: v } : x));
        }
      );
      want = r => r.find(o => o.id === id)?.t === v;
    } else if (op === "bump" && ids.length) {
      act(
        () =>
          set((l: Row[]) => {
            const r = l.find(x => x.id === id);
            if (r) r.n++;
          }),
        "bump" + id,
        () => {
          server = server.map(x => (x.id === id ? { ...x, n: x.n + 1 } : x));
        }
      );
    } else if (op === "swap" && ids.length > 1) {
      act(
        () => set((l: Row[]) => void l.reverse()),
        "swap",
        () => {
          server = server.slice().reverse();
        }
      );
      const w = ids.slice().reverse().join();
      want = r => r.map(o => o.id).join() === w;
    } else if (op === "add") {
      const nid = ++next;
      act(
        () => set((l: Row[]) => void l.push({ id: nid, t: v, n: 0 })),
        "add" + nid,
        () => {
          server = [...server, { id: nid, t: v, n: 0 }];
        }
      );
      want = r => r.some(o => o.id === nid);
    } else if (op === "del" && ids.length) {
      act(
        () =>
          set((l: Row[]) => {
            const i = l.findIndex(x => x.id === id);
            if (i >= 0) l.splice(i, 1);
          }),
        "del" + id,
        () => {
          server = server.filter(x => x.id !== id);
        }
      );
      want = r => !r.some(o => o.id === id);
    } else if (op === "filter") setFilter((fv = !fv));
    else if (op === "refresh") refresh(store as any);
    else if (op === "out") {
      server = server.map((x, i) => (i === a % server.length ? { ...x, t: "s" + seq } : x));
      refresh(store as any);
    } else if (op === "ans" && asks.length) {
      const x = asks.splice(a % asks.length, 1)[0];
      log.push("answer " + x.k);
      x.go();
    }
    flush();
    await settle();
    check(op + (["edit", "bump", "del"].includes(op) ? id : "") + (op === "edit" ? "=" + v : ""));
    if (want && !want(sc.rows)) fault("guess not shown at once " + op);
    for (const o of sc.rows) if (before.has(o.id) && before.get(o.id) !== o) fault("remount " + op);
  };
  for (const s of steps) await doing(s);
  for (let i = 0; i < 60 && asks.length; i++) {
    const x = asks.splice(pick(asks.length), 1)[0];
    log.push("answer " + x.k);
    const before = shownBefore();
    x.go();
    await settle();
    check("end");
    for (const o of sc.rows) if (before.has(o.id) && before.get(o.id) !== o) fault("remount end");
  }
  server = server.filter(x => !fv || x.id !== 1);
  if (sc.f !== fv) fault("final filter");
  const s = server.map(x => x.id + x.t + "." + x.n).join();
  if (text() !== s) fault("final: server " + s);
  if (untrack(() => store.map(r => r.id + r.t + "." + r.n).join()) !== s) fault("final untracked");
  if ([...live.values()].reduce((a, b) => a + b, 0) !== server.length) fault("leaked rows");
  if (sc.sum.split("|")[0] !== "0") fault("final signal");
  d();
  flush();
  if ([...live.values()].some(x => x)) fault("left after dispose");
  return { faults, log, steps };
}
for (const input of [false, true])
  it(`random overlapping changes to one list${input ? ", its input among them" : ""}`, async () => {
    const wrong: string[] = [];
    for (let seed = 0; seed < 150; seed++) {
      const { faults, log } = await run(seed + 20000, input);
      if (faults.length) wrong.push([seed, ...faults, ...log].join("\n"));
      resetErrorHalt();
      flush();
    }
    expect(wrong).toEqual([]);
  }, 30000);
