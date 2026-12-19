import { E, test, step, note, mountMany, held, summary } from "../h.mjs";
test("lazy counterexample: landing removes the record's need to wait", () => {
  const [x, setX] = E.signal(0, "x");
  const [y, setY] = E.signal(0, "y");
  const mb = E.memo(() => (y() ? E.ask("B") : "b0"), "mb");
  const s = mountMany({ p: () => (x() ? "y=" + y() : y() ? mb() : "idle") });
  const T1 = E.begin("T1"); T1.run(() => setX(1));
  held(() => setY(1), "T2");
  step("x (open action), y (waits on B)", s, "p idle", { asks: "B" });
  T1.end();
  step("T1 lands: T2 no longer needs B", s, "p y=1", {});
});
summary();
