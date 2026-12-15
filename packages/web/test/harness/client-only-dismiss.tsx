/**
 * @jsxImportSource @solidjs/web
 *
 * A `clientOnly` widget beside a streamed boundary the client removes before
 * its fragment arrives. Compiled with both generates: the server spec
 * (test/server/client-only-dismiss.gen.spec.tsx) writes the chunks the client
 * spec (test/hydration/client-only-dismiss.spec.tsx) replays.
 */
import { createMemo, createSignal, Loading, Show } from "solid-js";
import { clientOnly } from "@solidjs/web";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

const Widget = clientOnly(() => Promise.resolve({ default: () => <em>widget</em> }));

export function createDismissApp() {
  const [open, setOpen] = createSignal(true);

  function Preview() {
    const data = createMemo(async () => {
      await sleep(20);
      return "preview-data";
    });
    return <b>{data()}</b>;
  }

  function App() {
    return (
      <main>
        <Show when={open()}>
          <Loading fallback={<i>preview-loading</i>}>
            <Preview />
          </Loading>
        </Show>
        <Widget fallback={<p>widget-fallback</p>} />
      </main>
    );
  }

  return { App, dismiss: () => setOpen(false) };
}
