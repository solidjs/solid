import { afterEach, beforeEach } from "vitest";
beforeEach(() => globalThis.__UNSUPPORTED__ && globalThis.__UNSUPPORTED__.clear());
afterEach(() => {
  const h = globalThis.__UNSUPPORTED__;
  if (h && h.size) throw new Error("UNSUPPORTED " + [...h].join(", "));
});
