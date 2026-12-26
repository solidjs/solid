/**
 * @vitest-environment jsdom
 *
 * solidjs/solid#5480: browser extensions (such as Dark Reader) prepending
 * `<style>` elements to `<head>` before hydration shift the compiled
 * positional walk ahead of the opening `<!--$-->` marker. `getNextMarker()`
 * must seek past those foreign nodes to the opening marker without moving or
 * collecting them so CSS cascade order stays intact and `<body>` hydrates.
 */
import * as r from "../../src/client.js";
import { createSignal, flush } from "solid-js";

function resetDocument(html) {
  globalThis._$HY = { events: [], completed: new WeakSet(), r: {}, fe() {} };
  document.open();
  document.write(html);
  document.close();
}

describe("whole-document hydration with extension-injected <head> nodes (#5480)", () => {
  it("hydrates <head> and <body> when a single <style> is prepended before <!--$-->", () => {
    resetDocument(
      `<!DOCTYPE html><html _hk="0"><head><!--$--><meta name="slot" content="initial"><!--/--><title>App</title></head><body><button id="btn">count: <!--$-->0<!--/--></button></body></html>`
    );

    const extStyle = document.createElement("style");
    extStyle.className = "darkreader darkreader--fallback";
    extStyle.textContent = "html { background: #181a1b; }";
    document.head.prepend(extStyle);

    const serverMeta = document.head.querySelector('meta[name="slot"]');
    const serverTitle = document.head.querySelector("title");
    const serverButton = document.getElementById("btn");
    const [count, setCount] = createSignal(0);
    const [slotLabel, setSlotLabel] = createSignal("initial");

    let claimedTitle = null;
    let headMarker = null;

    const dispose = r.hydrate(() => {
      const html = r.getNextElement();
      const head = r.getNextMatch(html.firstChild, "head");
      const first = head.firstChild;
      const [m, h] = r.getNextMarker(first.nextSibling);
      headMarker = m;
      claimedTitle = m.nextSibling;

      const body = r.getNextMatch(head.nextSibling, "body");
      const btn = body.firstChild;
      const btnText = btn.firstChild;
      const [bm, bh] = r.getNextMarker(btnText.nextSibling.nextSibling);

      r.insert(
        head,
        () => {
          const el = document.createElement("meta");
          el.setAttribute("name", "slot");
          el.setAttribute("content", slotLabel());
          return el;
        },
        m,
        h
      );
      btn.addEventListener("click", () => setCount(c => c + 1));
      r.insert(body.firstChild, () => count(), bm, bh);
      return html;
    }, document);

    flush();

    // Closing marker and following sibling (<title>) were found.
    expect(headMarker).not.toBeNull();
    expect(claimedTitle).toBe(serverTitle);
    // Extension <style> stayed at the very start of <head> (cascade preserved).
    expect(document.head.firstChild).toBe(extStyle);
    expect(serverMeta.isConnected).toBe(true);

    // Updating the dynamic head slot leaves the extension <style> untouched.
    setSlotLabel("updated");
    flush();
    expect(document.head.firstChild).toBe(extStyle);
    expect(document.head.querySelector('meta[name="slot"]').getAttribute("content")).toBe(
      "updated"
    );

    // <body> hydrated and is interactive.
    serverButton.click();
    flush();
    expect(serverButton.textContent).toBe("count: 1");

    dispose();
  });

  it("handles 8 prepended Dark Reader <style> tags and nested markers in <head>", () => {
    resetDocument(
      `<!DOCTYPE html><html _hk="0"><head><!--$--><meta name="a"><!--$--><meta name="nested"><!--/--><!--/--><title>App</title></head><body><p id="status"><!--$-->waiting<!--/--></p></body></html>`
    );

    const injected = [];
    for (let i = 7; i >= 0; i--) {
      const s = document.createElement("style");
      s.className = `darkreader darkreader--${i}`;
      s.textContent = `/* layer ${i} */`;
      document.head.prepend(s);
      injected.unshift(s);
    }

    const serverTitle = document.head.querySelector("title");
    const [status, setStatus] = createSignal("waiting");
    let claimedTitle = null;
    let collected = null;

    const dispose = r.hydrate(() => {
      const html = r.getNextElement();
      const head = r.getNextMatch(html.firstChild, "head");
      const p = head.firstChild;
      const [m, h] = r.getNextMarker(p.nextSibling);
      collected = h;
      claimedTitle = m.nextSibling;

      const body = r.getNextMatch(head.nextSibling, "body");
      const statusEl = body.firstChild;
      const [sm, sh] = r.getNextMarker(statusEl.firstChild.nextSibling);
      r.insert(statusEl, () => status(), sm, sh);
      return html;
    }, document);

    flush();

    expect(claimedTitle).toBe(serverTitle);
    // None of the 8 extension <style> tags were collected into the slot's nodes.
    for (const s of injected) {
      expect(collected).not.toContain(s);
    }
    // All 8 <style> tags remain in their original leading order.
    expect([...document.head.childNodes].slice(0, 8)).toEqual(injected);

    setStatus("hydrated");
    flush();
    expect(document.getElementById("status").textContent).toBe("hydrated");

    dispose();
  });

  it("resynchronizes across static tags, useHead prelude, and an empty marker range", () => {
    resetDocument(
      `<!DOCTYPE html><html _hk="0"><head><meta charset="utf-8" data-dh="charset"><meta name="shell-owned" content="1"><!--$--><!--/--><!--$--><meta name="dyn" content="ok"><!--/--><title>App</title></head><body><div id="out"><!--$-->init<!--/--></div></body></html>`
    );

    const extStyle = document.createElement("style");
    extStyle.className = "darkreader";
    document.head.prepend(extStyle);

    const serverDyn = document.head.querySelector('meta[name="dyn"]');
    const serverTitle = document.head.querySelector("title");
    const [text, setText] = createSignal("init");
    let firstSlotNodes = null;
    let secondSlotNodes = null;
    let claimedTitle = null;

    const dispose = r.hydrate(() => {
      const html = r.getNextElement();
      const head = r.getNextMatch(html.firstChild, "head");
      const el3 = head.firstChild;
      const el4 = el3.nextSibling;
      const [m1, h1] = r.getNextMarker(el4.nextSibling);
      firstSlotNodes = h1;
      const el6 = m1.nextSibling;
      const [m2, h2] = r.getNextMarker(el6.nextSibling);
      secondSlotNodes = h2;
      claimedTitle = m2.nextSibling;

      const body = r.getNextMatch(head.nextSibling, "body");
      const out = body.firstChild;
      const [om, oh] = r.getNextMarker(out.firstChild.nextSibling);
      r.insert(out, () => text(), om, oh);
      return html;
    }, document);

    flush();

    expect(firstSlotNodes).toEqual([]);
    expect(secondSlotNodes).toEqual([serverDyn]);
    expect(claimedTitle).toBe(serverTitle);
    expect(document.head.firstChild).toBe(extStyle);

    setText("alive");
    flush();
    expect(document.getElementById("out").textContent).toBe("alive");

    dispose();
  });

  it("does not skip past a closing <!--/--> when already inside a range without a leading <!--$-->", () => {
    resetDocument(
      `<!DOCTYPE html><html><head></head><body><div _hk="0"><span>before</span><span>inside</span><!--/--><span>after</span></div></body></html>`
    );

    let marker = null;
    let nodes = null;

    const dispose = r.hydrate(() => {
      const div = r.getNextElement();
      const first = div.firstChild;
      [marker, nodes] = r.getNextMarker(first.nextSibling);
      return div;
    }, document.body);

    flush();

    expect(marker).not.toBeNull();
    expect(marker.nodeType).toBe(8);
    expect(marker.nodeValue).toBe("/");
    expect(nodes.map(n => n.textContent)).toEqual(["inside"]);

    dispose();
  });
});
