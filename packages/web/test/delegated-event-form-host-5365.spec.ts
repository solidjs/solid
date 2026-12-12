/**
 * @vitest-environment jsdom
 */
import { describe, expect, test } from "vitest";
import {
  addEvent,
  delegateEvents,
  registerDelegatedContainer,
  render,
  unregisterDelegatedContainer
} from "../src/client.js";

// Browsers expose a form control named "host" as `form.host`; jsdom does not
// implement form named properties, so define it the way a browser resolves it.
// Reading it more than `limit` times throws, so an endless walk fails the test.
function formWithHostControl(limit = Infinity) {
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.name = "host";
  const button = document.createElement("button");
  button.type = "button";
  form.append(input, button);
  let reads = 0;
  Object.defineProperty(form, "host", {
    configurable: true,
    get() {
      if (++reads > limit) throw new Error("the delegated walk keeps revisiting the form");
      return input;
    }
  });
  return { form, input, button };
}

describe("delegated events and a form control named host (#5365)", () => {
  test("a form's `host` control is not treated as a shadow host for e.target", () => {
    const { form, button } = formWithHostControl();
    const wrapper = document.createElement("div");
    wrapper.append(form);
    const container = document.createElement("div");
    document.body.append(container);
    const dispose = render(() => wrapper, container);

    const targets: EventTarget[] = [];
    try {
      addEvent(wrapper, "click", (e: Event) => targets.push(e.target!), true);
      delegateEvents(["click"]);

      button.click();

      expect(targets).toEqual([button]);
    } finally {
      dispose();
      container.remove();
    }
  });

  test("finding the owner of a target whose form was removed during dispatch terminates", () => {
    const { form, button } = formWithHostControl(20);
    const outer = document.createElement("div");
    const inner = document.createElement("div");
    const otherOwner = document.createElement("div");
    outer.append(inner);
    document.body.append(outer);
    // Two owners make the outer container look the event's owner up by walking
    // from e.target, after the inner root's handler already removed the form.
    registerDelegatedContainer(outer, outer);
    registerDelegatedContainer(outer, otherOwner);
    const dispose = render(() => form, inner);

    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.error);
      e.preventDefault();
    };
    window.addEventListener("error", onError);
    let removed = 0;
    try {
      addEvent(
        button,
        "click",
        () => {
          removed++;
          form.remove();
        },
        true
      );
      delegateEvents(["click"]);

      button.click();

      expect(removed).toBe(1);
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener("error", onError);
      dispose();
      unregisterDelegatedContainer(outer, otherOwner);
      unregisterDelegatedContainer(outer, outer);
      outer.remove();
    }
  });
});
