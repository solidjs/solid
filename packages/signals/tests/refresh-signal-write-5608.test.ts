import { describe, expect, it } from "vitest";
import {
  action,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  refresh
} from "../src/index.js";

const wait = () => new Promise<void>(r => setTimeout(r, 5));

describe("#5608: signal write during an unrelated refresh()", () => {
  it("shows a plain signal write immediately when a memo reads both the signal and a refreshing source, then updates when refresh lands", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    const screen: { search?: string; rows?: string } = {};
    const [search, setSearch] = createSignal("");
    const people = createMemo(() => new Promise<string[]>(r => answers.push(r)));

    const dispose = createRoot(dispose => {
      const shown = createMemo(() =>
        people()
          .filter(name => name.includes(search()))
          .join(", ")
      );
      createRenderEffect(search, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["ann", "bob"]);
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      const refreshed = refresh(people);
      flush();
      setSearch("a");
      flush();
      await wait();

      expect(screen).toEqual({ search: "a", rows: "ann" });

      answers.shift()!(["alice", "ann", "bob"]);
      await refreshed;
      await wait();

      expect(screen).toEqual({ search: "a", rows: "alice, ann" });
    } finally {
      dispose();
    }
  });

  it("shows a plain signal write immediately through a multi-memo chain over a refreshing source", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    const screen: { search?: string; rows?: string } = {};
    const [search, setSearch] = createSignal("");
    const people = createMemo(() => new Promise<string[]>(r => answers.push(r)));

    const dispose = createRoot(dispose => {
      const sorted = createMemo(() => [...people()].sort());
      const shown = createMemo(() =>
        sorted()
          .filter(name => name.includes(search()))
          .join(", ")
      );
      createRenderEffect(search, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["bob", "ann"]);
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      const refreshed = refresh(people);
      flush();
      setSearch("b");
      flush();
      await wait();

      expect(screen).toEqual({ search: "b", rows: "bob" });

      answers.shift()!(["bea", "ann", "bob"]);
      await refreshed;
      await wait();

      expect(screen).toEqual({ search: "b", rows: "bea, bob" });
    } finally {
      dispose();
    }
  });

  it("still holds a plain signal write when the async memo is asking a new question", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    const screen: { search?: string; rows?: string } = {};
    const [group, setGroup] = createSignal("a");
    const [search, setSearch] = createSignal("");
    const people = createMemo(() => {
      group();
      return new Promise<string[]>(r => answers.push(r));
    });

    const dispose = createRoot(dispose => {
      const shown = createMemo(() =>
        people()
          .filter(name => name.includes(search()))
          .join(", ")
      );
      createRenderEffect(search, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["ann", "bob"]);
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      setGroup("b");
      flush();
      setSearch("a");
      flush();
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      answers.shift()!(["amy", "bob"]);
      await wait();

      expect(screen).toEqual({ search: "a", rows: "amy" });
    } finally {
      dispose();
    }
  });

  it("still holds a plain signal write when a memo reads a held signal alongside a refreshing source", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    let releaseAction!: () => void;
    const screen: { search?: string; rows?: string } = {};
    const [prefix, setPrefix] = createSignal("");
    const [search, setSearch] = createSignal("");
    const people = createMemo(() => new Promise<string[]>(r => answers.push(r)));

    const dispose = createRoot(dispose => {
      const shown = createMemo(() =>
        people()
          .filter(name => name.includes(search()))
          .map(name => `${prefix()}${name}`)
          .join(", ")
      );
      createRenderEffect(search, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["ann", "bob"]);
      await wait();

      const act = action(function* () {
        setPrefix("!");
        refresh(people);
        yield new Promise<void>(r => {
          releaseAction = r;
        });
      });
      const done = act();
      flush();

      setSearch("a");
      flush();
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      releaseAction();
      answers.shift()!(["ann", "bob"]);
      await done;
      await wait();

      expect(screen).toEqual({ search: "a", rows: "!ann" });
    } finally {
      dispose();
    }
  });

  it("does not keep an ended optimistic guess on screen while an unrelated refresh() is still in flight", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    let releaseAction!: () => void;
    const screen: { search?: string; rows?: string } = {};
    const [search, setSearch] = createSignal("");
    const [optSearch, setOptSearch] = createOptimistic(search);
    const people = createMemo(() => new Promise<string[]>(r => answers.push(r)));

    const dispose = createRoot(dispose => {
      const shown = createMemo(() =>
        people()
          .filter(name => name.includes(optSearch()))
          .join(", ")
      );
      createRenderEffect(optSearch, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["ann", "bob"]);
      await wait();

      const refreshed = refresh(people);
      flush();

      const act = action(function* () {
        setOptSearch("a");
        yield new Promise<void>(r => {
          releaseAction = r;
        });
      });
      const done = act();
      flush();
      await wait();

      expect(screen).toEqual({ search: "a", rows: "ann" });

      releaseAction();
      await done;
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      answers.shift()!(["ann", "bob"]);
      await refreshed;
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });
    } finally {
      dispose();
    }
  });

  for (const order of ["refresh-first", "new-question-first"] as const) {
    it(`still holds a plain signal write when refresh() shares a flush with a new question (${order})`, async () => {
      const peopleAnswers: Array<(rows: string[]) => void> = [];
      const teamAnswers: Array<(rows: string[]) => void> = [];
      const screen: { search?: string; rows?: string } = {};
      const [group, setGroup] = createSignal("t1");
      const [search, setSearch] = createSignal("");
      const people = createMemo(() => new Promise<string[]>(r => peopleAnswers.push(r)));
      const teams = createMemo(() => {
        group();
        return new Promise<string[]>(r => teamAnswers.push(r));
      });

      const dispose = createRoot(dispose => {
        const shown = createMemo(() => {
          const p = order === "refresh-first" ? people() : teams();
          const t = order === "refresh-first" ? teams() : people();
          const list = order === "refresh-first" ? p : t;
          const extra = order === "refresh-first" ? t : p;
          return `${list.filter(name => name.includes(search())).join(", ")} | ${extra.join(", ")}`;
        });
        createRenderEffect(search, value => {
          screen.search = value;
        });
        createRenderEffect(shown, value => {
          screen.rows = value;
        });
        return dispose;
      });

      try {
        flush();
        if (order === "refresh-first") {
          peopleAnswers.shift()!(["ann", "bob"]);
          await wait();
          teamAnswers.shift()!(["core"]);
        } else {
          teamAnswers.shift()!(["core"]);
          await wait();
          peopleAnswers.shift()!(["ann", "bob"]);
        }
        await wait();

        expect(screen).toEqual({ search: "", rows: "ann, bob | core" });

        refresh(people);
        setGroup("t2");
        flush();
        setSearch("a");
        flush();
        await wait();

        expect(screen).toEqual({ search: "", rows: "ann, bob | core" });

        if (order === "refresh-first") {
          peopleAnswers.shift()!(["ann", "bob"]);
          teamAnswers.shift()!(["ops"]);
        } else {
          teamAnswers.shift()!(["ops"]);
          await wait();
          peopleAnswers.shift()!(["ann", "bob"]);
        }
        await wait();

        expect(screen).toEqual({ search: "a", rows: "ann | ops" });
      } finally {
        dispose();
      }
    });
  }

  it("still holds a plain signal write when refresh() is called inside an action with no other writes", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    let releaseAction!: () => void;
    const screen: { search?: string; rows?: string } = {};
    const [search, setSearch] = createSignal("");
    const people = createMemo(() => new Promise<string[]>(r => answers.push(r)));

    const dispose = createRoot(dispose => {
      const shown = createMemo(() =>
        people()
          .filter(name => name.includes(search()))
          .join(", ")
      );
      createRenderEffect(search, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["ann", "bob"]);
      await wait();

      const act = action(function* () {
        refresh(people);
        yield new Promise<void>(r => {
          releaseAction = r;
        });
      });
      const done = act();
      flush();

      setSearch("a");
      flush();
      await wait();

      expect(screen).toEqual({ search: "", rows: "ann, bob" });

      releaseAction();
      answers.shift()!(["ann", "bob"]);
      await done;
      await wait();

      expect(screen).toEqual({ search: "a", rows: "ann" });
    } finally {
      dispose();
    }
  });

  it("re-derives with the refreshed value when an action later adopts the refresh hold", async () => {
    const answers: Array<(rows: string[]) => void> = [];
    let releaseAction!: () => void;
    const screen: { search?: string; rows?: string } = {};
    const [search, setSearch] = createSignal("");
    const people = createMemo(() => new Promise<string[]>(r => answers.push(r)));

    const dispose = createRoot(dispose => {
      const shown = createMemo(() =>
        people()
          .filter(name => name.includes(search()))
          .join(", ")
      );
      createRenderEffect(search, value => {
        screen.search = value;
      });
      createRenderEffect(shown, value => {
        screen.rows = value;
      });
      return dispose;
    });

    try {
      flush();
      answers.shift()!(["ann", "bob"]);
      await wait();

      const refreshed = refresh(people);
      flush();
      setSearch("a");
      flush();
      await wait();

      expect(screen).toEqual({ search: "a", rows: "ann" });

      const act = action(function* () {
        const p = new Promise<void>(r => {
          releaseAction = r;
        });
        yield refresh(people);
        yield p;
      });
      const done = act();
      flush();
      await wait();

      expect(screen).toEqual({ search: "a", rows: "ann" });
      expect(answers).toHaveLength(2);

      answers.shift()!(["alice", "ann", "bob"]);
      await wait();
      answers.shift()!(["alice", "ann", "bob"]);
      releaseAction();
      await Promise.all([refreshed, done]);
      await wait();

      expect(screen).toEqual({ search: "a", rows: "alice, ann" });
    } finally {
      dispose();
    }
  });
});
