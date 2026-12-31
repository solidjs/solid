/**
 * @jsxImportSource @solidjs/web
 * @vitest-environment jsdom
 */
import { describe, expect, test } from "vitest";
import { createRoot, createSignal, Repeat, flush } from "solid-js";
import { insert, render, Repeat as WebRepeat } from "../src/index.js";

test("solid-js/web re-exports Repeat", () => {
  expect(WebRepeat).toBe(Repeat);
});

describe("Testing an only child each control flow", () => {
  let div!: HTMLDivElement, disposer: () => void;
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal([n1, n2, n3, n4]);
  const Component = () => (
    <div ref={div}>
      <Repeat count={list().length}>{i => <>{list()[i]}</>}</Repeat>
    </div>
  );

  function apply(array: string[]) {
    setList(array);
    flush();
    expect(div.innerHTML).toBe(array.join(""));
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe("abcd");
  }

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      <Component />;
    });

    expect(div.innerHTML).toBe("abcd");
  });

  test("1 missing", () => {
    apply([n2, n3, n4]);
    apply([n1, n3, n4]);
    apply([n1, n2, n4]);
    apply([n1, n2, n3]);
  });

  test("2 missing", () => {
    apply([n3, n4]);
    apply([n2, n4]);
    apply([n2, n3]);
    apply([n1, n4]);
    apply([n1, n3]);
    apply([n1, n2]);
  });

  test("3 missing", () => {
    apply([n1]);
    apply([n2]);
    apply([n3]);
    apply([n4]);
  });

  test("all missing", () => {
    apply([]);
  });

  test("swaps", () => {
    apply([n2, n1, n3, n4]);
    apply([n3, n2, n1, n4]);
    apply([n4, n2, n3, n1]);
  });

  test("rotations", () => {
    apply([n2, n3, n4, n1]);
    apply([n3, n4, n1, n2]);
    apply([n4, n1, n2, n3]);
  });

  test("reversal", () => {
    apply([n4, n3, n2, n1]);
  });

  test("full replace", () => {
    apply(["e", "f", "g", "h"]);
  });

  test("swap backward edge", () => {
    setList(["milk", "bread", "chips", "cookie", "honey"]);
    flush();
    setList(["chips", "bread", "cookie", "milk", "honey"]);
    flush();
  });

  test("dispose", () => disposer());
});

describe("Testing an multi child each control flow", () => {
  const div = document.createElement("div");
  div.appendChild(document.createTextNode("z"));
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal([n1, n2, n3, n4]);
  const Component = () => <Repeat count={list().length}>{i => <>{list()[i]}</>}</Repeat>;
  let disposer: () => void;

  function apply(array: string[]) {
    setList(array);
    flush();
    expect(div.innerHTML).toBe(`${array.join("")}z`);
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe("abcdz");
  }

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      insert(div, <Component />, div.firstChild);
    });

    expect(div.innerHTML).toBe("abcdz");
  });

  test("1 missing", () => {
    apply([n2, n3, n4]);
    apply([n1, n3, n4]);
    apply([n1, n2, n4]);
    apply([n1, n2, n3]);
  });

  test("2 missing", () => {
    apply([n3, n4]);
    apply([n2, n4]);
    apply([n2, n3]);
    apply([n1, n4]);
    apply([n1, n3]);
    apply([n1, n2]);
  });

  test("3 missing", () => {
    apply([n1]);
    apply([n2]);
    apply([n3]);
    apply([n4]);
  });

  test("all missing", () => {
    apply([]);
  });

  test("swaps", () => {
    apply([n2, n1, n3, n4]);
    apply([n3, n2, n1, n4]);
    apply([n4, n2, n3, n1]);
  });

  test("rotations", () => {
    apply([n2, n3, n4, n1]);
    apply([n3, n4, n1, n2]);
    apply([n4, n1, n2, n3]);
  });

  test("reversal", () => {
    apply([n4, n3, n2, n1]);
  });

  test("full replace", () => {
    apply(["e", "f", "g", "h"]);
  });

  test("swap backward edge", () => {
    setList(["milk", "bread", "chips", "cookie", "honey"]);
    flush();
    setList(["chips", "bread", "cookie", "milk", "honey"]);
    flush();
  });

  test("dispose", () => disposer());
});

describe("Testing an only child each control flow with fragment children", () => {
  let div!: HTMLDivElement, disposer: () => void;
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal([n1, n2, n3, n4]);
  const Component = () => (
    <div ref={div}>
      <Repeat count={list().length}>
        {i => (
          <>
            {list()[i]}
            {list()[i]}
          </>
        )}
      </Repeat>
    </div>
  );

  function apply(array: string[]) {
    setList(array);
    flush();
    expect(div.innerHTML).toBe(array.map(p => `${p}${p}`).join(""));
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe("aabbccdd");
  }

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      <Component />;
    });

    expect(div.innerHTML).toBe("aabbccdd");
  });

  test("1 missing", () => {
    apply([n2, n3, n4]);
    apply([n1, n3, n4]);
    apply([n1, n2, n4]);
    apply([n1, n2, n3]);
  });

  test("2 missing", () => {
    apply([n3, n4]);
    apply([n2, n4]);
    apply([n2, n3]);
    apply([n1, n4]);
    apply([n1, n3]);
    apply([n1, n2]);
  });

  test("3 missing", () => {
    apply([n1]);
    apply([n2]);
    apply([n3]);
    apply([n4]);
  });

  test("all missing", () => {
    apply([]);
  });

  test("swaps", () => {
    apply([n2, n1, n3, n4]);
    apply([n3, n2, n1, n4]);
    apply([n4, n2, n3, n1]);
  });

  test("rotations", () => {
    apply([n2, n3, n4, n1]);
    apply([n3, n4, n1, n2]);
    apply([n4, n1, n2, n3]);
  });

  test("reversal", () => {
    apply([n4, n3, n2, n1]);
  });

  test("full replace", () => {
    apply(["e", "f", "g", "h"]);
  });

  test("swap backward edge", () => {
    setList(["milk", "bread", "chips", "cookie", "honey"]);
    setList(["chips", "bread", "cookie", "milk", "honey"]);
  });

  test("dispose", () => disposer());
});

describe("Testing an only child each control flow with array children", () => {
  let div!: HTMLDivElement, disposer: () => void;
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal([n1, n2, n3, n4]);
  const Component = () => (
    <div ref={div}>
      <Repeat count={list().length}>
        {i => (
          <>
            {list()[i]}
            {list()[i]}
          </>
        )}
      </Repeat>
    </div>
  );

  function apply(array: string[]) {
    setList(array);
    flush();
    expect(div.innerHTML).toBe(array.map(p => `${p}${p}`).join(""));
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe("aabbccdd");
  }

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      <Component />;
    });

    expect(div.innerHTML).toBe("aabbccdd");
  });

  test("1 missing", () => {
    apply([n2, n3, n4]);
    apply([n1, n3, n4]);
    apply([n1, n2, n4]);
    apply([n1, n2, n3]);
  });

  test("2 missing", () => {
    apply([n3, n4]);
    apply([n2, n4]);
    apply([n2, n3]);
    apply([n1, n4]);
    apply([n1, n3]);
    apply([n1, n2]);
  });

  test("3 missing", () => {
    apply([n1]);
    apply([n2]);
    apply([n3]);
    apply([n4]);
  });

  test("all missing", () => {
    apply([]);
  });

  test("swaps", () => {
    apply([n2, n1, n3, n4]);
    apply([n3, n2, n1, n4]);
    apply([n4, n2, n3, n1]);
  });

  test("rotations", () => {
    apply([n2, n3, n4, n1]);
    apply([n3, n4, n1, n2]);
    apply([n4, n1, n2, n3]);
  });

  test("reversal", () => {
    apply([n4, n3, n2, n1]);
  });

  test("full replace", () => {
    apply(["e", "f", "g", "h"]);
  });

  test("swap backward edge", () => {
    setList(["milk", "bread", "chips", "cookie", "honey"]);
    flush();
    setList(["chips", "bread", "cookie", "milk", "honey"]);
    flush();
  });

  test("dispose", () => disposer());
});

describe("Testing each control flow with fallback", () => {
  let div!: HTMLDivElement, disposer: () => void;
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal<string[]>([]);
  const Component = () => (
    <div ref={div}>
      <Repeat count={list().length} fallback={"Empty"}>
        {i => <>{list()[i]}</>}
      </Repeat>
    </div>
  );

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      <Component />;
    });
    expect(div.innerHTML).toBe("Empty");
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe("abcd");
    setList([]);
    flush();
    expect(div.innerHTML).toBe("Empty");
  });

  test("dispose", () => disposer());
});

test("updates a direct fallback without replacing its text node while empty", () => {
  const [from, setFrom] = createSignal(0);
  const [label, setLabel] = createSignal("initial");
  const container = document.createElement("div");
  const dispose = render(
    () => (
      <Repeat count={0} from={from()} fallback={label()}>
        {index => index}
      </Repeat>
    ),
    container
  );

  try {
    const fallback = container.firstChild;
    expect(fallback?.textContent).toBe("initial");
    setLabel("updated");
    flush();
    expect(container.textContent).toBe("updated");
    expect(container.firstChild).toBe(fallback);

    setFrom(1);
    flush();
    expect(container.firstChild).toBe(fallback);
  } finally {
    dispose();
  }
});

describe("Testing each that maps to undefined", () => {
  let div!: HTMLDivElement, disposer: () => void;
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal<string[]>([]);
  const Component = () => (
    <div ref={div}>
      <Repeat count={list().length}>{i => undefined}</Repeat>
    </div>
  );

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      <Component />;
    });
    expect(div.innerHTML).toBe("");
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe("");
    setList([]);
    flush();
    expect(div.innerHTML).toBe("");
  });

  test("dispose", () => disposer());
});

describe("Testing each without callback", () => {
  let div!: HTMLDivElement, disposer: () => void;
  const n1 = "a",
    n2 = "b",
    n3 = "c",
    n4 = "d";
  const [list, setList] = createSignal<string[]>([]);
  const Component = () => (
    <div ref={div}>
      <Repeat count={list().length}>
        <span>Hello</span>
      </Repeat>
    </div>
  );

  test("Create each control flow", () => {
    createRoot(dispose => {
      disposer = dispose;
      <Component />;
    });
    expect(div.innerHTML).toBe("");
    setList([n1, n2, n3, n4]);
    flush();
    expect(div.innerHTML).toBe(
      "<span>Hello</span><span>Hello</span><span>Hello</span><span>Hello</span>"
    );
    setList([n2, n3, n4, n1]);
    flush();
    expect(div.innerHTML).toBe(
      "<span>Hello</span><span>Hello</span><span>Hello</span><span>Hello</span>"
    );
    setList([n3, n4, n1]);
    flush();
    expect(div.innerHTML).toBe("<span>Hello</span><span>Hello</span><span>Hello</span>");
    setList([n3, n2, n4, n1]);
    flush();
    expect(div.innerHTML).toBe(
      "<span>Hello</span><span>Hello</span><span>Hello</span><span>Hello</span>"
    );
    setList([]);
    flush();
    expect(div.innerHTML).toBe("");
  });

  test("dispose", () => disposer());
});

// #4296: the element child form must build its JSX once per row, not once
// for the function check and again for the value.
test("element children run once per row", () => {
  let runs = 0;
  let div!: HTMLDivElement;
  const [count, setCount] = createSignal(1);
  const dispose = createRoot(dispose => {
    <div ref={div}>
      <Repeat count={count()}>
        <span ref={() => runs++}>x</span>
      </Repeat>
    </div>;
    return dispose;
  });
  expect(runs).toBe(1);
  expect(div.innerHTML).toBe("<span>x</span>");
  setCount(3);
  flush();
  expect(runs).toBe(3);
  expect(div.innerHTML).toBe("<span>x</span><span>x</span><span>x</span>");
  dispose();
});
