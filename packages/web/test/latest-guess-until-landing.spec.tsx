/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
// `latest()` of a guess keeps it until the hold it was made over commits, and
// the revert shows in one frame with the hold's other writes (F-11, D-34). The
// hold here outlives its action and its data: the branch the data opens asks
// again.
import { afterEach, describe, expect, test } from "vitest";
import { Show, action, createMemo, createOptimistic, createSignal, flush, latest } from "solid-js";
import { render } from "../src/index.js";

let cleanup = () => {};
afterEach(() => cleanup());

type Form = "memo" | "inline";

function scene(form: Form, plainToo = false) {
  const open = new Map<string, ((v: string) => void)[]>();
  let asked: string[] = [];
  const ask = (k: string) => {
    asked.push(k);
    return new Promise<string>(r => open.set(k, [...(open.get(k) ?? []), r]));
  };
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise(r => setTimeout(r, 0));
      flush();
    }
    const now: [string, string[]] = [el.textContent!, asked.sort()];
    asked = [];
    return now;
  };
  const el = document.body.appendChild(document.createElement("div"));
  let save!: Record<"a" | "b" | "both", () => void>;
  const dispose = render(() => {
    const [a, setA] = createSignal(1),
      [b, setB] = createSignal(1);
    const [savingA, setSavingA] = createOptimistic(false),
      [savingB, setSavingB] = createOptimistic(false);
    save = {
      a: action(function* () {
        setSavingA(true);
        setA(2);
        yield ask("saveA");
      }),
      b: action(function* () {
        setSavingB(true);
        setB(2);
        yield ask("saveB");
      }),
      both: action(function* () {
        setSavingA(true);
        setA(2);
        setB(2);
        yield ask("saveA");
      })
    };
    const contentA = createMemo(() => ask("A" + a())),
      contentB = createMemo(() => ask("B" + b()));
    const text = () => {
      if (plainToo) (savingA(), savingB());
      return [latest(savingA) && "a", latest(savingB) && "b"].filter(Boolean).join("+");
    };
    const shared = createMemo(text);
    const label = form === "memo" ? shared : text;
    const Thread = (p: { of: string }) => {
      const t = createMemo(() => ask(`${p.of}:${label()}`));
      return <>[{t()}]</>;
    };
    return (
      <>
        <i>{label()}</i>/
        <span>
          <Show when={contentA()} keyed>
            {v => (
              <>
                {v}
                {v === "A2" ? <Thread of="A" /> : ""}
              </>
            )}
          </Show>
        </span>
        |
        <span>
          <Show when={contentB()} keyed>
            {v => (
              <>
                {v}
                {v === "B2" ? <Thread of="B" /> : ""}
              </>
            )}
          </Show>
        </span>
      </>
    );
  }, el);
  cleanup = () => {
    dispose();
    el.remove();
  };
  return {
    answer: (k: string) => {
      const rs = open.get(k)!;
      open.delete(k);
      rs.forEach(r => r(k));
      return settle();
    },
    save: (k: "a" | "b" | "both") => {
      save[k]();
      return settle();
    },
    async start() {
      await settle();
      await this.answer("A1");
      expect((await this.answer("B1"))[0]).toBe("/A1|B1");
    }
  };
}

for (const form of ["memo", "inline"] as Form[])
  // A label that also reads the flag plainly shows the same: the flag is the
  // guess either way, and the branch opens by the write, not by the flag (F-7,
  // F-11).
  for (const plainToo of [false, true])
    describe(`a flag read through latest()${plainToo ? " and plainly" : ""}, ${form}`, () => {
      for (const order of [
        ["saveA", "A2"],
        ["A2", "saveA"]
      ])
        test(`one action: ${order.join(" then ")}`, async () => {
          const h = scene(form, plainToo);
          await h.start();
          expect(await h.save("a")).toEqual(["a/A1|B1", ["A2", "saveA"]]);
          const asked: string[] = [];
          for (const k of order) {
            const [screen, requests] = await h.answer(k);
            expect(screen).toBe("a/A1|B1");
            asked.push(...requests);
          }
          // The landing reverts the flag. No frame shows the branch beside the
          // flag, so nobody asks `A:a`.
          expect(asked).toEqual(["A:"]);
          expect(await h.answer("A:")).toEqual(["/A2[A:]|B1", []]);
        });

      test("one action writing two contents shows both at once", async () => {
        const h = scene(form, plainToo);
        await h.start();
        await h.save("both");
        const asked: string[] = [];
        for (const k of ["saveA", "A2", "B2"]) {
          const [screen, requests] = await h.answer(k);
          expect(screen).toBe("a/A1|B1");
          asked.push(...requests);
        }
        expect(asked.sort()).toEqual(["A:", "B:"]);
        expect(await h.answer("B:")).toEqual(["a/A1|B1", []]);
        expect(await h.answer("A:")).toEqual(["/A2[A:]|B2[B:]", []]);
      });

      test("two actions: one lands while the other's request is still out", async () => {
        const h = scene(form, plainToo);
        await h.start();
        await h.save("a");
        expect((await h.save("b"))[0]).toBe("a+b/A1|B1");
        const asked: string[] = [];
        for (const k of ["saveA", "saveB", "A2", "B2"]) {
          const [screen, requests] = await h.answer(k);
          expect(screen).toBe("a+b/A1|B1");
          asked.push(...requests);
        }
        // Nothing shows a branch beside both flags.
        expect(asked).not.toContain("A:a+b");
        expect(asked).not.toContain("B:a+b");
        // B's own request never answers.
        expect((await h.answer("A:b"))[0]).toBe("b/A2[A:b]|B1");
      });
    });
