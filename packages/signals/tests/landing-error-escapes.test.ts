import {
  createErrorBoundary,
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  onCleanup,
  resetErrorHalt
} from "../src/index.js";

// F-12: an error no boundary takes halts, and its cause reaches the host. Raised
// by the flush an answer runs, it is not that answer's own failure.
const unhandled: unknown[] = [];
const onUnhandled = (error: unknown) => void unhandled.push(error);

beforeEach(() => {
  unhandled.length = 0;
  process.on("unhandledRejection", onUnhandled);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  process.off("unhandledRejection", onUnhandled);
  vi.restoreAllMocks();
  resetErrorHalt();
});

const settled = () => new Promise(resolve => setTimeout(resolve, 0));
const failure = new Error("failure");

const readers: Record<string, (data: () => number | undefined) => void> = {
  "a render effect's compute": data =>
    createRenderEffect(
      () => {
        if (data() === 1) throw failure;
      },
      () => {}
    ),
  "a render effect's callback": data =>
    createRenderEffect(data, value => {
      if (value === 1) throw failure;
    }),
  "a memo": data =>
    createRenderEffect(
      createMemo(() => {
        if (data() === 1) throw failure;
      }),
      () => {}
    )
};
const sources: Record<string, (value: Promise<number>) => any> = {
  promise: value => value,
  stream: async function* (value) {
    yield await value;
  },
  "promise of a stream": async value =>
    (async function* () {
      yield await value;
    })()
};

for (const [reader, read] of Object.entries(readers))
  for (const [source, open] of Object.entries(sources))
    it(`an error ${reader} throws as a ${source} lands reaches the host (F-12)`, async () => {
      const request = Promise.withResolvers<number>();
      const dispose = createRoot(dispose => {
        read(createMemo(() => open(request.promise)));
        return dispose;
      });
      flush();
      request.resolve(1);
      await settled();
      expect(unhandled).toEqual([failure]);
      dispose();
    });

it("a cleanup that throws as a promise lands does not fail the promise (F-12)", async () => {
  const request = Promise.withResolvers<number>();
  const [count, setCount] = createSignal(0);
  const shown: unknown[] = [];
  const dispose = createRoot(dispose => {
    const data = createMemo(() => request.promise);
    const view = createErrorBoundary(data, () => "failed");
    createRenderEffect(view, value => void shown.push(value));
    createRenderEffect(count, value => void shown.push(value));
    createMemo(() => {
      onCleanup(() => {
        throw failure;
      });
      return data();
    });
    return dispose;
  });
  flush();
  shown.length = 0;
  request.resolve(1);
  await settled();
  expect(unhandled).toEqual([failure]);
  setCount(2);
  flush();
  expect(shown).toEqual([1, 2]);
  try {
    dispose();
  } catch {}
});
