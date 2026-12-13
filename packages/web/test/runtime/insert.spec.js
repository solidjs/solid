import * as r from "../../src/client.js";
import reconcileArrays from "../../src/reconcile.js";
import { createRoot, createSignal, flush, onCleanup } from "solid-js";

describe("r.insert", () => {
  // <div><!-- insert --></div>
  const container = document.createElement("div");

  it("inserts nothing for null", () => {
    const res = insert(null);
    expect(res.innerHTML).toBe("");
    expect(res.childNodes.length).toBe(0);
  });

  it("inserts html", () => {
    const parent = container.cloneNode(true);
    r.setProperty(parent, "innerHTML", "<div />");
    expect(parent.innerHTML).toBe("<div></div>");
  });

  it("inserts nothing for undefined", () => {
    const res = insert(undefined);
    expect(res.innerHTML).toBe("");
    expect(res.childNodes.length).toBe(0);
  });

  it("inserts nothing for false", () => {
    const res = insert(false);
    expect(res.innerHTML).toBe("");
    expect(res.childNodes.length).toBe(0);
  });

  it("inserts nothing for true", () => {
    const res = insert(true);
    expect(res.innerHTML).toBe("");
    expect(res.childNodes.length).toBe(0);
  });

  it("inserts nothing for null in array", () => {
    const res = insert(["a", null, "b"]);
    expect(res.innerHTML).toBe("ab");
    expect(res.childNodes.length).toBe(2);
  });

  it("inserts nothing for undefined in array", () => {
    const res = insert(["a", undefined, "b"]);
    expect(res.innerHTML).toBe("ab");
    expect(res.childNodes.length).toBe(2);
  });

  it("inserts nothing for false in array", () => {
    const res = insert(["a", false, "b"]);
    expect(res.innerHTML).toBe("ab");
    expect(res.childNodes.length).toBe(2);
  });

  it("inserts nothing for true in array", () => {
    const res = insert(["a", true, "b"]);
    expect(res.innerHTML).toBe("ab");
    expect(res.childNodes.length).toBe(2);
  });

  it("can insert strings", () => {
    const res = insert("foo");
    expect(res.innerHTML).toBe("foo");
    expect(res.childNodes.length).toBe(1);
  });

  it("can insert a node", () => {
    const node = document.createElement("span");
    node.textContent = "foo";
    expect(insert(node).innerHTML).toBe("<span>foo</span>");
  });

  it("can re-insert a node, thereby moving it", () => {
    const node = document.createElement("span");
    node.textContent = "foo";

    const first = insert(node),
      second = insert(node);

    expect(first.innerHTML).toBe("");
    expect(second.innerHTML).toBe("<span>foo</span>");
  });

  it("can spread over element", () => {
    const node = document.createElement("span");
    createRoot(() => {
      r.spread(node, {
        href: "/",
        for: "id",
        class: { danger: true },
        on: { custom: e => e },
        style: { color: "red" },
        notProp: "good"
      });
    });
    expect(node.getAttribute("href")).toBe("/");
    expect(node.getAttribute("for")).toBe("id");
    expect(node.className).toBe("danger");
    expect(node.style.color).toBe("red");
    expect(node.notProp).toBeUndefined();
    expect(node.getAttribute("notprop")).toBe("good");
  });

  it("can insert an array of strings", () => {
    expect(insert(["foo", "bar"]).innerHTML).toBe("foobar", "array of strings");
  });

  it("can insert an array of nodes", () => {
    const nodes = [document.createElement("span"), document.createElement("div")];
    nodes[0].textContent = "foo";
    nodes[1].textContent = "bar";
    expect(insert(nodes).innerHTML).toBe("<span>foo</span><div>bar</div>");
  });

  it("can insert a changing array of nodes", () => {
    let parent = document.createElement("div"),
      current,
      n1 = document.createElement("span"),
      n2 = document.createElement("div"),
      n3 = document.createElement("span"),
      n4 = document.createElement("div"),
      orig = [n1, n2, n3, n4];

    n1.textContent = "1";
    n2.textContent = "2";
    n3.textContent = "3";
    n4.textContent = "4";

    var origExpected = expected(orig);

    // identity
    test([n1, n2, n3, n4]);

    // 1 missing
    test([n2, n3, n4]);
    test([n1, n3, n4]);
    test([n1, n2, n4]);
    test([n1, n2, n3]);

    // 2 missing
    test([n3, n4]);
    test([n2, n4]);
    test([n2, n3]);
    test([n1, n4]);
    test([n1, n3]);
    test([n1, n2]);

    // 3 missing
    test([n1]);
    test([n2]);
    test([n3]);
    test([n4]);

    // all missing
    test([]);

    // swaps
    test([n2, n1, n3, n4]);
    test([n3, n2, n1, n4]);
    test([n4, n2, n3, n1]);

    // rotations
    test([n2, n3, n4, n1]);
    test([n3, n4, n1, n2]);
    test([n4, n1, n2, n3]);

    // reversal
    test([n4, n3, n2, n1]);

    function test(array) {
      r.insert(parent, array, undefined, current);
      expect(parent.innerHTML).toBe(expected(array));
      current = array;
      r.insert(parent, orig, undefined, current);
      expect(parent.innerHTML).toBe(origExpected);
      current = [...orig];
    }

    function expected(array) {
      return array.map(n => n.outerHTML).join("");
    }
  });

  it("can insert nested arrays", () => {
    expect(insert(["foo", ["bar", "blech"]]).innerHTML).toBe(
      "foobarblech",
      "array of array of strings"
    );
  });

  it("can insert and clear strings", () => {
    var parent = document.createElement("div");
    r.insert(parent, "foo");
    expect(parent.innerHTML).toBe("foo");
    expect(parent.childNodes.length).toBe(1);
    r.insert(parent, "", undefined, "foo");
    expect(parent.innerHTML).toBe("");
  });

  function insert(val) {
    const parent = container.cloneNode(true);
    r.insert(parent, val);
    return parent;
  }
});

describe("r.insert with Markers", () => {
  // <div>before<!-- insert -->after</div>
  var container = document.createElement("div");
  container.appendChild(document.createTextNode("before"));
  container.appendChild(document.createTextNode("after"));

  it("inserts nothing for null", () => {
    const res = insert(null);
    expect(res.innerHTML).toBe("beforeafter");
    expect(res.childNodes.length).toBe(3);
  });

  it("inserts nothing for undefined", () => {
    const res = insert(undefined);
    expect(res.innerHTML).toBe("beforeafter");
    expect(res.childNodes.length).toBe(3);
  });

  it("inserts nothing for false", () => {
    const res = insert(false);
    expect(res.innerHTML).toBe("beforeafter");
    expect(res.childNodes.length).toBe(3);
  });

  it("inserts nothing for true", () => {
    const res = insert(true);
    expect(res.innerHTML).toBe("beforeafter");
    expect(res.childNodes.length).toBe(3);
  });

  it("inserts nothing for null in array", () => {
    const res = insert(["a", null, "b"]);
    expect(res.innerHTML).toBe("beforeabafter");
    expect(res.childNodes.length).toBe(4);
  });

  it("inserts nothing for undefined in array", () => {
    const res = insert(["a", undefined, "b"]);
    expect(res.innerHTML).toBe("beforeabafter");
    expect(res.childNodes.length).toBe(4);
  });

  it("inserts nothing for false in array", () => {
    const res = insert(["a", false, "b"]);
    expect(res.innerHTML).toBe("beforeabafter");
    expect(res.childNodes.length).toBe(4);
  });

  it("inserts nothing for true in array", () => {
    const res = insert(["a", true, "b"]);
    expect(res.innerHTML).toBe("beforeabafter");
    expect(res.childNodes.length).toBe(4);
  });

  it("can insert strings", () => {
    const res = insert("foo");
    expect(res.innerHTML).toBe("beforefooafter");
    expect(res.childNodes.length).toBe(3);
  });

  it("can insert a node", () => {
    const node = document.createElement("span");
    node.textContent = "foo";
    expect(insert(node).innerHTML).toBe("before<span>foo</span>after");
  });

  it("can re-insert a node, thereby moving it", () => {
    var node = document.createElement("span");
    node.textContent = "foo";

    const first = insert(node),
      second = insert(node);

    expect(first.innerHTML).toBe("beforeafter");
    expect(second.innerHTML).toBe("before<span>foo</span>after");
  });

  it("can insert an array of strings", () => {
    expect(insert(["foo", "bar"]).innerHTML).toBe("beforefoobarafter", "array of strings");
  });

  it("can insert an array of nodes", () => {
    const nodes = [document.createElement("span"), document.createElement("div")];
    nodes[0].textContent = "foo";
    nodes[1].textContent = "bar";
    expect(insert(nodes).innerHTML).toBe("before<span>foo</span><div>bar</div>after");
  });

  it("can insert a changing array of nodes", () => {
    let container = document.createElement("div"),
      marker = container.appendChild(document.createTextNode("")),
      span1 = document.createElement("span"),
      div2 = document.createElement("div"),
      span3 = document.createElement("span"),
      temp,
      current;
    span1.textContent = "1";
    div2.textContent = "2";
    span3.textContent = "3";

    r.insert(container, (temp = []), marker, current);
    expect(container.innerHTML).toBe("");
    current = temp;

    r.insert(container, (temp = [span1, div2, span3]), marker, current);
    expect(container.innerHTML).toBe("<span>1</span><div>2</div><span>3</span>");
    current = temp;

    r.insert(container, (temp = [div2, span3]), marker, current);
    expect(container.innerHTML).toBe("<div>2</div><span>3</span>");
    current = temp;

    r.insert(container, (temp = [div2, span3]), marker, current);
    expect(container.innerHTML).toBe("<div>2</div><span>3</span>");
    current = temp;

    r.insert(container, (temp = [span3, div2]), marker, current);
    expect(container.innerHTML).toBe("<span>3</span><div>2</div>");
    current = temp;

    r.insert(container, (temp = []), marker, current);
    expect(container.innerHTML).toBe("");
    current = temp;

    r.insert(container, (temp = [span3]), marker, current);
    expect(container.innerHTML).toBe("<span>3</span>");
    current = temp;

    r.insert(container, (temp = [div2]), marker, current);
    expect(container.innerHTML).toBe("<div>2</div>");
    current = temp;
  });

  it("can insert nested arrays", () => {
    expect(insert(["foo", ["bar", "blech"]]).innerHTML).toBe(
      "beforefoobarblechafter",
      "array of array of strings"
    );
  });

  it("can insert and clear strings with marker", () => {
    var parent = document.createElement("div");
    parent.innerHTML = " bar";
    var marker = parent.firstChild;
    r.insert(parent, "foo", marker);
    expect(parent.innerHTML).toBe("foo bar");
    expect(parent.childNodes.length).toBe(2);
    r.insert(parent, "", marker, [parent.childNodes[0]]);
    expect(parent.innerHTML).toBe(" bar");
  });

  it("can insert and clear strings with null marker", () => {
    var parent = document.createElement("div");
    parent.innerHTML = "hello ";
    r.insert(parent, "foo", null);
    expect(parent.innerHTML).toBe("hello foo");
    expect(parent.childNodes.length).toBe(2);
    r.insert(parent, "", null, [parent.childNodes[1]]);
    expect(parent.innerHTML).toBe("hello ");
  });

  function insert(val) {
    const parent = container.cloneNode(true);
    r.insert(parent, val, parent.childNodes[1]);
    return parent;
  }
});

describe("r.insert edge cases", () => {
  // insertExpression: value has nodeType, current is not an array and
  // childRoot.firstChild exists → hit the replaceChild branch.
  it("replaces existing firstChild with a DOM node", () => {
    const parent = document.createElement("div");
    parent.appendChild(document.createTextNode("old"));
    const span = document.createElement("span");
    span.textContent = "new";

    r.insert(parent, span, undefined, "old");
    expect(parent.innerHTML).toBe("<span>new</span>");
  });

  // insertExpression: value has nodeType, current is an array → routes
  // through cleanChildren with the marker branch.
  it("replaces an array-current with a single node via cleanChildren", () => {
    const parent = document.createElement("div");
    const marker = document.createTextNode("");
    const existing = document.createTextNode("p1");
    parent.appendChild(existing);
    parent.appendChild(marker);

    const span = document.createElement("span");
    span.textContent = "x";
    r.insert(parent, span, marker, [existing]);
    expect(parent.innerHTML).toBe("<span>x</span>");
  });

  // cleanChildren: replacement matches a member of current → sets the
  // `inserted` flag so the remainder of the pass only removes siblings.
  it("keeps replacement node in place when it is already part of current", () => {
    const parent = document.createElement("div");
    const marker = document.createTextNode("");
    const n1 = document.createElement("span");
    n1.textContent = "1";
    const n2 = document.createElement("span");
    n2.textContent = "2";
    parent.appendChild(n1);
    parent.appendChild(n2);
    parent.appendChild(marker);

    // Move from [n1, n2] to just n2 (reused, so hits the `inserted = true`
    // branch). The other element should be removed.
    r.insert(parent, n2, marker, [n1, n2]);
    expect(parent.childNodes.length).toBe(2);
    expect(parent.firstChild).toBe(n2);
  });

  // insertExpression dev warning for unrecognized value types.
  it("warns for unrecognized value shapes in DEV", () => {
    const parent = document.createElement("div");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    r.insert(parent, { unknown: true });
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

// insertExpression takes the nodeType/Array.isArray(current) branch only
// when the accessor is passed without a marker — normalize only wraps in
// an array when multi=true, so these cases need marker=undefined.
describe("r.insert with no marker + array current", () => {
  it("replaces array-current with a single node via cleanChildren", () => {
    const parent = document.createElement("div");
    const old = document.createTextNode("old");
    parent.appendChild(old);

    const span = document.createElement("span");
    span.textContent = "new";
    r.insert(parent, span, undefined, [old]);
    expect(parent.childNodes.length).toBe(1);
    expect(parent.firstChild).toBe(span);
  });

  it("keeps replacement already present in array-current and drops the rest", () => {
    const parent = document.createElement("div");
    const a = document.createElement("a");
    const b = document.createElement("b");
    parent.appendChild(a);
    parent.appendChild(b);

    // b is a member of current [a, b] → hits `inserted = true` at i=1;
    // a is removed at i=0 since `inserted` is already true.
    r.insert(parent, b, undefined, [a, b]);
    expect(parent.childNodes.length).toBe(1);
    expect(parent.firstChild).toBe(b);
  });

  it("appends replacement when the current element is detached from parent", () => {
    const parent = document.createElement("div");
    const detached = document.createElement("p"); // never attached
    const span = document.createElement("span");
    span.textContent = "x";

    // cleanChildren hits isParent=false → insertBefore(span, null) appends.
    r.insert(parent, span, undefined, [detached]);
    expect(parent.childNodes.length).toBe(1);
    expect(parent.firstChild).toBe(span);
  });

  it("replaces array-current whose element is a child via replaceChild", () => {
    const parent = document.createElement("div");
    const child = document.createElement("p");
    parent.appendChild(child);
    const span = document.createElement("span");

    // isParent=true at i=0 → replaceChild(span, child).
    r.insert(parent, span, undefined, [child]);
    expect(parent.childNodes.length).toBe(1);
    expect(parent.firstChild).toBe(span);
  });
});

describe("r.render error handling", () => {
  it("throws when element argument is missing", () => {
    expect(() => r.render(() => document.createElement("div"), null)).toThrow(
      /element.*doesn't exist/i
    );
  });

  it("disposes the root scope when the init function throws", () => {
    const container = document.createElement("div");
    const cleanup = vi.fn();
    expect(() =>
      r.render(() => {
        onCleanup(cleanup);
        throw new Error("boom");
      }, container)
    ).toThrow("boom");
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("unregisters the delegated root when init throws", () => {
    const container = document.createElement("div");
    expect(() =>
      r.render(() => {
        throw new Error("boom");
      }, container)
    ).toThrow("boom");
    expect(r.getDelegatedRoot(container)).toBeUndefined();
  });

  it("does not wipe pre-existing element content on failed init", () => {
    const container = document.createElement("div");
    container.innerHTML = "<span>fallback</span>";
    expect(() =>
      r.render(() => {
        throw new Error("boom");
      }, container)
    ).toThrow("boom");
    expect(container.innerHTML).toBe("<span>fallback</span>");
  });
});

describe("r.insert caching", () => {
  it("does not re-invoke accessor when inner memo updates", () => {
    let accessorCalls = 0;
    const [count, setCount] = createSignal(0);
    const parent = document.createElement("div");
    const staticNode = document.createElement("span");
    staticNode.textContent = "static";

    createRoot(() => {
      r.insert(parent, () => {
        accessorCalls++;
        return [r.memo(() => count()), staticNode];
      });
    });
    flush();

    expect(accessorCalls).toBe(1);
    expect(parent.innerHTML).toBe("0<span>static</span>");

    setCount(1);
    flush();

    expect(accessorCalls).toBe(1);
    expect(parent.innerHTML).toBe("1<span>static</span>");
  });

  it("still updates when accessor has direct reactive deps", () => {
    const [count, setCount] = createSignal(0);
    const parent = document.createElement("div");

    createRoot(() => {
      r.insert(parent, () => count());
    });
    flush();

    expect(parent.innerHTML).toBe("0");

    setCount(1);
    flush();

    expect(parent.innerHTML).toBe("1");
  });

  it("caches array with inline reactive functions", () => {
    let accessorCalls = 0;
    const [show, setShow] = createSignal(true);
    const parent = document.createElement("div");
    const staticNode = document.createElement("span");
    staticNode.textContent = "static";

    createRoot(() => {
      r.insert(parent, () => {
        accessorCalls++;
        return [() => (show() ? "yes" : "no"), staticNode];
      });
    });
    flush();

    expect(accessorCalls).toBe(1);
    expect(parent.innerHTML).toBe("yes<span>static</span>");

    setShow(false);
    flush();

    expect(accessorCalls).toBe(1);
    expect(parent.innerHTML).toBe("no<span>static</span>");
  });

  it("does not cache when accessor returns flat static content", () => {
    let accessorCalls = 0;
    const [count, setCount] = createSignal(0);
    const parent = document.createElement("div");

    createRoot(() => {
      r.insert(parent, () => {
        accessorCalls++;
        return [count(), "text"];
      });
    });
    flush();

    expect(accessorCalls).toBe(1);
    expect(parent.innerHTML).toBe("0text");

    setCount(1);
    flush();

    expect(accessorCalls).toBe(2);
    expect(parent.innerHTML).toBe("1text");
  });
});

describe("r.insert with migrating nodes", () => {
  // Coverage for nodes that have been moved out of the slot they were
  // inserted into — by user code, by JSX wrapping, or by an adjacent slot
  // claiming them — before the next render. The runtime must not throw
  // and must not destroy the migrated node when cleaning up the source
  // slot. Tests drive the reactive path (createSignal + createRoot) so the
  // `current` array is threaded through the insert effect and migration
  // branches in `cleanChildren` / `reconcileArrays` are actually exercised.

  it("does not throw when a new value wraps the current node (#2030 v1)", () => {
    // Slot A holds `stage`. Slot B's new value is a wrapper containing `stage`.
    // JSX construction migrates stage into wrapper before the insert effect
    // runs, so by the time insertExpression sees value=wrapper and
    // current=stage, stage has been moved away. The replaceChild on stale
    // firstChild used to throw "new child contains the parent".
    const stage = document.createElement("div");
    stage.textContent = "stage";
    const parent = document.createElement("div");
    const marker = parent.appendChild(document.createTextNode(""));

    let current = r.insert(parent, stage, marker);
    flush();
    expect(parent.querySelector("div")).toBe(stage);

    // Simulate: wrapper is constructed with stage as a child (JSX appendChild)
    const wrapper = document.createElement("section");
    wrapper.appendChild(stage); // migrates stage out of parent into wrapper

    expect(() => {
      current = r.insert(parent, wrapper, marker, current);
      flush();
    }).not.toThrow();
    expect(parent.querySelector("section")).toBe(wrapper);
    expect(wrapper.querySelector("div")).toBe(stage);
  });

  it("does not destroy a node when its source slot clears after migration (#2030 v2)", () => {
    // Two slots in the same parent. Slot B claims the node first, then slot
    // A re-renders with `null`. The reconcile in slot A must NOT yank the
    // node from slot B — it should leave it alone and only replace its own
    // marker-anchored content.
    const node = document.createElement("div");
    node.textContent = "alive";
    const parent = document.createElement("div");
    const markerA = parent.appendChild(document.createTextNode(""));
    const markerB = parent.appendChild(document.createTextNode(""));

    const [aVal, setAVal] = createSignal(node);
    const [bVal, setBVal] = createSignal(null);

    createRoot(() => {
      r.insert(parent, aVal, markerA);
      r.insert(parent, bVal, markerB);
    });
    flush();
    expect(parent.contains(node)).toBe(true);

    // B claims node first, A clears second — A's reconcile sees `current=[node]`
    // but node has already migrated to slot B's region.
    setBVal(node);
    setAVal(null);
    flush();

    expect(parent.contains(node)).toBe(true);
    expect(parent.querySelector("div")).toBe(node);
  });

  it("leaves foreign sibling nodes alone during cleanup", () => {
    // A node the runtime never inserted (e.g. user-appended via ref) should
    // not be removed when an adjacent slot cleans up.
    const slotNode = document.createElement("span");
    slotNode.textContent = "slot";
    const foreign = document.createElement("b");
    foreign.textContent = "foreign";
    const parent = document.createElement("div");
    const marker = parent.appendChild(document.createTextNode(""));

    const [val, setVal] = createSignal(slotNode);
    createRoot(() => {
      r.insert(parent, val, marker);
    });
    flush();
    parent.appendChild(foreign);
    expect(parent.contains(foreign)).toBe(true);

    setVal(null);
    flush();
    expect(parent.contains(foreign)).toBe(true);
    expect(parent.contains(slotNode)).toBe(false);
  });

  it("cleans up a fragment when one node has been migrated out", () => {
    const n1 = document.createElement("span");
    n1.textContent = "1";
    const n2 = document.createElement("span");
    n2.textContent = "2";
    const n3 = document.createElement("span");
    n3.textContent = "3";
    const parent = document.createElement("div");
    const marker = parent.appendChild(document.createTextNode(""));

    const [val, setVal] = createSignal([n1, n2, n3]);
    createRoot(() => {
      r.insert(parent, val, marker);
    });
    flush();
    expect(parent.querySelectorAll("span").length).toBe(3);

    // External code yanks n2 out and stashes it somewhere else.
    const other = document.createElement("div");
    other.appendChild(n2);

    // Slot clears. n1 and n3 should be removed; n2 must remain in `other`.
    setVal(null);
    flush();
    expect(parent.contains(n1)).toBe(false);
    expect(parent.contains(n3)).toBe(false);
    expect(other.contains(n2)).toBe(true);
  });

  // The tests above exercise the `cleanChildren` path (single-clear).
  // The tests below drive `reconcileArrays` migration branches.

  it("reconcileArrays keeps a node that replace + end-swap left detached (#574)", () => {
    // A B C D E → B A E C D. After two map-fallback replaces, C is out of
    // the DOM but still in a[]. The single-anchor swap then moves E; the
    // suffix walk used to treat detached C as a live common end and skip
    // the insert.
    const parent = document.createElement("div");
    const mk = t => {
      const s = document.createElement("span");
      s.textContent = t;
      return s;
    };
    const A = mk("i1"),
      B = mk("i3"),
      C = mk("i4"),
      D = mk("i1"),
      E = mk("i5");
    const a = [A, B, C, D, E];
    const b = [B, A, E, C, D];
    a.forEach(n => parent.appendChild(n));
    reconcileArrays(parent, a, b);
    expect([...parent.children].map(n => n.textContent).join(",")).toBe("i3,i1,i5,i4,i1");
    expect(parent.contains(C)).toBe(true);
  });

  it("reconcileArrays does not anchor on a node it has taken out", () => {
    for (const marker of [undefined, document.createComment("")]) {
      const parent = document.createElement("div");
      const [a, b, c, x, end] = [..."abcx|"].map(t => {
        const s = document.createElement("span");
        s.textContent = t;
        return s;
      });
      // user code moved a past the tail, so it is the node after the list
      parent.append(b, c, a);
      if (marker) parent.append(marker, end);
      reconcileArrays(parent, [a, b, c], [x], marker);
      expect(parent.textContent).toBe(marker ? "x|" : "x");
    }
  });

  it("reconcileArrays moves one end node to the other end with a single DOM move", () => {
    const parent = document.createElement("div");
    const nodes = ["a", "b", "c", "d", "e"].map(t => {
      const s = document.createElement("span");
      s.textContent = t;
      return parent.appendChild(s);
    });
    const text = () => [...parent.children].map(n => n.textContent).join("");
    const moves = fn => {
      let count = 0;
      const { insertBefore, replaceChild } = parent;
      parent.insertBefore = (...args) => (count++, insertBefore.apply(parent, args));
      parent.replaceChild = (...args) => (count++, replaceChild.apply(parent, args));
      fn();
      delete parent.insertBefore;
      delete parent.replaceChild;
      return count;
    };
    const toBack = [...nodes.slice(1), nodes[0]];
    expect(moves(() => reconcileArrays(parent, nodes, toBack))).toBe(1);
    expect(text()).toBe("bcdea");
    const toFront = [toBack[4], ...toBack.slice(0, 4)];
    expect(moves(() => reconcileArrays(parent, toBack, toFront))).toBe(1);
    expect(text()).toBe("abcde");
    // two from the front to the back, with one removed and one added
    const added = document.createElement("span");
    added.textContent = "x";
    const mixed = [toFront[2], added, toFront[4], toFront[0], toFront[1]];
    reconcileArrays(parent, toFront, mixed);
    expect(text()).toBe("cxeab");
  });

  it("reconcileArrays reverses a run whose ends were removed", () => {
    const parent = document.createElement("div");
    const nodes = ["a", "b", "c", "d", "e", "f"].map(t => {
      const s = document.createElement("span");
      s.textContent = t;
      return parent.appendChild(s);
    });
    reconcileArrays(parent, nodes, nodes.slice(1, -1).reverse());
    expect(parent.textContent).toBe("edcb");
  });

  it("reconcileArrays does not anchor a moved end node on a node it has taken out", () => {
    const parent = document.createElement("div");
    const [a, b, c, d, e, f, g, h, i, j] = [..."abcdefghij"].map(t => {
      const s = document.createElement("span");
      s.textContent = t;
      return s;
    });
    // user code moved c past the tail, so it is the node after the list
    parent.append(a, b, d, e, f, g, h, i, j, c);
    const next = [a, i, b, f, h, c, d, e, j, g];
    reconcileArrays(parent, [a, b, c, d, e, f, g, h, i, j], next);
    expect(next.every(n => n.parentNode === parent)).toBe(true);
  });

  it("reconcileArrays places a node user code moved away when an end node moves", () => {
    for (const [moved, next] of [
      ["b", "bca"],
      ["c", "bxca"]
    ]) {
      const parent = document.createElement("div");
      const n = {};
      for (const t of "abcx") (n[t] = document.createElement("span")).textContent = t;
      parent.append(n.a, n.b, n.c);
      document.createElement("div").append(n[moved]);
      reconcileArrays(
        parent,
        [n.a, n.b, n.c],
        [...next].map(t => n[t])
      );
      expect(parent.textContent).toBe(next);
    }
  });

  it("reconcileArrays does not touch the parent when the nodes are the same", () => {
    const parent = new Proxy(document.createElement("div"), {
      get() {
        throw new Error("read the parent");
      }
    });
    const nodes = [document.createTextNode("a"), document.createElement("span")];
    reconcileArrays(parent, nodes, [...nodes]);
  });

  it("reconcileArrays ignores an index stamp left by an earlier pass", () => {
    const parent = document.createElement("div");
    const [a, b, c, d, e, f, g, h] = ["a", "b", "c", "d", "e", "f", "g", "h"].map(t => {
      const s = document.createElement("span");
      s.textContent = t;
      return parent.appendChild(s);
    });
    const x = document.createElement("span");
    x.textContent = "x";
    const text = () => [...parent.children].map(n => n.textContent).join("");
    // stamps e, f, b, c and d with their index in this order
    const first = [a, e, f, b, c, d, g, h];
    reconcileArrays(parent, [a, b, c, d, e, f, g, h], first);
    expect(text()).toBe("aefbcdgh");
    // f, b and d are gone, and their stamps name x, a and h
    reconcileArrays(parent, first, [e, c, x, a, g, h]);
    expect(text()).toBe("ecxagh");
  });

  // The migration rule from the slot-ownership change (May 2026): nothing
  // throws, a node moved out of the slot is never destroyed by it, and every
  // destructive op touches only nodes the slot owns. The prefix and suffix
  // walks match by identity alone, as they did then: a node moved away that
  // sits in the unchanged prefix or suffix stays where it was moved. Nodes in
  // the changed window are placed in list order.
  it("a moved-away node in the unchanged prefix stays where it was moved", () => {
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const [n1, n2, n3, n4] = ["1", "2", "3", "4"].map(mk);
    [n1, n2, n3].forEach(n => parent.appendChild(n));
    other.appendChild(n2);
    reconcileArrays(parent, [n1, n2, n3], [n1, n2, n3, n4]);
    expect([...parent.children].map(n => n.textContent)).toEqual(["1", "3", "4"]);
    expect(other.contains(n2)).toBe(true);
  });

  it("a removed node in the unchanged suffix stays removed", () => {
    const parent = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const [n0, n1, n2, n3] = ["0", "1", "2", "3"].map(mk);
    [n1, n2, n3].forEach(n => parent.appendChild(n));
    n3.remove();
    reconcileArrays(parent, [n1, n2, n3], [n0, n1, n2, n3]);
    expect([...parent.children].map(n => n.textContent)).toEqual(["0", "1", "2"]);
    expect(n3.parentNode).toBe(null);
  });

  it("a moved-away node the new list drops stays where it was moved", () => {
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const [a1, a2, a3, a4] = ["1", "2", "3", "4"].map(mk);
    [a1, a2, a3].forEach(n => parent.appendChild(n));
    other.appendChild(a2);
    reconcileArrays(parent, [a1, a2, a3], [a3, a4, a1]);
    expect([...parent.children].map(n => n.textContent)).toEqual(["3", "4", "1"]);
    expect(other.contains(a2)).toBe(true);
  });

  // A dead old node in the map branch used to be "replaced" by inserting the
  // new node at the region's end: [a, b] with a moved away, then [d, b, a],
  // came out [b, d, a]. The dead node is now consumed and d lands in order.
  it("the changed window is placed in list order around a moved-away node", () => {
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const [a, b, d] = ["a", "b", "d"].map(mk);
    parent.appendChild(a);
    parent.appendChild(b);
    other.appendChild(a);
    reconcileArrays(parent, [a, b], [d, b, a]);
    expect([...parent.children].map(n => n.textContent)).toEqual(["d", "b", "a"]);
  });

  // With the walks matching by identity, the node the append branch anchors
  // on can be one user code moved away. Anchoring on it threw NotFoundError
  // and halted reactivity; falling back to the region end put the insert past
  // the live suffix.
  it("reconcileArrays does not anchor an insert on a migrated suffix node", () => {
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const x = mk("x"),
      y = mk("y");
    other.appendChild(x);
    expect(() => reconcileArrays(parent, [x], [y, x])).not.toThrow();
    expect(parent.contains(y)).toBe(true);
    expect(other.contains(x)).toBe(true);
  });

  it("a prepend over a migrated tail stays in its slot and keeps reacting", () => {
    // via insert: render [z, x]; user code moves x into a modal; then [y, x].
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const x = mk("x"),
      y = mk("y"),
      z = mk("z"),
      w = mk("w");
    const parent = document.createElement("div");
    const before = parent.appendChild(mk("before"));
    const marker = parent.appendChild(document.createTextNode(""));
    const after = parent.appendChild(mk("after"));
    const other = document.createElement("div");
    const [list, setList] = createSignal([z, x]);
    createRoot(() => r.insert(parent, list, marker));
    flush();
    other.appendChild(x);
    setList([y, x]);
    expect(() => flush()).not.toThrow();
    const kids = [...parent.childNodes];
    expect(kids.indexOf(before)).toBeLessThan(kids.indexOf(y));
    expect(kids.indexOf(y)).toBeLessThan(kids.indexOf(marker));
    expect(kids.indexOf(marker)).toBeLessThan(kids.indexOf(after));
    expect(parent.contains(z)).toBe(false);
    // still reactive after the transition
    setList([y, w]);
    flush();
    expect(parent.contains(w)).toBe(true);
    expect(kids.indexOf(before)).toBeLessThan([...parent.childNodes].indexOf(w));
  });

  it("an insert after a migrated prefix node lands before the live suffix", () => {
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const x = mk("x"),
      y = mk("y"),
      s = mk("s");
    parent.appendChild(x);
    parent.appendChild(s);
    other.appendChild(x);
    reconcileArrays(parent, [x, s], [x, y, s]);
    expect([...parent.children].map(n => n.textContent)).toEqual(["y", "s"]);
  });

  it("an insert before a migrated suffix head anchors on the next live suffix node", () => {
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const mk = t => Object.assign(document.createElement("span"), { textContent: t });
    const x = mk("x"),
      y = mk("y"),
      s = mk("s");
    parent.appendChild(x);
    parent.appendChild(s);
    other.appendChild(x);
    reconcileArrays(parent, [x, s], [y, x, s]);
    expect([...parent.children].map(n => n.textContent)).toEqual(["y", "s"]);
  });

  it("reconcile keeps a migrated node alive when its array drops it", () => {
    // Insert [n1, n2, n3]; user code migrates n2 to another parent; then
    // reconcile from [n1, n2, n3] to [n1, n3]. The remove-branch and
    // map-fallback paths in reconcileArrays must skip n2 (it no longer
    // belongs to this parent).
    const n1 = document.createElement("span");
    const n2 = document.createElement("span");
    const n3 = document.createElement("span");
    n1.textContent = "1";
    n2.textContent = "2";
    n3.textContent = "3";
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const marker = parent.appendChild(document.createTextNode(""));

    const [val, setVal] = createSignal([n1, n2, n3]);
    createRoot(() => {
      r.insert(parent, val, marker);
    });
    flush();
    expect(parent.querySelectorAll("span").length).toBe(3);

    other.appendChild(n2);
    expect(other.contains(n2)).toBe(true);
    expect(parent.contains(n2)).toBe(false);

    setVal([n1, n3]);
    flush();
    expect(parent.contains(n1)).toBe(true);
    expect(parent.contains(n3)).toBe(true);
    expect(other.contains(n2)).toBe(true);
  });

  it("reconcile uses marker as after-anchor when tail has migrated", () => {
    // Insert [n1, n2, n3]; migrate n3 (the tail) elsewhere; then reconcile
    // by appending newNode at the tail position. The opening
    // `after = tail.parentNode === parentNode ? tail.nextSibling : marker`
    // fallback is what makes this safe — otherwise we'd read a sibling
    // pointer into the foreign parent's region.
    const n1 = document.createElement("span");
    const n2 = document.createElement("span");
    const n3 = document.createElement("span");
    n1.textContent = "1";
    n2.textContent = "2";
    n3.textContent = "3";
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const marker = parent.appendChild(document.createTextNode(""));
    const trailing = parent.appendChild(document.createElement("i"));
    trailing.textContent = "trailing";

    const [val, setVal] = createSignal([n1, n2, n3]);
    createRoot(() => {
      r.insert(parent, val, marker);
    });
    flush();

    other.appendChild(n3);
    expect(other.contains(n3)).toBe(true);

    const newNode = document.createElement("span");
    newNode.textContent = "new";
    setVal([n1, n2, newNode]);
    flush();

    expect(parent.contains(n1)).toBe(true);
    expect(parent.contains(n2)).toBe(true);
    expect(parent.contains(newNode)).toBe(true);
    expect(other.contains(n3)).toBe(true);
    // newNode must be inserted before the slot's marker, leaving the
    // post-marker trailing sibling intact.
    expect(newNode.nextSibling).toBe(marker);
    expect(parent.lastChild).toBe(trailing);
  });

  it("toggles a single node between two `Show`-style slots in different parents (#2357)", () => {
    // Canonical solidjs/solid#2357 shape: one DOM element referenced as the
    // JSX child of two `<Show>`s in different parents, toggled by a single
    // signal. Each toggle is one reactive flush in which both effects react;
    // their order in the queue is what the slot-ownership tag protects
    // against (clear-then-claim vs claim-then-clear must both leave the
    // element in exactly one parent).
    const node = document.createElement("div");
    node.textContent = "shared";
    const parentA = document.createElement("div");
    const parentB = document.createElement("div");
    const markerA = parentA.appendChild(document.createTextNode(""));
    const markerB = parentB.appendChild(document.createTextNode(""));

    const [mode, setMode] = createSignal("foo");

    createRoot(() => {
      r.insert(parentA, () => (mode() === "foo" ? node : null), markerA);
      r.insert(parentB, () => (mode() === "bar" ? node : null), markerB);
    });
    flush();
    expect(parentA.contains(node)).toBe(true);
    expect(parentB.contains(node)).toBe(false);

    setMode("bar");
    flush();
    expect(parentA.contains(node)).toBe(false);
    expect(parentB.contains(node)).toBe(true);

    setMode("foo");
    flush();
    expect(parentA.contains(node)).toBe(true);
    expect(parentB.contains(node)).toBe(false);

    setMode("bar");
    flush();
    expect(parentA.contains(node)).toBe(false);
    expect(parentB.contains(node)).toBe(true);

    // Final invariant: the node must exist in exactly one place at all times,
    // never duplicated, never destroyed by the slot it migrated away from.
    setMode("foo");
    flush();
    expect(parentA.contains(node)).toBe(true);
    expect(parentB.contains(node)).toBe(false);
    expect(node.isConnected || parentA.contains(node)).toBe(true);
  });

  it("preserves element identity and state across migration", () => {
    // The whole point of allowing migration in the first place: the same JS
    // object reference reaches the destination slot, so anything stored on
    // that reference (properties, event listeners, internal element state
    // like <video>.currentTime, <canvas> bitmap, attached widget instances)
    // comes along. This test asserts identity + arbitrary-property survival;
    // real-browser tests can validate media/canvas state continuity but jsdom
    // doesn't simulate playback.
    const video = document.createElement("video");
    video.src = "test.mp4";
    video.currentTime = 12.5;
    // Stand-in for any state a third-party widget or framework might attach:
    video._attached = { keepAlive: true, frame: 42 };
    let blurredOnce = false;
    video.addEventListener("blur", () => {
      blurredOnce = true;
    });

    const parentA = document.createElement("div");
    const parentB = document.createElement("div");
    const markerA = parentA.appendChild(document.createTextNode(""));
    const markerB = parentB.appendChild(document.createTextNode(""));

    const [mode, setMode] = createSignal("a");
    createRoot(() => {
      r.insert(parentA, () => (mode() === "a" ? video : null), markerA);
      r.insert(parentB, () => (mode() === "b" ? video : null), markerB);
    });
    flush();

    setMode("b");
    flush();
    setMode("a");
    flush();
    setMode("b");
    flush();

    // After three migrations the SAME element object must be the one in B.
    const found = parentB.querySelector("video");
    expect(found).toBe(video);
    // Properties set on the JS reference survive.
    expect(found.src.endsWith("test.mp4")).toBe(true);
    expect(found.currentTime).toBe(12.5);
    expect(found._attached).toEqual({ keepAlive: true, frame: 42 });
    // Event listeners survive (registered once, still firing).
    found.dispatchEvent(new Event("blur"));
    expect(blurredOnce).toBe(true);
  });

  it("reconcile swap-backward gate falls through safely when head migrated", () => {
    // Reorder [n1, n2, n3] -> [n3, n2]. n1 was migrated to another parent
    // before the reconcile and is not in the new list. The symmetric
    // end-swap detector would normally fire on the prefix/suffix pattern
    // here; the anchor-ownership gate must redirect to the map branch so
    // that the destructive `insertBefore(_, n1)` against a foreign anchor
    // never runs. n1 must remain in `other`, untouched.
    const n1 = document.createElement("span");
    const n2 = document.createElement("span");
    const n3 = document.createElement("span");
    n1.textContent = "1";
    n2.textContent = "2";
    n3.textContent = "3";
    const parent = document.createElement("div");
    const other = document.createElement("div");
    const marker = parent.appendChild(document.createTextNode(""));

    const [val, setVal] = createSignal([n1, n2, n3]);
    createRoot(() => {
      r.insert(parent, val, marker);
    });
    flush();

    other.appendChild(n1);
    expect(other.contains(n1)).toBe(true);

    expect(() => {
      setVal([n3, n2]);
      flush();
    }).not.toThrow();

    expect(other.contains(n1)).toBe(true);
    expect(parent.contains(n2)).toBe(true);
    expect(parent.contains(n3)).toBe(true);
    expect(parent.querySelectorAll("span").length).toBe(2);
  });
});

describe("r.insert with host option", () => {
  // The `host` option is how portals route event retargeting back to their
  // logical position in the source tree: every top-level node the slot
  // manages gets a live `_$host` getter backed by the provided accessor.
  // Crucially the mount parent is a REAL element (no proxy wrapper), so the
  // slot-ownership checks in cleanChildren/reconcileArrays behave normally —
  // these tests cover the runtime side of solidjs/solid#2757 and #2758.
  r.installHostTagging();

  it("tags top-level nodes (including created text nodes) with a live _$host getter", () => {
    const mount = document.createElement("div");
    const marker = mount.appendChild(document.createTextNode(""));
    let hostEl = document.createElement("section");
    const host = () => hostEl;

    const span = document.createElement("span");
    span.textContent = "content";
    const [val, setVal] = createSignal([span, "text"]);
    createRoot(() => {
      r.insert(mount, val, marker, undefined, { host });
    });
    flush();

    expect(span._$host).toBe(hostEl);
    // strings are normalized into text nodes — they must be tagged too
    const textNode = span.nextSibling;
    expect(textNode.nodeType).toBe(3);
    expect(textNode._$host).toBe(hostEl);

    // the getter is live: when the logical host moves, _$host follows
    const newHost = document.createElement("article");
    hostEl = newHost;
    expect(span._$host).toBe(newHost);

    setVal([span, "text"]);
    flush();
    expect(span._$host).toBe(newHost);
  });

  it("tags nodes on the static (non-reactive) insert path", () => {
    // Portal with non-reactive children resolves to a plain array and takes
    // insert's early-return path — no effect is created, but tagging must
    // still happen.
    const mount = document.createElement("div");
    const marker = mount.appendChild(document.createTextNode(""));
    const hostEl = document.createElement("section");

    const span = document.createElement("span");
    span.textContent = "static";
    r.insert(mount, [span, "text"], marker, undefined, { host: () => hostEl });

    expect(span._$host).toBe(hostEl);
    expect(span.nextSibling.nodeType).toBe(3);
    expect(span.nextSibling._$host).toBe(hostEl);
  });

  it("tags nodes inserted through the replaceChild path", () => {
    const mount = document.createElement("div");
    const marker = mount.appendChild(document.createTextNode(""));
    const hostEl = document.createElement("section");

    const startMarker = document.createTextNode("");
    const a = document.createElement("span");
    a.textContent = "a";
    const b = document.createElement("span");
    b.textContent = "b";

    const [val, setVal] = createSignal([startMarker, a]);
    createRoot(() => {
      r.insert(mount, val, marker, undefined, { host: () => hostEl });
    });
    flush();
    expect(a._$host).toBe(hostEl);

    // single-position swap drives reconcile's replaceChild branch — the
    // path the old proxy-based tagging never covered
    setVal([startMarker, b]);
    flush();
    expect(mount.contains(a)).toBe(false);
    expect(mount.contains(b)).toBe(true);
    expect(b._$host).toBe(hostEl);
  });

  it("portal-style keyed swaps replace content instead of accumulating (#2757)", () => {
    const mount = document.createElement("div");
    const marker = mount.appendChild(document.createTextNode(""));
    const hostEl = document.createElement("section");
    const startMarker = document.createTextNode("");

    const makeBranch = key => {
      const el = document.createElement("span");
      el.textContent = `content for key ${key}`;
      return el;
    };

    const [key, setKey] = createSignal(0);
    createRoot(() => {
      r.insert(mount, () => [startMarker, makeBranch(key())], marker, undefined, {
        host: () => hostEl
      });
    });
    flush();
    expect(mount.querySelectorAll("span").length).toBe(1);

    for (let i = 1; i <= 3; i++) {
      setKey(i);
      flush();
      expect(mount.querySelectorAll("span").length).toBe(1);
      expect(mount.querySelector("span").textContent).toBe(`content for key ${i}`);
    }
  });

  it("clears content fully when the slot empties", () => {
    const mount = document.createElement("div");
    const marker = mount.appendChild(document.createTextNode(""));
    const hostEl = document.createElement("section");

    const [val, setVal] = createSignal(["a", "b", "c"]);
    createRoot(() => {
      r.insert(mount, val, marker, undefined, { host: () => hostEl });
    });
    flush();
    expect(mount.textContent).toBe("abc");

    setVal([]);
    flush();
    expect(mount.textContent).toBe("");
  });

  it("keeps two host slots on the same mount isolated", () => {
    const mount = document.createElement("div");
    const markerA = mount.appendChild(document.createTextNode(""));
    const markerB = mount.appendChild(document.createTextNode(""));
    const hostA = document.createElement("section");
    const hostB = document.createElement("aside");

    const a1 = document.createElement("span");
    a1.textContent = "a1";
    const a2 = document.createElement("span");
    a2.textContent = "a2";
    const b1 = document.createElement("b");
    b1.textContent = "b1";

    const [aVal, setAVal] = createSignal([a1]);
    const [bVal] = createSignal([b1]);
    createRoot(() => {
      r.insert(mount, aVal, markerA, undefined, { host: () => hostA });
      r.insert(mount, bVal, markerB, undefined, { host: () => hostB });
    });
    flush();
    expect(a1._$host).toBe(hostA);
    expect(b1._$host).toBe(hostB);

    // swapping slot A must not disturb slot B's content or tagging
    setAVal([a2]);
    flush();
    expect(mount.contains(a1)).toBe(false);
    expect(mount.contains(a2)).toBe(true);
    expect(mount.contains(b1)).toBe(true);
    expect(a2._$host).toBe(hostA);
    expect(b1._$host).toBe(hostB);
  });

  it("does not tag nodes when no host option is given", () => {
    const mount = document.createElement("div");
    const marker = mount.appendChild(document.createTextNode(""));
    const span = document.createElement("span");

    const [val] = createSignal([span]);
    createRoot(() => {
      r.insert(mount, val, marker);
    });
    flush();
    expect(span._$host).toBeUndefined();
  });
});

// Compiler output for `{props.children}` / `{obj.prop}` (#5398):
//   insert(el, isStatic(props, "children") ? props.children : scope(() => props.children))
describe("r.insert isStatic children fast path (#5398)", () => {
  it("plain string children insert without an effect and stay put", () => {
    const parent = document.createElement("div");
    // Call-site shape: data property for a literal `children="Label"`.
    const props = { children: "Label" };
    createRoot(() => {
      r.insert(
        parent,
        r.isStatic(props, "children") ? props.children : r.scope(() => props.children)
      );
    });
    flush();
    expect(parent.textContent).toBe("Label");
    expect(r.isStatic(props, "children")).toBe(true);
  });

  it("getter children stay reactive through the scope branch", () => {
    const parent = document.createElement("div");
    const [text, setText] = createSignal("one");
    // Call-site shape: getter for `{children={text()}}`.
    const props = {
      get children() {
        return text();
      }
    };
    createRoot(() => {
      r.insert(
        parent,
        r.isStatic(props, "children") ? props.children : r.scope(() => props.children)
      );
    });
    flush();
    expect(parent.textContent).toBe("one");
    expect(r.isStatic(props, "children")).toBe(false);
    setText("two");
    flush();
    expect(parent.textContent).toBe("two");
  });
});
