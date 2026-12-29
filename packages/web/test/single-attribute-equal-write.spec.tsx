/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, test, vi } from "vitest";
import { createSignal, flush } from "solid-js";
import { render } from "@solidjs/web";

describe("a lone dynamic attribute", () => {
  let container: HTMLDivElement;
  let dispose: (() => void) | undefined;

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    container?.remove();
  });

  function mount(fn: () => any) {
    container = document.createElement("div");
    document.body.appendChild(container);
    dispose = render(fn, container);
    const observer = new MutationObserver(() => {});
    observer.observe(container, { subtree: true, attributes: true });
    return () => observer.takeRecords().length;
  }

  test("writes only the rows whose selection changed", () => {
    const [selected, setSelected] = createSignal(0);
    const writes = mount(() =>
      [0, 1, 2, 3].map(i => <i aria-selected={selected() === i ? "true" : "false"} />)
    );

    setSelected(2);
    flush();

    expect(writes()).toBe(2);
    expect([...container.children].map(el => el.getAttribute("aria-selected"))).toEqual([
      "false",
      "false",
      "true",
      "false"
    ]);
  });

  test("skips an equal class toggle", () => {
    const [count, setCount] = createSignal(1);
    mount(() => <i class={{ active: count() > 0 }} />);
    const { classList } = container.firstElementChild!;
    const toggle = vi.spyOn(classList, "toggle");

    setCount(2);
    flush();
    expect(toggle).not.toHaveBeenCalled();

    setCount(0);
    flush();
    expect(classList.contains("active")).toBe(false);
  });

  test("an initially undefined style property clears the static shorthand", () => {
    const [top] = createSignal<string | undefined>(undefined);
    mount(() => <i style={{ margin: "10px", "margin-top": top() }} />);

    expect((container.firstElementChild as HTMLElement).style.marginTop).toBe("");
  });

  test("moves between a value and undefined", () => {
    const [title, setTitle] = createSignal<string | undefined>(undefined);
    mount(() => <i title={title()} />);
    const el = container.firstElementChild!;

    expect(el.hasAttribute("title")).toBe(false);
    setTitle("a");
    flush();
    expect(el.getAttribute("title")).toBe("a");
    setTitle(undefined);
    flush();
    expect(el.hasAttribute("title")).toBe(false);
  });

  test("still writes state the browser changes: open, hidden and value", () => {
    const [tick, setTick] = createSignal(0);
    mount(() => [
      <details open={tick() < 0} />,
      <input value={tick() < 0 ? "b" : "a"} />,
      <p hidden={tick() >= 0} />
    ]);
    const [details, input, hidden] = container.children as unknown as [
      HTMLDetailsElement,
      HTMLInputElement,
      HTMLElement
    ];
    details.open = true;
    input.value = "typed";
    hidden.removeAttribute("hidden");

    setTick(1);
    flush();

    expect(details.open).toBe(false);
    expect(input.value).toBe("a");
    expect(hidden.hasAttribute("hidden")).toBe(true);
  });

  test("keeps the live selection when multiple starts undefined", () => {
    const [multiple, setMultiple] = createSignal<true | undefined>(undefined);
    mount(() => (
      <select multiple={multiple()}>
        <option selected>a</option>
        <option>b</option>
      </select>
    ));
    const [a, b] = (container.firstElementChild as HTMLSelectElement).options;
    b.selected = true;

    setMultiple(true);
    flush();

    expect([a.selected, b.selected]).toEqual([false, true]);
  });

  test("still writes a property whose value is equal", () => {
    const [tick, setTick] = createSignal(0);
    const seen: number[] = [];
    mount(() => {
      const el = (<video prop:currentTime={tick() < 0 ? 6 : 5} />) as unknown as HTMLElement;
      Object.defineProperty(el, "currentTime", { set: v => seen.push(v) });
      return el;
    });

    setTick(1);
    flush();

    expect(seen).toEqual([5]);
  });
});
