import {
  action,
  createErrorBoundary,
  createLoadingBoundary,
  createMemo,
  createOptimistic,
  createRenderEffect,
  createRoot,
  createSignal,
  flush,
  isPending,
  latest,
  resetErrorHalt
} from "../src/index.js";

afterEach(() => resetErrorHalt());

const settled = () => new Promise(resolve => setTimeout(resolve, 0));

// <Errored fallback={e => e().message}>
//   <Loading fallback="loading">{isPending(user)} {latest(user)}</Loading>
//   {posts()}
// </Errored>
for (const saving of [false, true])
  it(`two loads that fail together show the error${saving ? " while a save shows its guess" : ""} (D-41, F-6)`, async () => {
    let failUser!: (error: Error) => void;
    let failPosts!: (error: Error) => void;
    let shown: unknown;
    let setSaved!: (value: boolean) => void;
    const dispose = createRoot(dispose => {
      const [, set] = createOptimistic(false);
      setSaved = set;
      const content = createErrorBoundary(
        () => {
          const loading = createLoadingBoundary(
            () => {
              const user = createMemo(
                () => new Promise<string>((_, reject) => (failUser = reject))
              );
              createRenderEffect(
                () => `${isPending(user)} ${latest(user)}`,
                () => {}
              );
              return "user";
            },
            () => "loading"
          );
          createRenderEffect(loading, () => {});
          const posts = createMemo(() => new Promise<string>((_, reject) => (failPosts = reject)));
          createRenderEffect(posts, () => {});
          return "content";
        },
        error => (error() as Error).message
      );
      createRenderEffect(content, value => void (shown = value));
      return dispose;
    });
    flush();
    await settled();
    let finish!: () => void;
    if (saving) {
      action(function* () {
        setSaved(true);
        yield new Promise<void>(resolve => (finish = resolve));
      })();
      flush();
      await settled();
    }

    failUser(new Error("user failed"));
    failPosts(new Error("posts failed"));
    await settled();
    flush();
    expect(shown).toMatch(/failed$/);
    finish?.();
    await settled();
    expect(shown).toMatch(/failed$/);
    dispose();
  });

// <Errored fallback={e => e().message}>
//   <Show when={draft()}><Row /></Show> <Show when={saved()}><Row /></Show>
// </Errored>, both rows mounted by one action, both loads failing.
it("a fallback always gets the error it shows, whichever load failed first (D-34, D-41)", async () => {
  const failures: ((error: Error) => void)[] = [];
  let shown: unknown;
  let save!: () => Promise<unknown>;
  const dispose = createRoot(dispose => {
    const [draft, setDraft] = createOptimistic(false);
    const [saved, setSaved] = createSignal(false);
    const load = () => new Promise<string>((_, reject) => failures.push(reject));
    save = action(function* () {
      setDraft(true);
      setSaved(true);
      yield load();
    });
    const content = createErrorBoundary(
      () => {
        for (const when of [draft, saved])
          createRenderEffect(
            createMemo(() => {
              if (when()) createRenderEffect(createMemo(load), () => {});
              return when();
            }),
            () => {}
          );
        return "content";
      },
      error => (error() as Error).message
    );
    createRenderEffect(content, value => void (shown = value));
    return dispose;
  });
  flush();
  save().catch(() => {});
  flush();
  await settled();

  for (const fail of failures) fail(new Error("failed"));
  await settled();
  flush();
  await settled();
  expect(shown).toBe("failed");
  dispose();
});

// <Errored fallback={e => e().message}><User id={id()} /></Errored>, `id` guessed by a save.
it("a fallback gets the load's error when the save ends as its load fails (D-34, D-41)", async () => {
  const requests: PromiseWithResolvers<string>[] = [];
  const saved = Promise.withResolvers<void>();
  const errors: unknown[] = [];
  const offline = new Error("offline");
  let save!: () => Promise<unknown>;
  const dispose = createRoot(dispose => {
    const [id, setId] = createOptimistic(1);
    save = action(function* () {
      setId(2);
      yield saved.promise;
    });
    const content = createErrorBoundary(
      () => {
        const user = createMemo(() => {
          id();
          requests.push(Promise.withResolvers());
          return requests.at(-1)!.promise;
        });
        createRenderEffect(user, () => {});
        return "content";
      },
      error => {
        errors.push(error());
        return "failed";
      }
    );
    createRenderEffect(content, () => {});
    return dispose;
  });
  flush();
  requests[0].resolve("one");
  await settled();
  save().catch(() => {});
  flush();
  await settled();
  requests[1].reject(offline);
  saved.resolve();
  await settled();
  flush();
  expect(errors.length).toBeGreaterThan(0);
  expect(new Set(errors)).toEqual(new Set([offline]));
  dispose();
});
