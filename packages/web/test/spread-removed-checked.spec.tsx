/** @jsxImportSource @solidjs/web */
import { describe, expect, test } from "vitest";
import { render } from "@solidjs/web";
import { createMemo, createSignal, flush, isPending, Loading } from "solid-js";

describe.each(["checkbox", "radio"] as const)("removed %s checked binding", type => {
  test.each(["click", "reset"] as const)("preserves selection after a %s", action => {
    const form = document.createElement("form");
    const [props, setProps] = createSignal<{ checked?: boolean; title: string }>({
      checked: true,
      title: "initial"
    });
    const inputProps = () => ({
      type,
      name: "choice",
      value: "primary",
      defaultChecked: true,
      ...props()
    });
    const dispose = render(
      () => (
        <>
          <input {...inputProps()} />
          {type === "radio" && <input type="radio" name="choice" value="other" />}
        </>
      ),
      form
    );
    const input = form.querySelector("input")!;
    const submittedChoice = () => new FormData(form).get("choice");

    try {
      expect(submittedChoice()).toBe("primary");

      setProps({ title: "removed" });
      flush();
      expect(input.checked).toBe(false);
      expect(submittedChoice()).toBeNull();

      if (action === "click") input.click();
      else form.reset();
      expect(submittedChoice()).toBe("primary");

      setProps({ title: "unrelated" });
      flush();
      expect(input.title).toBe("unrelated");
      expect(input.checked).toBe(true);
      expect(submittedChoice()).toBe("primary");

      setProps({ checked: false, title: "reintroduced" });
      flush();
      expect(input.checked).toBe(false);
      expect(submittedChoice()).toBeNull();
    } finally {
      dispose();
    }
  });
});

test("applies a reintroduced undefined checked binding during a held spread", async () => {
  const form = document.createElement("form");
  const [query, setQuery] = createSignal("");
  const [bound, setBound] = createSignal(true);
  let resolve!: (result: string) => void;

  const dispose = render(() => {
    const result = createMemo(() =>
      query()
        ? new Promise<string>(finish => {
            resolve = finish;
          })
        : "ready"
    );
    const inputProps = () => {
      const current = query();
      const pending = isPending(result);
      return {
        type: "checkbox" as const,
        name: "choice",
        title: pending ? "pending" : "ready",
        ...(bound() ? { checked: true } : pending || current ? { checked: undefined } : {})
      };
    };
    return (
      <>
        <input {...inputProps()} />
        <Loading fallback="loading">{result()}</Loading>
      </>
    );
  }, form);
  const input = form.querySelector("input")!;
  const submittedChoice = () => new FormData(form).get("choice");

  try {
    setBound(false);
    flush();
    expect(input.checked).toBe(false);
    input.click();
    expect(submittedChoice()).toBe("on");

    setQuery("wait");
    flush();
    expect(input.title).toBe("pending");
    expect(input.checked).toBe(false);
    expect(submittedChoice()).toBeNull();
  } finally {
    resolve?.("done");
    await new Promise(finish => setTimeout(finish, 0));
    dispose();
  }
});

test("preserves typed text after a spread removes value", () => {
  const form = document.createElement("form");
  const [props, setProps] = createSignal<{ value?: string; title: string }>({
    value: "bound",
    title: "initial"
  });
  const dispose = render(() => <input name="text" {...props()} />, form);
  const input = form.querySelector("input")!;

  try {
    expect(input.value).toBe("bound");

    setProps({ title: "removed" });
    flush();
    expect(input.value).toBe("");

    input.value = "typed";
    setProps({ title: "unrelated" });
    flush();
    expect(input.title).toBe("unrelated");
    expect(input.value).toBe("typed");

    setProps({ value: "again", title: "reintroduced" });
    flush();
    expect(input.value).toBe("again");
  } finally {
    dispose();
  }
});

test("preserves a chosen option after a spread removes selected", () => {
  const form = document.createElement("form");
  const [props, setProps] = createSignal<{ selected?: boolean; title: string }>({
    selected: true,
    title: "initial"
  });
  const dispose = render(
    () => (
      <select name="pick">
        <option value="first">first</option>
        <option value="second" {...props()}>
          second
        </option>
      </select>
    ),
    form
  );
  const [first, second] = form.querySelectorAll("option");

  try {
    expect(second.selected).toBe(true);

    setProps({ title: "removed" });
    flush();
    expect(second.selected).toBe(false);

    second.selected = true;
    setProps({ title: "unrelated" });
    flush();
    expect(second.title).toBe("unrelated");
    expect(second.selected).toBe(true);
    expect(first.selected).toBe(false);
  } finally {
    dispose();
  }
});

test("preserves named form defaults beside reactive spreads through edits and reset", () => {
  const form = document.createElement("form");
  const [attrs, setAttrs] = createSignal({ title: "initial" });
  const dispose = render(
    () => (
      <>
        <input type="checkbox" name="choice" defaultChecked {...attrs()} />
        <input name="text" {...attrs()} defaultValue="Ada" />
        <textarea name="notes" defaultValue="Saved note" {...attrs()} />
        <select name="city">
          <option value="ber">Berlin</option>
          <option value="par" {...attrs()} defaultSelected>
            Paris
          </option>
        </select>
      </>
    ),
    form
  );
  const [checkbox, text] = form.querySelectorAll("input");
  const notes = form.querySelector("textarea")!;
  const city = form.querySelector("select")!;
  const submitted = () => Object.fromEntries(new FormData(form));
  const defaults = { choice: "on", text: "Ada", notes: "Saved note", city: "par" };

  try {
    expect(submitted()).toEqual(defaults);

    checkbox.click();
    text.value = "Edited";
    notes.value = "Draft";
    city.value = "ber";
    setAttrs({ title: "updated" });
    flush();

    expect(text.title).toBe("updated");
    expect(submitted()).toEqual({ text: "Edited", notes: "Draft", city: "ber" });

    form.reset();
    expect(submitted()).toEqual(defaults);
  } finally {
    dispose();
  }
});
