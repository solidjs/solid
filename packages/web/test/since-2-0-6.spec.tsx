/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// Short apps that 2.0.6 got right and a later change broke, found by running the same
// random apps on both. The number is the issue. Each checks what is on screen once
// everything has answered, or that one screen never mixes two moments (F-1, F-2).
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  Errored,
  For,
  Loading,
  Match,
  Repeat,
  Show,
  Switch,
  action,
  createMemo,
  createOptimistic,
  createOptimisticStore,
  createProjection,
  createRenderEffect,
  createSignal,
  createStore,
  flush,
  isPending,
  latest,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

let waits: Record<string, (() => void)[]>, el: HTMLElement, dispose: (() => void) | undefined;
const ask = (key: string, value: any) =>
  new Promise<any>(r => (waits[key] ??= []).push(() => r(value)));
const settle = async () => {
  for (let i = 0; i < 5; i++) {
    await new Promise(r => setTimeout(r));
    flush();
  }
};
/** Answers what is out for these keys; without keys, every request and then every action. */
const land = (...keys: string[]) => {
  for (const k of keys.length
    ? keys
    : Object.keys(waits).sort((a, b) => +(a === "act") - +(b === "act")))
    (waits[k] ?? []).splice(0).forEach(f => f());
};
const step = async (f: () => void) => {
  f();
  flush();
  await settle();
  return el.textContent!.trim();
};
const rest = async (n = 3) => {
  for (let i = 0; i < n; i++) await step(land);
  return el.textContent!.trim();
};
const act = (start: () => void, end?: () => void, key = "act") =>
  action(function* () {
    start();
    yield ask(key, 0);
    end?.();
  })();
const mount = async (ui: () => any) => {
  el = document.body.appendChild(document.createElement("div"));
  dispose = render(ui, el);
  await settle();
};
beforeEach(() => {
  waits = {};
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  el.remove();
});
/** Content with a request of its own. */
const Own = (p: { of: () => any }) => {
  const own = createMemo(() => ask("own", "[" + p.of() + "]"));
  return <i>{own()}</i>;
};
const Memo = (p: { of: () => any }) => {
  const m = createMemo(() => p.of());
  return <>{m()}</>;
};

test("#5743: A <Match> that reads latest() can leave the wrong branch on screen for good", async () => {
  const [n, setN] = createSignal(0),
    same = createMemo(() => n()),
    data = createMemo(() => ask("data", "data" + n()));
  await mount(() => (
    <Loading fallback="loading">
      <Switch fallback="even">
        <Match when={latest(n) % 2}>
          <i>{data()}</i>
        </Match>
        <Match when={same() % 2}>
          <i>odd</i>
        </Match>
      </Switch>
    </Loading>
  ));
  await step(() => setN(5));
  await step(() => setN(4));
  expect(await rest()).toBe("even"); // was: "data4"
});

test("#5744: A request that reads latest() of a memo can miss the newest input for good", async () => {
  const [a, setA] = createSignal(0),
    [b, setB] = createSignal(0);
  const lb = createMemo(() => latest(b)),
    both = createMemo(() => a() + "," + lb());
  await mount(() => (
    <Loading fallback="loading">
      <Own of={() => latest(both)} />
    </Loading>
  ));
  await rest();
  await step(() => setB(1));
  await step(() => setA(3));
  await step(() => setB(5));
  expect(await rest()).toBe("[3,5]"); // was: "[3,1]"
});

test("#5745: A normal write made in the same action as an optimistic one never shows", async () => {
  const [b, setB] = createSignal(0),
    [g, setG] = createOptimistic(0),
    m = createMemo(() => "g" + g());
  await mount(() => (
    <Loading fallback="loading">
      <Memo of={() => "b" + b() + " " + m()} />,{" "}
      <Show when={g()} fallback="no">
        {m()} <Own of={() => "x"} />
      </Show>
    </Loading>
  ));
  await step(() =>
    act(() => {
      setG(2);
      setB(3);
    })
  );
  await step(() => land("act"));
  expect(await rest()).toBe("b3 g0, no"); // was: "b0 g0, no"
});

test("#5746: A keyed <Show> over an optimistic value stays open for a page that was already left", async () => {
  const [page, setPage] = createSignal(0),
    [shown, setShown] = createOptimistic(() => page());
  await mount(() => (
    <Show when={shown() % 2 ? shown() : null} keyed fallback="even">
      {v => (
        <>
          {String(v)} is {page()}
        </>
      )}
    </Show>
  ));
  await step(() =>
    act(
      () => {
        setShown(4);
        setPage(1);
      },
      () => setPage(2)
    )
  );
  expect(await rest()).toBe("even"); // was: "1 is 2"
});

test("#5747: The detail of a selected row in <For> never opens after an optimistic update and a refresh", async () => {
  const [sel, setSel] = createSignal(0),
    [g, setG] = createOptimistic(0),
    data = createMemo(() => ask("data", "d" + g()));
  await mount(() => (
    <Loading fallback="loading">
      <For each={[2, 4]}>
        {id => (
          <p>
            {id} {id === sel() ? <Own of={data} /> : "-"}{" "}
          </p>
        )}
      </For>
    </Loading>
  ));
  await rest();
  await step(() =>
    act(
      () => setG(2),
      () => {
        setSel(2);
        refresh(data);
      }
    )
  );
  await step(() => setSel(4));
  expect(await rest(5)).toBe("2 [d0] 4 -"); // was: "2 - 4 -"
});

test("#5748: A list opened by a pending change never shows after an optimistic reorder", async () => {
  const [a, setA] = createSignal(0),
    [b, setB] = createSignal(0);
  const [list, setList] = createOptimisticStore<{ id: number; n: string }[]>(
    () =>
      ask("list", [
        { id: 1, n: "one" + a() },
        { id: 2, n: "two" + a() }
      ]),
    [],
    { key: "id" }
  );
  await mount(() => (
    <Loading fallback="loading">
      <Switch fallback="none">
        <Match when={a() === 2}>
          <ul>
            <Repeat count={list.length}>{i => <p>{list[i]?.n} </p>}</Repeat>
          </ul>
        </Match>
        <Match when={b() === 1}>
          <i>a is {a()}</i>
        </Match>
      </Switch>
    </Loading>
  ));
  await rest();
  await step(() => setA(2));
  await step(() =>
    act(
      () =>
        setList(l => {
          const x = l[0];
          l[0] = l[1];
          l[1] = x;
        }),
      () => refresh(list)
    )
  );
  await step(() => act(() => setB(1)));
  expect(await rest()).toBe("one2 two2"); // was: "none"
});

test("#5749: A row of a reopened list keeps a blank cell after an optimistic removal", async () => {
  const [a, setA] = createSignal(0);
  let setList: any;
  await mount(() => {
    const [list, set] = createOptimisticStore<{ id: number; n: string }[]>(
      () => {
        const v = a();
        return ask("list", [
          { id: 1, n: "one" + v },
          { id: 3, n: "three" + v }
        ]);
      },
      [],
      { key: "id" }
    );
    setList = set;
    const data = createMemo(() => ask("data", "d" + a())),
      same = createMemo(() => a());
    return (
      <Loading fallback="loading">
        <Show when={same()} keyed fallback="no">
          {v => (
            <>
              {v}:{" "}
              <For each={list}>
                {x => (
                  <p>
                    #{x.id} {x.n} <Own of={() => a() + data()} />{" "}
                  </p>
                )}
              </For>
            </>
          )}
        </Show>
      </Loading>
    );
  });
  await rest();
  await step(() => setA(5));
  await step(() => setA(0));
  await step(() => {
    setList((l: any[]) => {
      l.splice(1, 1);
    });
    setA(5);
  });
  await step(() => setA(1));
  expect(await rest(8)).toBe("1: #1 one1 [1d1] #3 three1 [1d1]");
});

test("#5750: Rows of a list opened by a pending change stay blank after an optimistic reorder", async () => {
  const [a, setA] = createSignal(0),
    [g, setG] = createOptimistic(0),
    m = createMemo(() => a());
  const [list, setList] = createOptimisticStore<{ id: number; n: string }[]>(
    () =>
      ask("list", [
        { id: 1, n: "one" },
        { id: 2, n: "two" }
      ]),
    [],
    { key: "id" }
  );
  await mount(() => (
    <Loading fallback="loading">
      <Own of={g} />{" "}
      <Show when={m()} fallback="closed">
        <ul>
          <For each={list}>
            {x => (
              <p>
                {x.id} {x.n} <i>{m()}</i>{" "}
              </p>
            )}
          </For>
        </ul>
      </Show>
    </Loading>
  ));
  await rest();
  await step(() => refresh(list));
  await step(() => setA(4));
  await step(() => {
    setG(3);
    setList(l => {
      const x = l[0];
      l[0] = l[1];
      l[1] = x;
    });
    setA(5);
  });
  expect(await rest(5)).toBe("[0] 1 one 5 2 two 5"); // was: ids and names missing
});

test("#5751: A <Match> that reads latest() stays open after its value goes back", async () => {
  const [n, setN] = createSignal(0),
    [other] = createSignal(0);
  const [list] = createOptimisticStore<number[]>(() => {
    n();
    return ask("list", []);
  }, []);
  await mount(() => (
    <Loading fallback="loading">
      <Switch fallback="closed">
        <Match when={other()}>
          <i>{n()}</i>
        </Match>
        <Match when={latest(n)}>
          <i>{list.length} rows</i>
        </Match>
      </Switch>
    </Loading>
  ));
  await rest();
  await step(() => setN(1));
  await step(() => setN(0));
  expect(await rest(5)).toBe("closed"); // was: "0 rows"
});

test("#5752: An optimistic insert crashes a list that a pending change is opening: \"Cannot read properties of undefined (reading 'id')\"", async () => {
  const [a, setA] = createSignal(0),
    [open, setOpen] = createSignal(false),
    data = createMemo(() => ask("data", "data" + a())),
    m = createMemo(() => data());
  const [list, setList] = createOptimisticStore<{ id: number }[]>(() => ask("list", []), [], {
    key: "id"
  });
  await mount(() => (
    <Errored fallback={(e: any) => "ERROR " + e().message}>
      <Loading fallback="loading">
        <i>a {a()} </i>
        <Own of={m} />{" "}
        <p>
          {open() ? (
            <ul>
              <For each={list} keyed={false}>
                {x => <p>row {x().id}</p>}
              </For>
            </ul>
          ) : (
            "closed"
          )}
        </p>
      </Loading>
    </Errored>
  ));
  await rest();
  await step(() => {
    setOpen(true);
    setA(2);
  });
  expect(
    await step(() =>
      act(() =>
        setList(l => {
          l.push({ id: 6 });
        })
      )
    )
  ).toBe("a 0 [data0] closed"); // was: "ERROR Cannot read properties of undefined (reading 'id')"
});

test("#5753: Content opened by one action shows another action's unfinished write", async () => {
  const [name, setName] = createSignal("old"),
    [open, setOpen] = createSignal(false);
  await mount(() => (
    <>
      <p>title {name()}, </p>
      <Show when={open()} fallback="closed">
        <p>panel {name()}</p>
      </Show>
    </>
  ));
  await step(() => act(() => setOpen(true), undefined, "one"));
  await step(() => act(() => setName("new"), undefined, "two"));
  expect(await step(() => land("one"))).toBe("title old, panel old"); // was: "title old, panel new"
  expect(await step(() => land("two"))).toBe("title new, panel new");
});

test("#5754: A write shows before the data it asked for when a refresh answered just before", async () => {
  const [id, setId] = createSignal(0),
    data = createMemo(() => ask("data", "data" + latest(id)));
  await mount(() => (
    <Loading fallback="loading">
      id {id()}, {data()}
    </Loading>
  ));
  await step(() => refresh(data));
  await step(land);
  expect(await step(() => setId(5))).toBe("id 0, data0"); // was: "id 5, data0"
  expect(await rest()).toBe("id 5, data5");
});

test("#5755: A first load shows new data under the old id", async () => {
  const [id, setId] = createSignal(0),
    data = createMemo(() => ask("data", "data" + id()));
  await mount(() => (
    <Loading fallback="loading">
      <i>id {id()}, </i>
      <i>{data()}, </i>
      <i>{latest(data)}</i>
    </Loading>
  ));
  await step(() =>
    act(
      () => setId(3),
      () => refresh(data)
    )
  );
  expect(["loading", "id 3, data3, data3"]).toContain(await step(land)); // was: "id 0, data3, data3"
  expect(await rest()).toBe("id 3, data3, data3");
});

test("#5756: One signal shows as old and new on the same screen under an optimistic update", async () => {
  const [a, setA] = createSignal(0),
    [g, setG] = createOptimistic(0);
  const data = createMemo(() => ask("data", "data" + g())),
    d2 = createMemo(() => ask("d2", "x" + latest(g)));
  createOptimistic(() => d2());
  await mount(() => (
    <Loading fallback="loading">
      a {a()}, <i>{latest(data) + " a " + a()}</i>
    </Loading>
  ));
  await rest();
  await step(() =>
    act(() => {
      setG(2);
      setA(1);
    })
  );
  const s = await step(land);
  expect(s.match(/a (\d), .* a (\d)/)!.slice(1, 3)).toEqual(["1", "1"]); // was: "a 0, data2 a 1"
});

test("#5757: An answer for a pending write shows before the write itself", async () => {
  const [a, setA] = createSignal(0),
    [g, setG] = createOptimistic(0);
  const data = createMemo(() => ask("data", "data" + a() + " " + isPending(g))),
    m = createMemo(() => data());
  await mount(() => (
    <Loading fallback="loading">
      <i>a {a()}, </i>
      <i>{m()}</i>
    </Loading>
  ));
  await rest();
  await step(() =>
    act(
      () => {
        setG(1);
        setA(2);
      },
      () => refresh(data)
    )
  );
  for (let i = 0; i < 4; i++) {
    const s = await step(land);
    expect(s).toMatch(/a (\d), data\1/);
  } // was: "a 0, data2 true"
});

test("#5760: flush() never returns when an action's end writes a value that opens content and refreshes the data it reads", async () => {
  const [open, setOpen] = createSignal(false),
    [guess, setGuess] = createOptimistic(0);
  let end!: () => void;
  await mount(() => {
    const data = createMemo(() => ask("data", "data")),
      Panel = () => <>{data() === "none" ? <b>none</b> : <i>{data()}</i>}</>;
    end = () => {
      setOpen(true);
      refresh(data);
    };
    return <Loading fallback="loading">{latest(open) ? <Panel /> : <s>closed</s>}</Loading>;
  });
  await rest();
  await step(() =>
    act(
      () => setGuess(1),
      () => end()
    )
  );
  expect(await rest()).toBe("data");
});

test("#5761: flush() never returns when an optimistic update opens content that reads another action's pending write", async () => {
  const [page, setPage] = createSignal(0),
    [tab, setTab] = createOptimistic(0);
  await mount(() => {
    const data = createMemo(() => ask("data", "data" + tab()));
    return (
      <Loading fallback="loading">
        <Show when={page()} fallback="no page">
          tab {tab()}
        </Show>
        ,{" "}
        <Switch fallback="none">
          <Match when={tab() === 2}>
            <Own of={page} />
          </Match>
          <Match when={data()}>{data()}</Match>
        </Switch>
      </Loading>
    );
  });
  await rest();
  await step(() => act(() => setTab(1), undefined, "one"));
  await step(() => act(() => setPage(5), undefined, "two"));
  await step(() => act(() => setTab(2), undefined, "three"));
  expect(await rest()).toBe("tab 0, data0");
});

test("#5765: A first load never shows when two overlapping actions change a store", async () => {
  const [list, setList] = createStore([{ id: 2 }, { id: 3 }]);
  await mount(() => {
    const data = createMemo(() => ask("data", "data"));
    return (
      <Loading fallback="loading">
        <p>{data() + " " + list.map(x => x.id).join()}</p>
      </Loading>
    );
  });
  await step(() =>
    act(
      () =>
        setList(l => {
          l.length = 0;
        }),
      undefined,
      "one"
    )
  );
  await step(() =>
    act(
      () =>
        setList(l => {
          l.push({ id: 9 });
        }),
      undefined,
      "two"
    )
  );
  expect(await rest(5)).toBe("data 9");
});

test("#5766: A write during a first load can leave an old answer on screen for good", async () => {
  const [a, setA] = createSignal(0);
  await mount(() => {
    const same = createMemo(() => a()),
      data = createMemo(() => {
        const v = a();
        return ask("data", "data" + v);
      });
    const App = () => (
      <>
        <b>{same() + " " + data()}</b> <Own of={a} />
      </>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await step(() =>
    act(
      () => setA(5),
      () => setA(5)
    )
  );
  await step(() => land("own"));
  await step(() => setA(1));
  expect(await rest(6)).toBe("5 data5 [5]");
});

test("#5767: A filtered list opened by a pending change never shows after an optimistic insert", async () => {
  const [a, setA] = createSignal(0),
    [open, setOpen] = createSignal(false),
    [g, setG] = createOptimistic(0);
  let list: any, setList: any, data: any;
  await mount(() => {
    [list, setList] = createOptimisticStore<{ id: number; n: string }[]>(
      () => {
        const v = a();
        return ask("list", [
          { id: 1, n: "one" + v },
          { id: 3, n: "three" + v }
        ]);
      },
      [],
      { key: "id" }
    );
    const odd = createProjection<{ id: number; n: string }[]>(
      () => list.filter((x: any) => x.id % 2).map((x: any) => ({ id: x.id, n: x.n })),
      [],
      { key: "id" }
    );
    data = createMemo(() => {
      const v = g() + "" + a();
      return ask("data", v);
    });
    const guessed = createMemo(() => g()),
      Rows = () => (
        <ul>
          <Repeat count={odd.length}>{i => <p>{odd[i]?.n} </p>}</Repeat>
        </ul>
      );
    const App = () => (
      <Switch fallback="closed">
        <Match when={open()}>
          <Show when={guessed() === 1} fallback={<Rows />}>
            guess
          </Show>
        </Match>
      </Switch>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await rest();
  await step(() =>
    act(
      () => setA(1),
      () => refresh(data),
      "one act"
    )
  );
  await step(() => land("list"));
  await step(() => {
    setOpen(true);
    setA(4);
  });
  await step(() =>
    act(
      () => {
        setG(4);
        setList((l: any[]) => {
          l.unshift({ id: 4, n: "four" });
        });
      },
      () => refresh(list),
      "two act"
    )
  );
  expect(await rest(6)).toBe("one4 three4");
});

test("#5768: flush() never returns when an optimistic update shows content beside a request that read isPending()", async () => {
  const [a] = createSignal(0),
    [g, setG] = createOptimistic(0);
  await mount(() => {
    const data = createMemo(() => {
      const m = [isPending(a), g()].join();
      return ask("data", "data " + m);
    });
    const App = () => (
      <Show when={isPending(g)} fallback={<p>{data()}</p>}>
        <Own of={g} />
      </Show>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await rest();
  await step(() => act(() => setG(2)));
  expect(await rest(5)).toBe("data false,0");
});

test("#5769: An optimistic update does not open content that a pending change is also opening", async () => {
  const [page, setPage] = createSignal(0),
    [guess, setGuess] = createOptimistic<number | null>(null),
    now = () => guess() ?? page();
  const Page = () => {
    const m = createMemo(() => "open");
    return <b>{m()}</b>;
  };
  await mount(() => {
    const other = createMemo(() => {
      const p = page();
      return ask("other", "other" + p);
    });
    return (
      <Loading fallback="loading">
        page {now()}{" "}
        <Show when={now() > 0} fallback="closed">
          <Page />
        </Show>{" "}
        <i>{other()}</i>
      </Loading>
    );
  });
  await rest();
  await step(() => setPage(2));
  expect(await step(() => act(() => setGuess(1)))).toBe("page 1 open other0");
  expect(await rest()).toBe("page 2 open other2");
});

test("#5770: Content opened through latest() shows before the data it reads", async () => {
  const [a, setA] = createSignal(0);
  await mount(() => {
    const data = createMemo(() => {
      const v = a();
      return ask("data", "data" + v);
    });
    const Text = (p: { of: () => any }) => <i>{p.of()}</i>,
      In = (p: { children?: any }) => <>{p.children}</>;
    const App = () => (
      <>
        <i>{a()}</i>{" "}
        <p>
          {latest(a) ? (
            <In>
              <Text of={a} /> <Text of={data} />
            </In>
          ) : (
            "closed"
          )}
        </p>
      </>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await rest();
  expect(await step(() => setA(5))).toBe("0 closed");
  expect(await rest()).toBe("5 5 data5");
});

test("#5771: A value derived from data keeps an old answer after a refresh and further writes", async () => {
  const [a, setA] = createSignal(0);
  let data: any,
    ver = 0;
  await mount(() => {
    data = createMemo(() => {
      const v = latest(a);
      return ask("data", v + "@" + ver);
    });
    const [g] = createOptimistic(() => data()),
      on = () => g().endsWith("@1");
    const App = () => (
      <>
        <b title={a() + ""} lang={data()}>
          {a()}
        </b>{" "}
        <Show when={on()} fallback="none">
          <i>{g()}</i>
        </Show>
      </>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await rest();
  await step(() => {
    ver++;
    refresh(data);
  });
  await step(() => land("data"));
  for (const v of [3, 0, 5]) await step(() => setA(v));
  expect(await rest(5)).toBe("5 5@1");
});

test("#5772: Content opened by a write shows with the old answer when its request reads isPending() of the write", async () => {
  const [a, setA] = createSignal(0);
  await mount(() => {
    const data = createMemo(() => {
      const v = a(),
        busy = isPending(a);
      return ask("data", v + (busy ? " busy" : ""));
    });
    const App = () => (
      <>
        <i>{a()}</i> <p>{a() ? <i>[{data()}]</i> : "closed"}</p>
      </>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await rest();
  const seen = [await step(() => act(() => setA(2)))];
  for (let i = 0; i < 4; i++) seen.push(await step(land));
  for (const s of seen) expect(s).toMatch(/^(0 closed|2 \[2.*)$/);
});

test("#5776: A request keeps the answer for a value that was taken back", async () => {
  const [a, setA] = createSignal(0),
    [b, setB] = createSignal(0);
  await mount(() => {
    const both = createMemo(() => [isPending(b), a()].join());
    const App = () => {
      const data = createMemo(() => {
        const v = latest(both) + " " + a();
        return ask("data", v);
      });
      return <i>{data()}</i>;
    };
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await rest();
  await step(() => setA(5));
  await step(() => {
    setA(0);
    setB(5);
  });
  expect(await rest(5)).toBe("false,0 0");
});

test("#5785: flush() never returns when an optimistic update closes content that reads latest()", async () => {
  const [a] = createSignal("a");
  const [b] = createSignal("b");
  const [open, setOpen] = createOptimistic(false);
  let data: any;
  await mount(() => {
    data = createMemo(() => ask("data", a()));
    return (
      <Loading fallback="loading">
        <Show when={open()} fallback="closed">
          <Own of={() => data() + latest(b)} />
        </Show>
        <Own of={() => isPending(open)} />
      </Loading>
    );
  });
  await rest();
  await step(() =>
    act(
      () => setOpen(true),
      () => refresh(data)
    )
  );
  expect(await rest(6)).toBe("closed[false]");
});

test("#5786: An effect in a new row gets undefined for a value that has one", async () => {
  const [ids, setIds] = createSignal([1]);
  const [count, setCount] = createOptimistic<number | null>(null);
  const [note, setNote] = createOptimistic<string | null>(null);
  const labels: any[] = [];
  let data: any,
    asked = 0;
  const Row = (p: { id: number }) => {
    const price = createMemo(() => ask("price", p.id + "$" + (count() ?? 0)));
    const label = createMemo(() => ({ text: p.id + ":" + (count() ?? 0) + (note() ?? "") }));
    createRenderEffect(label, l => {
      labels.push(l && l.text);
    });
    return <li>{price()}</li>;
  };
  await mount(() => {
    data = createMemo(() => ask("data", ++asked));
    return (
      <>
        <p>{data()}</p>
        <p>{note()}</p>
        <For each={ids()}>{id => <Row id={id} />}</For>
      </>
    );
  });
  await rest();
  act(
    () => setCount(0),
    () => refresh(data)
  );
  flush();
  refresh(data);
  flush();
  setIds([]);
  flush();
  act(() => setNote(""));
  flush();
  setIds([3]);
  flush();
  await step(() => {
    land("act");
    land();
  });
  await rest();
  expect(labels.includes(undefined)).toBe(false);
  expect(labels.at(-1)).toBe("3:0");
});

test("#5754: a write shows before a second request for it", async () => {
  const [a, setA] = createSignal(0);
  let data: any;
  await mount(() => {
    data = createMemo(() => {
      const v = latest(a) + " " + a();
      return ask("data", v);
    });
    const App = () => (
      <>
        <i>{a()}</i> <Memo of={data} />
      </>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await step(() => refresh(data));
  await step(() => land("data"));
  expect(await step(() => setA(3))).toBe("0 0 0");
  expect(await rest()).toBe("3 3 3");
});

// These two froze the page.

test("#5791: a guess beside a refresh of a list a projection reads, before the first answer", async () => {
  const [guess, setGuess] = createOptimistic(0);
  let list: any;
  await mount(() => {
    [list] = createOptimisticStore<any[]>(() => ask("list", [{ id: 1 }, { id: 2 }]), []);
    const odd = createProjection<any[]>(d => {
      d.splice(0, d.length, ...list.filter((x: any) => x.id % 2).map((x: any) => ({ id: x.id })));
    }, []);
    const data = createMemo(() => {
      const v = guess() + ":" + odd.map(x => x.id).join();
      return ask("data", v);
    });
    return <Loading fallback="loading">{data()}</Loading>;
  });
  await step(() =>
    act(
      () => setGuess(1),
      () => refresh(list)
    )
  );
  expect(await rest(6)).toBe("0:1");
});

test("#5792: a write read by `isPending` beside content an action opens", async () => {
  const [open, setOpen] = createSignal(0);
  const [n, setN] = createSignal(0);
  await mount(() => {
    const data = createMemo(() => {
      const busy = isPending(n);
      return ask("data", busy);
    });
    const App = () => (
      <Show when={open()} keyed fallback="closed">
        {v => (
          <>
            {v} <b title={String(open())} lang={String(isPending(data))} />
          </>
        )}
      </Show>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  await step(() => act(() => setOpen(1)));
  await step(() => setN(1));
  expect(await rest(6)).toBe("1");
});

// These two were also wrong on 2.0.6.

test("a write after two that cancel out is not lost", async () => {
  const [n, setN] = createSignal(0);
  await mount(() => {
    const data = createMemo(() => {
      const v = n();
      return ask("data", "data" + v);
    });
    return (
      <Loading fallback="loading">
        {n()} {data()}
      </Loading>
    );
  });
  await rest();
  await step(() => setN(2));
  await step(() => {
    setN(5);
    setN(2);
  });
  await step(() => setN(3));
  expect(await rest(5)).toBe("3 data3");
});

test("a first load under an inner boundary shows one value", async () => {
  const [a, setA] = createSignal(0);
  let data: any;
  await mount(() => {
    data = createMemo(() => {
      const v = a();
      return ask("data", v);
    });
    const In = () => (
      <>
        <i>{data()}</i> <Own of={data} />
      </>
    );
    const App = () => (
      <>
        <i>{a()}</i> <i>{data()}</i>{" "}
        <Loading fallback="inner">
          <In />
        </Loading>
      </>
    );
    return (
      <Loading fallback="loading">
        <App />
      </Loading>
    );
  });
  const seen = [
    await step(() =>
      act(
        () => setA(2),
        () => refresh(data)
      )
    )
  ];
  for (let i = 0; i < 4; i++) seen.push(await step(land));
  for (const s of seen) expect(s).toMatch(/^(loading|0 0 .*|2 2 .*)$/);
});
