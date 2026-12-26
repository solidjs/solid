/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { expect, test, vi } from "vitest";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";

test("a literal after a style spread wins on first render and after an update", () => {
  const [style, setStyle] = createSignal<Record<string, string>>({ color: "blue", width: "1px" });
  const Box = (props: { style: Record<string, string> }) => (
    <p style={{ ...props.style, color: "red" }} />
  );
  const container = document.createElement("div");
  const dispose = render(() => <Box style={style()} />, container);
  const box = container.querySelector("p")!;

  try {
    expect(box.style.color).toBe("red");
    expect(box.style.width).toBe("1px");

    setStyle({ color: "green", width: "2px" });
    flush();
    expect(box.style.color).toBe("red");
    expect(box.style.width).toBe("2px");
  } finally {
    dispose();
  }
});

test("an !important literal after a style spread is applied", () => {
  // Browsers ignore a `setProperty()` value that contains `!important`; jsdom
  // stores it.
  const setProperty = CSSStyleDeclaration.prototype.setProperty;
  const spy = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
  spy.mockImplementation(function (this: CSSStyleDeclaration, name, value, priority) {
    if (!value?.includes("!important")) setProperty.call(this, name, value, priority);
  });
  const [style, setStyle] = createSignal<Record<string, string>>({ width: "1px" });
  const Box = (props: { style: Record<string, string> }) => (
    <p style={{ ...props.style, display: "none !important" }} />
  );
  const container = document.createElement("div");
  const dispose = render(() => <Box style={style()} />, container);
  const box = container.querySelector("p")!;

  try {
    expect(box.style.display).toBe("none");
    expect(box.style.getPropertyPriority("display")).toBe("important");

    setStyle({ display: "block", width: "2px" });
    flush();
    expect(box.style.display).toBe("none");
    expect(box.style.getPropertyPriority("display")).toBe("important");
    expect(box.style.width).toBe("2px");
  } finally {
    dispose();
    spy.mockRestore();
  }
});
