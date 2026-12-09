/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 *
 * #3182: direct `value`/`checked` bindings must adopt the live DOM state
 * during hydration instead of clobbering it. The user may have interacted
 * with a server-rendered form control before the client bundle hydrated;
 * the initial claim pass must preserve that state, and the first real
 * reactive update afterwards applies the client value.
 */
import { describe, expect, test, beforeEach, afterEach } from "vitest";
import { createSignal, flush, enableHydration } from "solid-js";
import { For, hydrate } from "@solidjs/web";

enableHydration();

function setupHydration() {
  (globalThis as any)._$HY = { events: [], completed: new WeakSet(), r: {} };
}

describe("#3182: stateful DOM properties during hydration", () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let dispose: (() => void) | undefined;

  beforeEach(async () => {
    if (dispose) dispose();
    await new Promise(r => setTimeout(r, 0));
    setupHydration();
    container.innerHTML = "";
  });

  afterEach(() => {
    if (dispose) {
      dispose();
      dispose = undefined;
    }
  });

  test("direct value binding preserves pre-hydration user input", () => {
    container.innerHTML = '<input _hk="0" value="server">';
    const input = container.firstElementChild as HTMLInputElement;

    // Simulate the user typing before the client bundle hydrates.
    input.value = "user";

    let setValue!: (v: string) => void;
    dispose = hydrate(() => {
      const [value, _setValue] = createSignal("server");
      setValue = _setValue;
      return <input value={value()} />;
    }, container);

    expect(container.firstElementChild).toBe(input);
    expect(input.value).toBe("user");

    // The first subsequent reactive update applies the signal value.
    setValue("updated");
    flush();
    expect(input.value).toBe("updated");
  });

  test("direct checked binding preserves pre-hydration user toggle", () => {
    container.innerHTML = '<input _hk="0" type="checkbox" checked>';
    const input = container.firstElementChild as HTMLInputElement;

    // Simulate a user interaction before hydration.
    input.checked = false;

    let setChecked!: (v: boolean) => void;
    dispose = hydrate(() => {
      const [checked, _setChecked] = createSignal(true);
      setChecked = _setChecked;
      return <input type="checkbox" checked={checked()} />;
    }, container);

    expect(container.firstElementChild).toBe(input);
    expect(input.checked).toBe(false);

    // A real signal change (true -> false -> true) applies to the DOM. Note
    // that re-setting the signal to its current value is not an update in
    // fine-grained reactivity, so the write only happens on actual change.
    setChecked(false);
    flush();
    expect(input.checked).toBe(false);
    setChecked(true);
    flush();
    expect(input.checked).toBe(true);
  });

  test("textarea value binding preserves pre-hydration user input", () => {
    container.innerHTML = '<textarea _hk="0">server</textarea>';
    const area = container.firstElementChild as HTMLTextAreaElement;

    area.value = "user";

    let setValue!: (v: string) => void;
    dispose = hydrate(() => {
      const [value, _setValue] = createSignal("server");
      setValue = _setValue;
      return <textarea value={value()} />;
    }, container);

    expect(container.firstElementChild).toBe(area);
    expect(area.value).toBe("user");

    setValue("updated");
    flush();
    expect(area.value).toBe("updated");
  });

  test("select value binding preserves pre-hydration user selection", async () => {
    container.innerHTML =
      '<select _hk="0"><option value="a" selected>a</option><option value="b">b</option><option value="c">c</option></select>';
    const select = container.firstElementChild as HTMLSelectElement;

    select.value = "b";

    let setValue!: (v: string) => void;
    dispose = hydrate(() => {
      const [value, _setValue] = createSignal("a");
      setValue = _setValue;
      return (
        <select value={value()}>
          <option value="a">a</option>
          <option value="b">b</option>
          <option value="c">c</option>
        </select>
      );
    }, container);

    // select value writes defer through a microtask
    await new Promise(r => setTimeout(r, 0));
    expect(container.firstElementChild).toBe(select);
    expect(select.value).toBe("b");

    // A real signal change applies to the DOM.
    setValue("c");
    flush();
    await new Promise(r => setTimeout(r, 0));
    expect(select.value).toBe("c");
  });

  test("empty select value binding applies once options arrive", async () => {
    container.innerHTML =
      '<form _hk="0"><select name="city"></select><select name="cities" multiple></select></form>';
    const form = container.firstElementChild as HTMLFormElement;

    let setOptions!: (v: string[]) => void;
    dispose = hydrate(() => {
      const [options, _setOptions] = createSignal<string[]>([]);
      const [city] = createSignal("Paris");
      setOptions = _setOptions;
      return (
        <form>
          <select name="city" value={city()}>
            <For each={options()}>{item => <option value={item}>{item}</option>}</For>
          </select>
          <select name="cities" {...{ multiple: true, value: ["Paris", "Rome"] }}>
            <For each={options()}>{item => <option value={item}>{item}</option>}</For>
          </select>
        </form>
      );
    }, container);

    expect(container.firstElementChild).toBe(form);
    setOptions(["Berlin", "Paris", "Rome"]);
    flush();
    await new Promise(r => setTimeout(r, 0));

    const data = new FormData(form);
    expect(data.getAll("city")).toEqual(["Paris"]);
    expect(data.getAll("cities")).toEqual(["Paris", "Rome"]);
  });

  test("empty select with a nullish binding keeps a selected option that arrives", async () => {
    container.innerHTML =
      '<form _hk="0"><select name="direct"></select><select name="spread"></select></form>';
    const form = container.firstElementChild as HTMLFormElement;

    let show!: () => void;
    dispose = hydrate(() => {
      const [shown, setShown] = createSignal(false);
      const [unset] = createSignal<string>();
      show = () => setShown(true);
      return (
        <form>
          <select name="direct" value={unset()}>
            {shown() && [
              <option value="a">a</option>,
              <option selected value="b">
                b
              </option>
            ]}
          </select>
          <select name="spread" {...{ value: unset() }}>
            {shown() && [
              <option value="a">a</option>,
              <option selected value="b">
                b
              </option>
            ]}
          </select>
        </form>
      );
    }, container);

    show();
    flush();
    await new Promise(r => setTimeout(r, 0));
    expect(Array.from(new FormData(form))).toEqual([
      ["direct", "b"],
      ["spread", "b"]
    ]);
  });

  test("post-hydration renders still apply value immediately (control)", () => {
    container.innerHTML = '<div _hk="0"></div>';
    dispose = hydrate(() => <div />, container);

    // Fresh client-side render after hydration completed: binding applies.
    const [value] = createSignal("client");
    const el = (<input value={value()} />) as HTMLInputElement;
    expect(el.value).toBe("client");
  });
});
