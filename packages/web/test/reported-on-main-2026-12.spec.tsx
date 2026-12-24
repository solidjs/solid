/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// Reports open on main on 2026-12-24, no fix with them. #5633's store is an
// optimistic signal here: main shows the error in this form.
import { expect, test } from "vitest";
import {
  Errored,
  Show,
  action,
  createMemo,
  createOptimistic,
  createSignal,
  flush,
  latest,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

const tick = async () => {
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 0));
    flush();
  }
};

test("#5633 a guess leaves the screen when its action has ended and a list beside it failed", async () => {
  const waits: Record<string, [(v?: any) => void, (e: Error) => void]> = {};
  const ask = (k: string) =>
    new Promise<any>((land, fail) => {
      waits[k] = [land, fail];
    });
  const land = async (k: string, v?: any) => {
    waits[k][0](v);
    await tick();
  };
  const fail = async (k: string) => {
    waits[k][1](new Error("no"));
    await tick();
  };
  let rename: any, close: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const [issues, setIssues] = createOptimistic<number[]>(() => ask("issues"));
    const [title, setTitle] = createOptimistic("Old");
    close = action(function* () {
      setIssues(() => []);
      yield ask("close");
      refresh(issues);
    });
    rename = action(function* () {
      setTitle("New");
      yield ask("rename");
    });
    return (
      <Errored fallback="error">
        <h2>{title()} </h2>
        <i>{latest(() => issues().length)}</i>
      </Errored>
    );
  }, el);
  await tick();
  await land("issues", [1]);
  close();
  await tick();
  rename();
  await tick();
  await land("close"); // the list is asked again
  await fail("issues");
  await land("rename"); // nothing is in flight now, and the title is "Old" again
  expect(el.textContent).toBe("error"); // fails: "New 0"
});

test.fails(
  "#5634 a condition shows a guess when it turns to a list that is being re-asked",
  async () => {
    const waits: Record<string, any> = {};
    const ask = (k: string) =>
      new Promise<any>(r => {
        waits[k] = r;
      });
    const land = async (k: string, v?: any) => {
      waits[k](v);
      await tick();
    };
    let reload: any, remove: any, open: any;
    const el = document.body.appendChild(document.createElement("div"));
    render(() => {
      const done = createMemo<number[]>(() => ask("done"));
      const [doing, setDoing] = createOptimistic<number[]>(() => ask("doing"));
      const [shown, setShown] = createSignal(false);
      open = () => setShown(true);
      reload = () => refresh(done);
      remove = action(function* (id: number) {
        setDoing(l => l.filter(x => x !== id));
        yield ask("remove");
      });
      const Detail = () => {
        const inDoing = createMemo(() => doing().includes(4)),
          inDone = createMemo(() => done().includes(4));
        return (
          <Show when={inDoing() || inDone()} fallback="gone">
            here
          </Show>
        );
      };
      return (
        <main>
          <b>{doing().join()} </b>
          <Show when={shown()}>
            <Detail />
          </Show>
        </main>
      );
    }, el);
    await tick();
    await land("done", [5]);
    await land("doing", [3, 4]);
    reload();
    await tick(); // `done` is asked again and still shows [5]
    open();
    await tick();
    expect(el.textContent).toBe("3,4 here");
    remove(4);
    await tick();
    expect(el.textContent).toBe("3 gone"); // fails: "3 here"
  }
);

test("#5635 content opened while two lists are re-asked never shows the previous key's answer", async () => {
  const waits: Record<string, any> = {};
  const ask = (k: string) =>
    new Promise<any>(r => {
      waits[k] = r;
    });
  const land = async (k: string, v?: any) => {
    waits[k](v);
    await tick();
  };
  let save: any, select: any;
  const el = document.body.appendChild(document.createElement("div"));
  render(() => {
    const [selected, setSelected] = createSignal<number | null>(null);
    select = setSelected;
    const todo = createMemo(() => ask("todo"));
    const [doing, setDoing] = createOptimistic<number[]>(() => ask("doing"));
    const items = createMemo<string[]>(() => (selected() == null ? [] : ask("items" + selected())));
    save = action(function* () {
      setDoing(l => [...l].reverse());
      yield ask("save");
      refresh(todo);
      refresh(doing);
    });
    const Detail = () => {
      const id = createMemo(() => selected());
      return (
        <Show when={todo().includes(id()) || doing().includes(id()!)}>
          <p>{items().length} items</p>
        </Show>
      );
    };
    return (
      <main>
        <Show when={selected() != null} fallback="nothing selected">
          <Detail />
        </Show>
      </main>
    );
  }, el);
  await tick();
  await land("todo", [1, 2]);
  await land("doing", [3, 4]);
  save();
  await tick();
  await land("save"); // accepted: both lists are re-asked, the guess still stands
  select(3);
  await tick();
  await land("items3", ["a", "b"]);
  expect(el.textContent).toBe("nothing selected");
  await land("todo", [1, 2]);
  expect(el.textContent).not.toBe("0 items"); // fails: the answer from before anything was selected
  await land("doing", [4, 3]);
  expect(el.textContent).toBe("2 items");
});
