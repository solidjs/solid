/**
 * @jsxImportSource @solidjs/web
 *
 * #5223: an `<Errored>` whose content is more than the `<Loading>` that
 * fails, the failure landing after the shell is out. The server has no
 * outcome to draw at the `<Loading>`'s position (the Errored's markup is
 * already sent), so it swaps nothing in: the `<Loading>` fallback stays
 * until the hydrating client renders the Errored fallback over it, instead
 * of a blank in its place. Only the `pl-*` markers go, as a swap would take
 * them. The hydration side is the harness scenario
 * `errored-section-loading-postflush-rejection-4287`.
 */
import { describe, expect, test } from "vitest";
import { createMemo, Errored, Loading } from "solid-js";
import { recordStream } from "./artifact-recorder.js";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const strip = (html: string) => html.replace(/<script[\s\S]*?<\/script>/g, "");

function App(props: { sibling?: boolean; direct?: boolean; bare?: boolean; reason?: unknown }) {
  // Rejects after the shell (nothing else holds it).
  const user = createMemo(async (): Promise<string> => {
    await sleep(5);
    throw "reason" in props ? props.reason : new Error("no user");
  });
  const loading = () => (
    <Loading fallback={<i>loading</i>}>
      <u>{user()}</u>
    </Loading>
  );
  if (props.bare)
    return (
      <main>
        <Loading fallback={<i>loading</i>}>{user()}</Loading>
      </main>
    );
  return (
    <main>
      <Errored fallback={(e: any) => <p>failed: {e()?.message}</p>}>
        {props.direct ? (
          loading()
        ) : props.sibling ? (
          <>
            {loading()}
            <em>beside</em>
          </>
        ) : (
          <b>{loading()}</b>
        )}
      </Errored>
    </main>
  );
}

describe("#5223: a nested Loading failing after the shell keeps its fallback", () => {
  for (const sibling of [false, true]) {
    test(
      sibling ? "a sibling beside the Loading" : "markup between the Errored and the Loading",
      async () => {
        const { shell, rest } = await recordStream(() => <App sibling={sibling} />, {
          onError() {}
        });
        const key = /<template id="pl-([^"]+)">/.exec(shell)![1];
        expect(strip(shell)).toMatch(/<i[^>]*>loading<\/i><!--pl-/);
        // No content template to swap in (it used to be an empty `e` one).
        expect(rest).not.toContain(`<template id="${key}"`);
        expect(rest).not.toContain(`$df("${key}")`);
        // The markers go; the fallback between them stays.
        expect(rest).toContain(`("pl-${key}")`);
        // The client still hears the rejection and renders the failure.
        expect(rest).toContain('new Error("no user")');
        expect(rest).not.toContain("failed:");
      }
    );
  }

  test("a lone Loading whose own fallback waited still gets the Errored fallback", async () => {
    function Page() {
      const name = createMemo(async () => {
        await sleep(1);
        return "ready";
      });
      const user = createMemo(async (): Promise<string> => {
        await sleep(20);
        throw new Error("no user");
      });
      return (
        <main>
          <Errored fallback={<p>failed</p>}>
            <Loading fallback={<i>loading {name()}</i>}>
              <u>{user()}</u>
            </Loading>
          </Errored>
        </main>
      );
    }
    const { shell, rest } = await recordStream(() => <Page />, { onError() {} });
    const key = /<template id="pl-([^"]+)">/.exec(shell)![1];
    expect(strip(shell)).toContain("ready");
    expect(rest).toContain(`<template id="${key}" e>`);
    expect(rest).toContain("failed");
  });

  test("a falsy rejection fails the fragment as an Error does", async () => {
    for (const reason of [undefined, null]) {
      const { shell, rest } = await recordStream(() => <App reason={reason} />, {
        onError() {}
      });
      const key = /<template id="pl-([^"]+)">/.exec(shell)![1];
      expect(rest).not.toContain(`<template id="${key}"`);
      expect(rest).not.toContain(`$df("${key}")`);
      expect(rest).toContain(`("pl-${key}")`);
    }
  });

  test("a falsy rejection the server draws an outcome for marks its template", async () => {
    const { shell, rest } = await recordStream(() => <App direct reason={undefined} />, {
      onError() {}
    });
    const key = /<template id="pl-([^"]+)">/.exec(shell)![1];
    expect(rest).toContain(`<template id="${key}" e>`);
    // The Errored's error record, which the drawn fallback hydrates against.
    expect(rest).toMatch(/_\$HY\.r\["[^"]+"\]=void 0;/);
  });

  test("a bare child's falsy rejection fails the fragment and ends the stream", async () => {
    for (const reason of [undefined, NaN]) {
      const reports: unknown[] = [];
      const { shell, rest } = await recordStream(() => <App bare reason={reason} />, {
        onError(e: unknown) {
          reports.push(e);
        }
      });
      const key = /<template id="pl-([^"]+)">/.exec(shell)![1];
      expect(rest).not.toContain(`$df("${key}")`);
      expect(rest).toContain(`("pl-${key}")`);
      expect(reports).toEqual([reason]);
    }
  });
});
