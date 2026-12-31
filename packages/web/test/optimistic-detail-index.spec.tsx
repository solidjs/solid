/** @jsxImportSource @solidjs/web */
import { expect, test } from "vitest";
import {
  For,
  Show,
  action,
  createMemo,
  createOptimisticStore,
  createSignal,
  flush,
  refresh
} from "solid-js";
import { render } from "@solidjs/web";

type Card = { id: number; title: string };

async function settle() {
  for (let i = 0; i < 6; i++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    flush();
  }
}

test("a moved card's detail reads the column and index from the same frame", async () => {
  let loadCards!: (cards: Card[]) => void;
  let loadItems!: (text: string) => void;
  let reask!: () => void;
  let move!: () => void;
  const cards = () => [
    { id: 1, title: "Write" },
    { id: 2, title: "Fix" }
  ];

  function App() {
    const [answer] = createSignal(() => new Promise<Card[]>(r => (loadCards = r)), {
      loadingValue: []
    });
    const [todo, setTodo] = createOptimisticStore(() => answer(), [] as Card[], { key: "id" });
    const [doing, setDoing] = createOptimisticStore(
      () => [{ id: 3, title: "Review" }],
      [] as Card[],
      { key: "id" }
    );
    const [items] = createSignal(() => new Promise<string>(r => (loadItems = r)), {
      loadingValue: ""
    });
    const find = (rows: Card[]) => rows.findIndex(row => row.id === 1);
    const column = createMemo(() => (find(todo) >= 0 ? todo : doing));
    const index = createMemo(() => find(column()));
    reask = () => {
      refresh(items);
      refresh(answer);
    };
    move = action(function* () {
      const first = { ...todo[0] };
      setTodo(rows => rows.filter(row => row.id !== 1));
      setDoing(rows => [...rows, first]);
      yield new Promise<void>(() => {});
    });
    return (
      <>
        <ul>
          <For each={todo}>{row => <li>{row.title}</li>}</For>
        </ul>
        <Show when={index() >= 0}>
          <h2>{column()[index()]?.title}</h2>
          <p>{items()}</p>
        </Show>
      </>
    );
  }

  const root = document.createElement("div");
  const dispose = render(() => <App />, root);
  const title = () => root.querySelector("h2")?.textContent;
  try {
    flush();
    await settle();
    loadCards(cards());
    await settle();
    loadItems("1 of 2");
    await settle();
    expect(title()).toBe("Write");

    reask();
    await settle();
    loadCards(cards());
    await settle();
    move();
    await settle();
    expect(root.querySelector("ul")?.textContent).toBe("Fix");
    expect(title()).toBe("Write");
  } finally {
    dispose();
  }
});
