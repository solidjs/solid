import { setFlagsFromString } from "node:v8";
import { expect, test } from "vitest";
import { enableHydration, sharedConfig } from "../src/client/hydration.js";

setFlagsFromString("--allow-natives-syntax");
const isFast = new Function("o", "return %HasFastProperties(o)");

// Every element, memo and effect created on a hydrated page reads sharedConfig.
test("enabling hydration, also twice, leaves sharedConfig in V8's fast mode", () => {
  expect([sharedConfig.hydrating, sharedConfig.done]).toEqual([false, false]);
  enableHydration();
  expect(isFast(sharedConfig)).toBe(true);
  enableHydration();
  expect(isFast(sharedConfig)).toBe(true);
});
