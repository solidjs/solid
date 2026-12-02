const babel = require("@babel/core");
const plugin = require("../index");

function compile(jsx, generate) {
  return babel.transformSync(`const view = ${jsx};`, {
    plugins: [[plugin, { generate, moduleName: "r-dom" }]],
    configFile: false,
    babelrc: false,
    filename: "children.jsx"
  }).code;
}

describe.each(["dom", "ssr", "universal"])("explicit component children (%s)", generate => {
  test.each([
    ["a comment-only body", "children={label()}", "{/* note */}"],
    ["an indentation-only body", "children={label()}", "\n  "],
    ["spaces before a newline", "children={label()}", "  \n  "],
    ["a spread before the prop", "{...props} children={label()}", "{/* note */}"],
    ["a spread after the prop", "children={label()} {...props}", "{/* note */}"]
  ])("keeps the prop with %s", (_, attributes, body) => {
    expect(compile(`<Label ${attributes}>${body}</Label>`, generate)).toBe(
      compile(`<Label ${attributes} />`, generate)
    );
  });

  test.each([
    ["a same-line space", " "],
    ["text", "body"],
    ["a conditional", '{show() ? "body" : null}']
  ])("gives %s precedence over the prop", (_, body) => {
    expect(compile(`<Label children={label()}>${body}</Label>`, generate)).toBe(
      compile(`<Label>${body}</Label>`, generate)
    );
  });
});
