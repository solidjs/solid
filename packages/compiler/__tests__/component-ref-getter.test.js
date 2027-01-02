const { transformSync } = require("esbuild");
const { compileBabel, compileOxc } = require("./parity/harness");

const compilers = {
  Babel: (source, options) => compileBabel(source, options, "ref.jsx"),
  Oxc: (source, options) => compileOxc(source, "ref", options)
};

function render(compile, generate, expression, refs, Box) {
  const source = `const view = <Box ref={${expression}} />;`;
  const output = compile(source, { generate, moduleName: "renderer" });
  const { code } = transformSync(output, { format: "cjs" });
  const renderer = {
    createComponent: (component, props) => component(props),
    applyRef: (callback, node) => callback(node)
  };
  new Function("require", "refs", "Box", code)(() => renderer, refs, Box);
}

for (const [name, compile] of Object.entries(compilers)) {
  describe(name + " component member refs", () => {
    for (const generate of ["dom", "universal"]) {
      describe(generate, () => {
        it.each(["refs.attach", "refs?.attach", 'refs["attach"]'])(
          "resolves %s once during setup, before the unowned callback",
          expression => {
            const calls = [];
            const refs = {
              get attach() {
                calls.push("read");
                return node => calls.push(node);
              }
            };
            render(compile, generate, expression, refs, props => {
              calls.push("component");
              props.ref("first");
              props.ref("second");
            });
            expect(calls).toEqual(["read", "component", "first", "second"]);
          }
        );

        it("assigns a writable member only when the component forwards its ref", () => {
          const refs = {};
          render(compile, generate, "refs.node", refs, props => {
            expect(refs.node).toBeUndefined();
            props.ref("element");
          });
          expect(refs.node).toBe("element");
        });
      });
    }

    it("leaves an unused member ref unread on the server", () => {
      const read = vi.fn();
      const refs = Object.defineProperty({}, "attach", { get: read });
      render(compile, "ssr", "refs.attach", refs, () => null);
      expect(read).not.toHaveBeenCalled();
    });
  });
}
