import {
  createMemo,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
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

it("a first error held with its frame reaches the host when the frame lands (F-12, D-41)", async () => {
  const requests = [Promise.withResolvers<number>(), Promise.withResolvers<number>()];
  const [label, setLabel] = createSignal("a");
  const shown: unknown[] = [];
  const dispose = createRoot(dispose => {
    createRenderEffect(label, value => void shown.push(value));
    for (const { promise } of requests)
      createRenderEffect(
        createMemo(() => promise),
        value => void shown.push(value)
      );
    return dispose;
  });
  flush();
  requests[0].reject(failure);
  await settled();
  setLabel("b");
  flush();
  expect(unhandled).toEqual([]);
  expect(shown).toEqual(["a", "b"]);
  requests[1].resolve(1);
  await settled();
  expect(unhandled).toEqual([failure]);
  dispose();
});
