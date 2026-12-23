import {
  createEffect,
  createProjection,
  createRoot,
  createSignal,
  createStore,
  flush
} from "../../src/index.js";

// #5481: a derived store that answered with a store and then answers with a
// plain object leaves the store's chain. A key the store held as `undefined`
// that nothing had read must keep that value, not read through the detached
// chain.
type Make = (derive: () => any) => any;
const projection: Make = derive => createProjection<any>(derive);
const seeded: Make = derive =>
  createProjection<any>(derive, { subtitle: "", narration: undefined });
const derivedStore: Make = derive => createStore<any>(derive)[0];

function setup(source: any, plain: any, read: (view: any) => any, make: Make = projection) {
  let setSaved!: (v: boolean) => void, view: any;
  const seen: any[] = [];
  createRoot(() => {
    const [saved] = createStore<any>(source);
    const [useSaved, set] = createSignal(true);
    setSaved = set;
    view = make(() => (useSaved() ? saved : plain));
    createEffect(
      () => read(view),
      v => void seen.push(v)
    );
  });
  flush();
  setSaved(false);
  flush();
  return { view, seen };
}

describe("a derived store leaving a store keeps its undefined keys (#5481)", () => {
  it("a projection over a store answers a plain object", () => {
    const { view, seen } = setup(
      { subtitle: "Saved preview", narration: undefined },
      { subtitle: "Live preview", narration: undefined },
      v => v.subtitle
    );
    expect(seen).toEqual(["Saved preview", "Live preview"]);
    expect({ subtitle: view.subtitle, narration: view.narration }).toEqual({
      subtitle: "Live preview",
      narration: undefined
    });
    expect("narration" in view).toBe(true);
  });

  for (const [name, make] of [
    ["a seeded projection", seeded],
    ["a derived createStore", derivedStore]
  ] as const)
    it(`${name} over a store answers a plain object`, () => {
      const { view, seen } = setup(
        { subtitle: "Saved preview", narration: undefined },
        { subtitle: "Live preview", narration: undefined },
        v => v.subtitle,
        make
      );
      expect(seen).toEqual(["Saved preview", "Live preview"]);
      expect(view.narration).toBe(undefined);
      expect("narration" in view).toBe(true);
    });

  it("the plain answer gives the key a value", () => {
    const { view } = setup(
      { subtitle: "Saved preview", narration: undefined },
      { subtitle: "Live preview", narration: "Live narration" },
      v => v.subtitle
    );
    expect(view.narration).toBe("Live narration");
  });

  it("the plain answer omits the key", () => {
    const { view } = setup(
      { subtitle: "Saved preview", narration: undefined },
      { subtitle: "Live preview" },
      v => v.subtitle
    );
    expect(view.narration).toBe(undefined);
    expect("narration" in view).toBe(false);
    expect(Object.keys(view)).toEqual(["subtitle"]);
  });

  it("the store lacks the key the plain answer has as undefined", () => {
    const { view } = setup(
      { subtitle: "Saved preview" },
      { subtitle: "Live preview", narration: undefined },
      v => v.subtitle
    );
    expect(view.narration).toBe(undefined);
    expect("narration" in view).toBe(true);
  });

  it("nothing reads the view before the plain answer", () => {
    const { view } = setup(
      { subtitle: "Saved preview", narration: undefined },
      { subtitle: "Live preview", narration: undefined },
      () => undefined
    );
    expect(view.subtitle).toBe("Live preview");
    expect(view.narration).toBe(undefined);
  });

  it("a list with undefined slots", () => {
    const { view, seen } = setup(
      ["Saved preview", undefined],
      ["Live preview", undefined],
      v => v[0]
    );
    expect(seen).toEqual(["Saved preview", "Live preview"]);
    expect([...view]).toEqual(["Live preview", undefined]);
  });

  it("a nested object holding undefined", () => {
    const { view, seen } = setup(
      { meta: { subtitle: "Saved preview", narration: undefined } },
      { meta: { subtitle: "Live preview", narration: undefined } },
      v => v.meta.subtitle
    );
    expect(seen).toEqual(["Saved preview", "Live preview"]);
    expect(view.meta.narration).toBe(undefined);
  });
});
