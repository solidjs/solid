import { expect, it } from "vitest";
import {
  action,
  createDeferred,
  createEffect,
  createLoadingBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush
} from "../src/index.js";

async function settle() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
  flush();
}

it.each([
  ["createMemo", createMemo],
  ["createDeferred", createDeferred]
] as const)(
  "%s: a user effect waits for the action on its first answer (D-25)",
  async (_name, createAsync) => {
    const [key, setKey] = createSignal(0);
    const initial = Promise.withResolvers<string>();
    const answer = Promise.withResolvers<string>();
    const gate = Promise.withResolvers<void>();
    const log: string[] = [];
    const dispose = createRoot(dispose => {
      const source = createAsync(() => (key() === 0 ? initial.promise : answer.promise));
      createEffect(source, value => void log.push(`effect: ${value}`));
      createRenderEffect(key, value => void log.push(`render: ${value}`));
      return dispose;
    });

    const done = action(function* () {
      setKey(1);
      yield gate.promise;
    })();

    try {
      await settle();
      expect(log).toEqual(["render: 0"]);
      answer.resolve("new");
      await settle();
      expect(log).toEqual(["render: 0"]);

      gate.resolve();
      await done;
      await settle();
      expect(log).toEqual(["render: 0", "render: 1", "effect: new"]);

      initial.resolve("obsolete");
      await settle();
      expect(log).toEqual(["render: 0", "render: 1", "effect: new"]);
    } finally {
      dispose();
      gate.resolve();
      await done;
    }
  }
);

it("an effect-only first load does not keep an action or unrelated work pending (D-6, D-25)", async () => {
  const [key, setKey] = createSignal(0);
  const [other, setOther] = createSignal(0);
  const initial = Promise.withResolvers<string>();
  const answer = Promise.withResolvers<string>();
  const gate = Promise.withResolvers<void>();
  const log: string[] = [];
  const dispose = createRoot(dispose => {
    const source = createMemo(() => (key() === 0 ? initial.promise : answer.promise));
    createEffect(source, value => void log.push(`effect: ${value}`));
    createEffect(other, value => void log.push(`other: ${value}`));
    createRenderEffect(key, value => void log.push(`render: ${value}`));
    return dispose;
  });
  flush();
  const done = action(function* () {
    setKey(1);
    yield gate.promise;
  })();

  try {
    await settle();
    setOther(1);
    await settle();
    expect(log).toEqual(["render: 0", "other: 0", "other: 1"]);

    gate.resolve();
    await done;
    await settle();
    expect(log).toEqual(["render: 0", "other: 0", "other: 1", "render: 1"]);

    answer.resolve("new");
    await settle();
    expect(log).toEqual(["render: 0", "other: 0", "other: 1", "render: 1", "effect: new"]);
  } finally {
    dispose();
    gate.resolve();
    await done;
  }
});

it("a rejected first answer reaches the effect's error handler only after its action commits (D-41)", async () => {
  const [key, setKey] = createSignal(0);
  const initial = Promise.withResolvers<string>();
  const answer = Promise.withResolvers<string>();
  const gate = Promise.withResolvers<void>();
  const error = new Error("first answer failed");
  const log: unknown[] = [];
  const dispose = createRoot(dispose => {
    const source = createMemo(() => (key() === 0 ? initial.promise : answer.promise));
    createEffect(source, {
      effect: value => void log.push(value),
      error: err => void log.push(err)
    });
    return dispose;
  });
  flush();
  const done = action(function* () {
    setKey(1);
    yield gate.promise;
  })();

  try {
    await settle();
    answer.reject(error);
    await settle();
    expect(log).toEqual([]);

    gate.resolve();
    await done;
    await settle();
    expect(log).toEqual([error]);
  } finally {
    dispose();
    gate.resolve();
    await done;
  }
});

it("an answer superseded by a newer question within the action never reaches the effect (D-25)", async () => {
  const [key, setKey] = createSignal(0);
  const first = Promise.withResolvers<string>();
  const second = Promise.withResolvers<string>();
  const third = Promise.withResolvers<string>();
  const advance = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const log: string[] = [];
  const dispose = createRoot(dispose => {
    const source = createMemo(() => [first.promise, second.promise, third.promise][key()]);
    createEffect(source, value => void log.push(value));
    return dispose;
  });
  flush();
  const done = action(function* () {
    setKey(1);
    yield advance.promise;
    setKey(2);
    yield finish.promise;
  })();

  try {
    await settle();
    second.resolve("obsolete");
    await settle();
    expect(log).toEqual([]);

    advance.resolve();
    await settle();
    expect(log).toEqual([]);

    finish.resolve();
    await done;
    await settle();
    expect(log).toEqual([]);

    third.resolve("current");
    await settle();
    expect(log).toEqual(["current"]);
  } finally {
    dispose();
    advance.resolve();
    finish.resolve();
    await done;
  }
});

it("a Loading fallback can reveal before a held first answer's user effect runs (D-6, D-25)", async () => {
  const [key, setKey] = createSignal(0);
  const initial = Promise.withResolvers<string>();
  const answer = Promise.withResolvers<string>();
  const gate = Promise.withResolvers<void>();
  const log: string[] = [];
  const dispose = createRoot(dispose => {
    const source = createMemo(() => (key() === 0 ? initial.promise : answer.promise));
    const display = createLoadingBoundary(source, () => "loading");
    const derived = createMemo(() => source().toUpperCase());
    createRenderEffect(display, value => void log.push(`render: ${value}`));
    createEffect(derived, value => void log.push(`effect: ${value}`));
    return dispose;
  });
  flush();
  const done = action(function* () {
    setKey(1);
    yield gate.promise;
  })();

  try {
    await settle();
    expect(log).toEqual(["render: loading"]);

    answer.resolve("new");
    await settle();
    expect(log).toEqual(["render: loading", "render: new"]);

    gate.resolve();
    await done;
    await settle();
    expect(log).toEqual(["render: loading", "render: new", "effect: NEW"]);
  } finally {
    dispose();
    gate.resolve();
    await done;
  }
});

it("a held first answer still waits when its action merges with another action (D-9, D-25)", async () => {
  const [key, setKey] = createSignal(0);
  const [, setShared] = createSignal(0);
  const initial = Promise.withResolvers<string>();
  const answer = Promise.withResolvers<string>();
  const firstGate = Promise.withResolvers<void>();
  const secondGate = Promise.withResolvers<void>();
  const log: string[] = [];
  const dispose = createRoot(dispose => {
    const source = createMemo(() => (key() === 0 ? initial.promise : answer.promise));
    createEffect(source, value => void log.push(value));
    return dispose;
  });
  flush();
  const firstDone = action(function* () {
    setKey(1);
    setShared(1);
    yield firstGate.promise;
  })();

  await settle();
  const secondDone = action(function* () {
    setShared(2);
    yield secondGate.promise;
  })();

  try {
    await settle();
    firstGate.resolve();
    await firstDone;
    answer.resolve("new");
    await settle();
    expect(log).toEqual([]);

    secondGate.resolve();
    await secondDone;
    await settle();
    expect(log).toEqual(["new"]);
  } finally {
    dispose();
    firstGate.resolve();
    secondGate.resolve();
    await Promise.all([firstDone, secondDone]);
  }
});

it("an effect mounted after the first answer waits, unless it is disposed first (D-25)", async () => {
  const [key, setKey] = createSignal(0);
  const initial = Promise.withResolvers<string>();
  const answer = Promise.withResolvers<string>();
  const gate = Promise.withResolvers<void>();
  const log: string[] = [];
  const { source, dispose } = createRoot(dispose => {
    const source = createMemo(() => (key() === 0 ? initial.promise : answer.promise));
    const display = createLoadingBoundary(source, () => "loading");
    createRenderEffect(display, value => void log.push(`render: ${value}`));
    return { source, dispose };
  });
  flush();
  const done = action(function* () {
    setKey(1);
    yield gate.promise;
  })();
  let disposeEffect: (() => void) | undefined;
  let disposeCancelled: (() => void) | undefined;

  try {
    await settle();
    answer.resolve("new");
    await settle();
    expect(log).toEqual(["render: loading", "render: new"]);

    disposeEffect = createRoot(dispose => {
      createEffect(source, value => void log.push(`effect: ${value}`));
      return dispose;
    });
    disposeCancelled = createRoot(dispose => {
      createEffect(source, value => void log.push(`cancelled: ${value}`));
      return dispose;
    });
    await settle();
    expect(log).toEqual(["render: loading", "render: new"]);

    disposeCancelled();
    disposeCancelled = undefined;
    gate.resolve();
    await done;
    await settle();
    expect(log).toEqual(["render: loading", "render: new", "effect: new"]);
  } finally {
    disposeCancelled?.();
    disposeEffect?.();
    dispose();
    gate.resolve();
    await done;
  }
});
