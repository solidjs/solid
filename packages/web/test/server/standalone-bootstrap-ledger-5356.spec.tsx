import { deepStrictEqual, equal } from "node:assert/strict";
import { createContext, runInContext } from "node:vm";
import { test } from "vitest";
import { generateHydrationScript, HydrationScript, renderToString } from "@solidjs/web";

test("embedded shells share a ledger after a standalone hydration bootstrap", () => {
  const listeners: string[] = [];
  const scope = createContext({
    document: {
      addEventListener(name: string) {
        listeners.push(name);
      }
    }
  });
  scope.window = scope;
  function runScripts(html: string) {
    for (const [, script] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
      runInContext(script, scope);
    }
  }

  runScripts(generateHydrationScript());
  equal(scope._$HY.s, undefined);
  const events = scope._$HY.events;

  for (const renderId of ["first", "second"]) {
    runScripts(renderToString(() => [HydrationScript({}), "page"], { renderId }));
  }

  equal(scope._$HY.events, events);
  equal(scope._$HY.s.first, 1);
  equal(scope._$HY.s.second, 1);
  deepStrictEqual(listeners, ["click", "input"]);
});
