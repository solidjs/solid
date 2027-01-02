/**
 * @jsxImportSource @solidjs/web
 */
import { describe, expect, test } from "vitest";
import { createContext, createMemo, Errored, Loading, useContext } from "solid-js";
import { runInServerComponentScope } from "solid-js/internal";
import { renderToStream } from "@solidjs/web";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function Reject() {
  const value = createMemo(async (): Promise<string> => {
    await sleep(5);
    throw new Error("late");
  });
  return <u>{value()}</u>;
}

function Text(props: { ms: number; value: string }) {
  const value = createMemo(async () => {
    await sleep(props.ms);
    return props.value;
  });
  return <b>{value()}</b>;
}

function Throw(props: { message: string; hit?: () => void }): any {
  props.hit?.();
  throw new Error(props.message);
}

// Held, the `<Loading>` is not all of the content, so the fallback is drawn in the shell.
const content = (held: boolean) => {
  const loading = () => (
    <Loading fallback="loading">
      <Reject />
    </Loading>
  );
  return held ? <div>{loading()}</div> : loading();
};

/** `held`: read as a promise, so the failure lands before the shell is out. */
async function run(app: () => any, held: boolean, map?: (e: Error) => Error) {
  const errors: string[] = [];
  const stream = renderToStream(() => <main>{app()}</main>, {
    onError: (e: any) => {
      errors.push(e.message);
      return map?.(e);
    }
  } as any);
  let html = "";
  if (held) html = await stream;
  else
    await new Promise<void>(end => stream.pipe({ write: (c: string) => (html += c), end } as any));
  return { errors, visible: html.replace(/<script[\s\S]*?<\/script>/g, "") };
}

const fallbacks: Record<string, (hit?: () => void) => any> = {
  "a nested <Errored> whose fallback throws": hit => (
    <Errored fallback={() => <Throw message="fallback" hit={hit} />}>
      <Throw message="content" />
    </Errored>
  ),
  "a function that throws": hit => () => <Throw message="fallback" hit={hit} />,
  "a function in a list that throws": hit => [() => <Throw message="fallback" hit={hit} />]
};

for (const held of [false, true]) {
  describe(`an <Errored> fallback ${held ? "in the held shell" : "in a late fragment"}`, () => {
    for (const name in fallbacks) {
      test(`${name} renders once`, async () => {
        let renders = 0;
        const { errors } = await run(
          () => (
            <Errored fallback={() => fallbacks[name](() => renders++)}>{content(held)}</Errored>
          ),
          held
        );
        expect(renders).toBe(1);
        expect(errors.filter(m => m === "late")).toHaveLength(1);
      });

      test(`${name} is met by the next <Errored>`, async () => {
        const { errors, visible } = await run(
          () => (
            <Errored fallback="outer">
              <Errored fallback={() => fallbacks[name]()}>{content(held)}</Errored>
            </Errored>
          ),
          held
        );
        expect(visible).toContain("outer");
        expect(errors.filter(m => m === "fallback")).toHaveLength(1);
      });
    }

    test("a function reads the context around the <Errored>, not the content's", async () => {
      const Place = createContext("none");
      const fallback = (): any => () => <b>{useContext(Place)}</b>;
      const { visible } = await run(
        () => (
          <Place value="outside">
            <Errored fallback={fallback}>
              <Place value="inside">{content(held)}</Place>
            </Errored>
          </Place>
        ),
        held
      );
      expect(visible).toContain("outside");
      expect(visible).not.toContain("inside");
    });
  });
}

test("a function that throws in a server component is met by the next <Errored>", async () => {
  let renders = 0;
  const { errors, visible } = await run(
    () =>
      runInServerComponentScope(() => (
        <Errored fallback="outer">
          <Errored fallback={() => fallbacks["a function that throws"](() => renders++)}>
            {content(false)}
          </Errored>
        </Errored>
      )),
    false
  );
  expect(renders).toBe(1);
  expect(errors).toEqual(["late", "fallback"]);
  expect(visible).toContain("outer");
});

test("a function that throws only for the mapped error renders twice in the held shell", async () => {
  let renders = 0;
  const fallback =
    (e: any): any =>
    () => {
      renders++;
      if (e().message === "mapped") throw new Error("fallback");
      return <p>{e().message}</p>;
    };
  const { errors } = await run(
    () => <Errored fallback={fallback}>{content(true)}</Errored>,
    true,
    () => new Error("mapped")
  );
  expect(renders).toBe(2);
  expect(errors).toEqual(["late"]);
});

test("a function's <Loading> streams its content from the held shell", async () => {
  const fallback = (): any => () => (
    <Loading fallback="waiting">
      <Text ms={10} value="recovered" />
    </Loading>
  );
  const { visible } = await run(() => <Errored fallback={fallback}>{content(true)}</Errored>, true);
  expect(visible).toContain("recovered");
});
