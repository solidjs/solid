/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { describe, expect, test } from "vitest";
import { createRoot, createSignal, flush } from "solid-js";
import { render, type JSX } from "@solidjs/web";

describe("dynamic select multiple (#3179)", () => {
  test("initially true dynamic multiple preserves statically selected options", () => {
    const [multiple] = createSignal(true);

    const select = createRoot(
      () =>
        (
          <select multiple={multiple()}>
            <option value="a" selected>
              A
            </option>
            <option value="b" selected>
              B
            </option>
          </select>
        ) as unknown as HTMLSelectElement
    );
    flush();

    expect(select.multiple).toBe(true);
    expect(Array.from(select.options, option => option.selected)).toEqual([true, true]);
  });

  test("initially false dynamic multiple keeps single-select semantics", () => {
    const [multiple] = createSignal(false);

    const select = createRoot(
      () =>
        (
          <select multiple={multiple()}>
            <option value="a" selected>
              A
            </option>
            <option value="b" selected>
              B
            </option>
          </select>
        ) as unknown as HTMLSelectElement
    );
    flush();

    expect(select.multiple).toBe(false);
    expect(Array.from(select.options, option => option.selected)).toEqual([false, true]);
  });

  test("a later toggle to multiple keeps the live selection state", () => {
    const [multiple, setMultiple] = createSignal(false);

    const select = createRoot(
      () =>
        (
          <select multiple={multiple()}>
            <option value="a" selected>
              A
            </option>
            <option value="b" selected>
              B
            </option>
          </select>
        ) as unknown as HTMLSelectElement
    );
    flush();

    expect(Array.from(select.options, option => option.selected)).toEqual([false, true]);

    // Toggling the attribute on later behaves like toggling it on static
    // markup: the browser keeps the current selection, nothing is restored.
    setMultiple(true);
    flush();

    expect(select.multiple).toBe(true);
    expect(Array.from(select.options, option => option.selected)).toEqual([false, true]);
  });

  test("toggling multiple off and back on does not resurrect deselected defaults", () => {
    const [multiple, setMultiple] = createSignal(true);

    const select = createRoot(
      () =>
        (
          <select multiple={multiple()}>
            <option value="a" selected>
              A
            </option>
            <option value="b" selected>
              B
            </option>
          </select>
        ) as unknown as HTMLSelectElement
    );
    flush();

    expect(Array.from(select.options, option => option.selected)).toEqual([true, true]);

    // Simulate the user clearing a default selection.
    select.options[0].selected = false;

    setMultiple(false);
    flush();
    setMultiple(true);
    flush();

    expect(Array.from(select.options, option => option.selected)).toEqual([false, true]);
  });
});

describe("array value written before a dynamic multiple", () => {
  const picked = (select: HTMLSelectElement) =>
    Array.from(select.selectedOptions, option => option.value);

  const mount = (code: () => JSX.Element) => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const dispose = render(code, root);
    flush();
    return {
      select: root.querySelector("select")!,
      dispose() {
        dispose();
        root.remove();
      }
    };
  };

  test("selects every option when value comes before multiple", async () => {
    const [multiple] = createSignal(true);
    const [value, setValue] = createSignal(["a", "b"]);
    const { select, dispose } = mount(() => (
      <select value={value()} multiple={multiple()}>
        <option value="a">A</option>
        <option value="b">B</option>
        <option value="c">C</option>
      </select>
    ));

    expect(picked(select)).toEqual(["a", "b"]);
    await Promise.resolve();
    expect(picked(select)).toEqual(["a", "b"]);

    setValue(["b", "c"]);
    flush();
    expect(picked(select)).toEqual(["b", "c"]);
    dispose();
  });

  test("selects every option when multiple comes from a later spread", () => {
    const props = { multiple: true };
    const { select, dispose } = mount(() => (
      <select value={["a", "b"]} {...props}>
        <option value="a">A</option>
        <option value="b">B</option>
        <option value="c">C</option>
      </select>
    ));

    expect(picked(select)).toEqual(["a", "b"]);
    dispose();
  });

  test("selects the remaining options when multiple is turned on later", () => {
    const [multiple, setMultiple] = createSignal(false);
    const { select, dispose } = mount(() => (
      <select value={["a", "b"]} multiple={multiple()}>
        <option value="a">A</option>
        <option value="b">B</option>
        <option value="c">C</option>
      </select>
    ));
    expect(picked(select)).toEqual(["b"]);

    setMultiple(true);
    flush();
    expect(picked(select)).toEqual(["a", "b"]);
    dispose();
  });

  test("turning multiple on keeps a selection the user changed", () => {
    const [multiple, setMultiple] = createSignal(false);
    const { select, dispose } = mount(() => (
      <select value={["a", "b"]} multiple={multiple()}>
        <option value="a">A</option>
        <option value="b">B</option>
        <option value="c">C</option>
      </select>
    ));

    select.value = "c";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    setMultiple(true);
    flush();
    expect(picked(select)).toEqual(["c"]);
    dispose();
  });
});
