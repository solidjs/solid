/**
 * @vitest-environment jsdom
 */
import { expect, test } from "vitest";
import { template } from "../src/client.js";

test("ordinary template clones belong to the active document before insertion (#5249)", () => {
  const create = template("<form></form>");
  const first = create();
  const second = create();

  expect(first.isConnected).toBe(false);
  expect(first.ownerDocument).toBe(document);
  expect(second.ownerDocument).toBe(document);
  expect(first).not.toBe(second);
});

test("wrapped SVG templates still return fresh SVG nodes in the active document", () => {
  const create = template('<svg><circle r="2"></circle></svg>', 2);
  const first = create();
  const second = create();

  expect(first.localName).toBe("circle");
  expect(first.namespaceURI).toBe("http://www.w3.org/2000/svg");
  expect(first.ownerDocument).toBe(document);
  first.setAttribute("r", "4");
  expect(second.getAttribute("r")).toBe("2");
});

test("custom-element templates still construct a fresh element for each import", () => {
  let constructed = 0;
  class TemplateOwnerCheck extends HTMLElement {
    constructor() {
      super();
      constructed++;
    }
  }
  customElements.define("template-owner-check", TemplateOwnerCheck);
  const create = template("<template-owner-check></template-owner-check>", 1);

  expect(constructed).toBe(0);
  expect(create()).toBeInstanceOf(TemplateOwnerCheck);
  expect(constructed).toBe(1);
  expect(create()).toBeInstanceOf(TemplateOwnerCheck);
  expect(constructed).toBe(2);
});
