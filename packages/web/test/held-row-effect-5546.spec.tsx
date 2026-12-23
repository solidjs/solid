/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { test, expect } from "vitest";
import { For, Show, action, createEffect, createOptimistic, createSignal } from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0));
};

test.each(["For", "Show"])(
  "a createEffect in a held %s row does not run before the row shows (#5546)",
  async kind => {
    let answers: ((v: string) => void)[] = [];
    const log: string[] = [];
    let api: any;
    const el = document.body.appendChild(document.createElement("div"));
    render(() => {
      const [sel, setSel] = createSignal(1);
      const [name] = createSignal<string>(
        () => {
          sel();
          return new Promise<string>(r => answers.push(r));
        },
        { loadingValue: "" } as any
      );
      const [guess, setGuess] = createOptimistic(0);
      const bump = action(function* () {
        setGuess(1);
        yield new Promise(() => {}); // never ends here
      });
      api = { setSel, bump };
      const Row = (props: { id: number }) => {
        createEffect(
          () => `row ${props.id}, guess ${guess()}`,
          v => void log.push(`${v}, screen "${el.textContent}"`)
        );
        return (
          <p>
            #{props.id} {name()}
          </p>
        );
      };
      return kind === "For" ? (
        <For each={[sel()]}>{(id: number) => <Row id={id} />}</For>
      ) : (
        <Show when={sel()} keyed>
          {(id: number) => <Row id={id} />}
        </Show>
      );
    }, el);
    const land = async (v: string) => {
      for (const r of answers.splice(0)) r(v);
      await tick();
    };

    await tick();
    await land("one");
    api.setSel(2);
    await tick();
    expect(el.textContent).toBe("#1 one"); // the switch is held on row 2's name: fine
    log.length = 0;
    api.bump();
    await tick();
    expect(el.textContent).toBe("#1 one");
    const early = log.slice();
    log.length = 0;
    await land("two");
    expect(el.textContent).toBe("#2 two");
    expect(early).toEqual(['row 1, guess 1, screen "#1 one"']);
    expect(log).toEqual(['row 2, guess 1, screen "#2 two"']);
  }
);
