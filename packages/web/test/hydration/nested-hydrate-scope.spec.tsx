/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * A hydrate() call made synchronously inside another root's hydration pass
 * installs its own registry and gather on the shared sharedConfig. When it
 * returns, the enclosing pass must get its own back and stay in hydration:
 * the rest of its tree claims its server nodes.
 */
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { flush, Loading } from "solid-js";
import { hydrate } from "@solidjs/web";
import { bootstrapHydrationGlobal } from "../harness/hydration-bootstrap.js";

const sleep = () => new Promise(r => setTimeout(r, 0));
const ONE = (id: string, label: string) => `<span _hk=${id}0000>${label}</span>`;

describe("hydrate() nested inside another root's pass", () => {
  let disposers: (() => void)[] = [];
  let hosts: HTMLDivElement[] = [];
  const host = (html: string) => {
    const el = document.body.appendChild(document.createElement("div"));
    el.innerHTML = html;
    hosts.push(el);
    return el;
  };

  beforeEach(() => {
    bootstrapHydrationGlobal();
  });
  afterEach(async () => {
    disposers.forEach(d => d());
    disposers = [];
    await sleep();
    hosts.forEach(el => el.remove());
    hosts = [];
    delete (globalThis as any)._$HY;
  });

  test("the outer root still claims its server nodes after a nested hydrate()", () => {
    const a = host(ONE("a", "A"));
    const b = host("");
    const serverSpan = a.querySelector("span");
    const seen: Element[] = [];
    disposers.push(
      hydrate(
        () => {
          disposers.push(hydrate(() => null, b, { renderId: "b" }));
          return (
            <Loading fallback="pending">
              <span ref={el => seen.push(el)}>A</span>
            </Loading>
          );
        },
        a,
        { renderId: "a" }
      )
    );
    flush();
    expect(seen).toEqual([serverSpan]);
    expect(a.querySelector("span")).toBe(serverSpan);
    expect(a.querySelectorAll("span").length).toBe(1);
  });

  test("the outer root still claims its nodes when the nested root waits on its preload", async () => {
    // Islands with one asset map per root: the nested call returns early,
    // before its own render, and must still give the outer pass its scope.
    const hy = (globalThis as any)._$HY;
    let land!: () => void;
    hy.r.b_assets = { modB: "/assets/b.js" };
    hy.modules = {};
    hy.loading = {
      modB: new Promise<void>(r => (land = r)).then(() => void (hy.modules.modB = {}))
    };
    const a = host(ONE("a", "A"));
    const b = host(ONE("b", "B"));
    const serverA = a.querySelector("span");
    const serverB = b.querySelector("span");
    const seenA: Element[] = [];
    const seenB: Element[] = [];
    disposers.push(
      hydrate(
        () => {
          disposers.push(
            hydrate(
              () => (
                <Loading fallback="pending">
                  <span ref={el => seenB.push(el)}>B</span>
                </Loading>
              ),
              b,
              { renderId: "b" }
            )
          );
          return (
            <Loading fallback="pending">
              <span ref={el => seenA.push(el)}>A</span>
            </Loading>
          );
        },
        a,
        { renderId: "a" }
      )
    );
    flush();
    expect(seenA).toEqual([serverA]);
    land();
    await sleep();
    flush();
    expect(seenB).toEqual([serverB]);
  });

  test("a root rendering after its preload still claims its nodes after a nested hydrate()", async () => {
    const hy = (globalThis as any)._$HY;
    let land!: () => void;
    hy.r.a_assets = { modA: "/assets/a.js" };
    hy.modules = {};
    hy.loading = {
      modA: new Promise<void>(r => (land = r)).then(() => void (hy.modules.modA = {}))
    };
    const a = host(ONE("a", "A"));
    const b = host("");
    const serverSpan = a.querySelector("span");
    const seen: Element[] = [];
    disposers.push(
      hydrate(
        () => {
          disposers.push(hydrate(() => null, b, { renderId: "b" }));
          return (
            <Loading fallback="pending">
              <span ref={el => seen.push(el)}>A</span>
            </Loading>
          );
        },
        a,
        { renderId: "a" }
      )
    );
    land();
    await sleep();
    flush();
    expect(seen).toEqual([serverSpan]);
    expect(a.querySelectorAll("span").length).toBe(1);
  });
});
