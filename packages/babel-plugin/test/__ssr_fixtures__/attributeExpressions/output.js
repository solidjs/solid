import { ssrStyleProperties as _$ssrStyleProperties } from "r-server";
import { ssrOption as _$ssrOption } from "r-server";
import { ssrSelect as _$ssrSelect } from "r-server";
import { memo as _$memo } from "r-server";
import { ssrClassName as _$ssrClassName } from "r-server";
import { ssrStyle as _$ssrStyle } from "r-server";
import { ssrGroup as _$ssrGroup } from "r-server";
import { ssrStyleProperty as _$ssrStyleProperty } from "r-server";
import { ssrAttribute as _$ssrAttribute } from "r-server";
import { escape as _$escape } from "r-server";
import { ssrElement as _$ssrElement } from "r-server";
import { ssrElementAttribute as _$ssrElementAttribute } from "r-server";
import { ssr as _$ssr } from "r-server";
import { ssrLinkClaim as _$ssrLinkClaim } from "r-server";
var _ref$, _v$, _v$2, _v$26, _v$28, _v$49, _v$50, _v$51, _v$52, _v$53;
var _tmpl$ = ['<a href="/" class="', '"', ">Welcome</a>"],
  _tmpl$2 = ["<div>", "</div>"],
  _tmpl$3 = "<div><div/></div>",
  _tmpl$4 = ["<div foo", ' style="', '"', ">", "</div>"],
  _tmpl$5 = ["<div", ' class="', '"></div>'],
  _tmpl$6 = '<div class="a" className="b"></div>',
  _tmpl$7 = ["<div", ">Hi</div>"],
  _tmpl$8 = ['<div style="', '" class="', '"></div>'],
  _tmpl$9 = "<div></div>",
  _tmpl$0 = "<div onclick=\"console.log('hi')\"></div>",
  _tmpl$1 = '<input type="checkbox" checked>',
  _tmpl$10 = ['<input type="checkbox"', ">"],
  _tmpl$11 = '<div class="`a">`$`</div>',
  _tmpl$12 = ["<button", ' type="button">Write</button>'],
  _tmpl$13 = ['<button class="', '">Hi</button>'],
  _tmpl$14 = ["<div", "></div>"],
  _tmpl$15 = ["<div><input", "", "", " readonly><input", "", "", "", "></div>"],
  _tmpl$16 = ['<div style="', '"></div>'],
  _tmpl$17 = '<div data="&quot;hi&quot;" data2="&quot;"></div>',
  _tmpl$18 = ["<div", ">", "</div>"],
  _tmpl$19 = ["<div>", "", "</div>"],
  _tmpl$20 =
    '<div class="class1 class2 class3 class4 class5 class6" style="color:red;background-color:blue !important;border:1px solid black;font-size:12px;" random="random1 random2\n    random3 random4"></div>',
  _tmpl$21 = ["<button", "></button>"],
  _tmpl$22 = '<input value="10">',
  _tmpl$23 = ["<select><option", "", ">Red</option><option", "", ">Blue</option></select>"],
  _tmpl$24 = "<img src>",
  _tmpl$25 = "<div><img src></div>",
  _tmpl$26 = '<img src loading="lazy">',
  _tmpl$27 = '<div><img src loading="lazy"></div>',
  _tmpl$28 = "<iframe src></iframe>",
  _tmpl$29 = "<div><iframe src></iframe></div>",
  _tmpl$30 = '<iframe src loading="lazy"></iframe>',
  _tmpl$31 = '<div><iframe src loading="lazy"></iframe></div>',
  _tmpl$32 = '<div title="&lt;u>data&lt;/u>"></div>',
  _tmpl$33 = '<div true truestr="true" truestrjs="true"></div>',
  _tmpl$34 = '<div falsestr="false" falsestrjs="false"></div>',
  _tmpl$35 = "<div true></div>",
  _tmpl$36 = ['<div a b c d f="0" g h', "", "", " l></div>"],
  _tmpl$37 = '<math display="block"><mrow></mrow></math>',
  _tmpl$38 = "<mrow><mi>x</mi><mo>=</mo></mrow>",
  _tmpl$39 = ["<video", "></video>"],
  _tmpl$40 = "<video playsinline></video>",
  _tmpl$41 = "<video></video>",
  _tmpl$42 = '<video poster="1.jpg"></video>',
  _tmpl$43 = '<div><video poster="1.jpg"></video></div>',
  _tmpl$44 = "<div><video></video></div>",
  _tmpl$45 = ['<div style="', '"', "></div>"],
  _tmpl$46 = ['<button type="button"', "", "", ">", "</button>"],
  _tmpl$47 = ["<style>", "</style>"],
  _tmpl$48 = ['<div class="bg-(--bg)" style="', '"></div>'],
  _tmpl$49 = ['<div class="progress-fill" style="', '"></div>'],
  _tmpl$50 = [
    "<div><textarea>",
    "</textarea><textarea>",
    "</textarea><textarea>",
    "</textarea><textarea></textarea><textarea>",
    "</textarea><textarea>static content</textarea><textarea>static content</textarea></div>"
  ],
  _tmpl$51 = [
    "<div><video muted></video><video></video><video></video><video muted></video><video",
    '></video><video src="test.mp4" muted></video></div>'
  ],
  _tmpl$52 = ["<div><textarea>a &lt;b> &amp; c</textarea>", "", "", "</div>"],
  _tmpl$53 = "if (a < b) { x && y }",
  _tmpl$54 = "a < b { x: 1 }",
  _tmpl$55 = "a &lt; b",
  _tmpl$56 = ["<div", "", "", "></div>"],
  _tmpl$57 = "<div class></div>",
  _tmpl$58 = ["<div", "", "></div>"];
var _lk$ = {
  href: "/"
};
var _sk$ = k => k === "foo" || k === "disabled" || k === "title" || k === "style" || k === "class",
  _sk$2 = k => k === "class" || k === "style",
  _sk$3 = k => k === "something",
  _sk$4 = k => k === "data-dynamic" || k === "data-static",
  _sk$5 = k => k === "class" || k === "data-kind",
  _sk$6 = k => k === "class" || k === "data-id",
  _sk$7 = k => k === "id",
  _sk$8 = k => k === "disabled" || k === "type" || k === "tabindex" || k === "style",
  _sk$9 = k => k === "class",
  _sk$0 = k => k === "title";
import * as styles from "./styles.module.css";
import { binding } from "somewhere";
function refFn() {}
const refConst = null;
const selected = true;
let id = "my-h1";
let link;
const template = _$ssrElement(
  "div",
  [
    {
      id: "main"
    },
    results
  ],
  _$ssrElement(
    "h1",
    [
      {
        id: "my-h1"
      },
      results
    ],
    ((_ref$ = link), _$ssr(_tmpl$, "ccc ddd", _$ssrLinkClaim(_lk$))),
    false,
    _sk$,
    () =>
      " foo disabled" +
      _$ssrElementAttribute("title", welcoming()) +
      _$ssrElementAttribute("style", {
        "background-color": color(),
        "margin-right": "40px"
      }) +
      _$ssrElementAttribute("class", [
        "base",
        {
          dynamic: dynamic(),
          selected
        }
      ])
  ),
  false,
  _sk$2,
  () =>
    _$ssrElementAttribute("class", {
      selected: unknown
    }) +
    _$ssrElementAttribute("style", {
      color
    })
);
const template2 = _$ssrElement(
  "div",
  () => getProps("test"),
  [
    ((_v$ = _$escape(rowId)), _$ssr(_tmpl$2, _v$)),
    ((_v$2 = () => _$escape(row.label)), _$ssr(_tmpl$2, _v$2)),
    _$ssr(_tmpl$3)
  ],
  false
);
var _g$ = _$ssrGroup(
  () => [_$ssrAttribute("name", _$escape(state.name, true)), _$escape(/*@static*/ state.content)],
  2
);
const template3 = _$ssr(
  _tmpl$4,
  _$ssrAttribute("id", _$escape(state.id, true)),
  _$ssrStyleProperty("background-color:", _$escape(state.color, true)),
  _g$,
  _g$
);
var _v$5 = () => _$ssrAttribute("className", _$escape(state.class, true));
const template4 = _$ssr(_tmpl$5, _v$5, "ccc:ddd");
const template5 = _$ssr(_tmpl$6);
var _v$7 = () =>
  (_v$6 => (_v$6 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$6))))(someStyle());
const template6 = _$ssr(_tmpl$7, _v$7);
let undefVar;
var _v$8 = () =>
  _$ssrStyle({
    "background-color": color(),
    "margin-right": "40px",
    ...props.style
  });
const template7 = _$ssr(_tmpl$8, _v$8, undefVar ? "other-class2" : "");
let refTarget;
var _ref$2 = refTarget;
const template8 = _$ssr(_tmpl$9);
var _ref$3 = e => console.log(e);
const template9 = _$ssr(_tmpl$9);
var _ref$4 = refFactory();
const template10 = _$ssr(_tmpl$9);
const template12 = _$ssr(_tmpl$0);
const template13 = _$ssr(_tmpl$1);
var _v$9 = () => _$ssrAttribute("checked", _$escape(state.visible, true));
const template14 = _$ssr(_tmpl$10, _v$9);
const template15 = _$ssr(_tmpl$11);
const template16 = _$ssr(
  _tmpl$12,
  (_v$0 => (_v$0 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$0))))([
    "static",
    {
      hi: "k"
    }
  ])
);
const template17 = _$ssr(_tmpl$13, "a  b  c");
const template18 = _$ssrElement(
  "div",
  () => ({
    get [key()]() {
      return props.value;
    }
  }),
  undefined,
  false
);
const template19 = _$ssr(
  _tmpl$14,
  (_v$1 => (_v$1 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$1))))([
    {
      "bg-red-500": true
    },
    "flex flex-col"
  ])
);
var _g$3 = _$ssrGroup(
    () => [
      _$ssrAttribute("min", _$escape(min(), true)),
      _$ssrAttribute("max", _$escape(max(), true))
    ],
    2
  ),
  _g$2 = _$ssrGroup(
    () => [
      _$ssrAttribute("min", _$escape(min(), true)),
      _$ssrAttribute("max", _$escape(max(), true))
    ],
    2
  ),
  _v$10 = () => _$ssrAttribute("value", _$escape(s(), true)),
  _v$13 = () => _$ssrAttribute("checked", _$escape(s2(), true));
const template20 = _$ssr(
  _tmpl$15,
  _v$10,
  _g$3,
  _g$3,
  _v$13,
  _g$2,
  _g$2,
  _$ssrAttribute("readonly", _$escape(value, true))
);
var _v$16 = () =>
  _$ssrStyle({
    a: "static",
    ...rest
  });
const template21 = _$ssr(_tmpl$16, _v$16);
const template22 = _$ssr(_tmpl$17);
var _v$17 = () => _$ssrAttribute("disabled", "t" in test),
  _v$18 = () => "t" in test && "true";
const template23 = _$ssr(_tmpl$18, _v$17, _v$18);
const template24 = _$ssrElement("a", props, undefined, false, _sk$3, " something");
var _v$19 = () => _$escape(props.children),
  _v$20 = _$ssrElement("a", props, undefined, false, _sk$3, " something");
const template25 = _$ssr(_tmpl$19, _v$19, _v$20);
const template26 = _$ssrElement(
  "div",
  [
    {
      start: "Hi",
      middle: middle
    },
    spread
  ],
  "Hi",
  false
);
const template27 = _$ssrElement(
  "div",
  [
    {
      start: "Hi"
    },
    first,
    {
      middle: middle
    },
    second
  ],
  "Hi",
  false
);
const template28 = _$ssrElement(
  "label",
  api,
  [
    _$ssrElement("span", api, ["Input is ", () => (api() ? "checked" : "unchecked")], false),
    _$ssrElement("input", api, undefined, false),
    _$ssrElement("div", api, undefined, false)
  ],
  false
);
var _v$21 = !!someValue;
const template29 = _$ssr(_tmpl$18, _$ssrAttribute("attribute", !!someValue), _v$21);
const template30 = _$ssr(_tmpl$20);
var _v$22 = () =>
  _$ssrStyleProperty("background-color:", _$escape(getStore.itemProperties.color, true));
const template31 = _$ssr(_tmpl$16, _v$22);
const template32 = _$ssr(
  _tmpl$16,
  _$ssrStyleProperty("background-color:", _$escape(undefined, true))
);
const template33 = [
  _$ssr(
    _tmpl$21,
    (_v$23 => (_v$23 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$23))))(styles.button)
  ),
  _$ssr(
    _tmpl$21,
    (_v$24 => (_v$24 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$24))))(
      styles["foo--bar"]
    )
  ),
  ((_v$26 = () =>
    (_v$25 => (_v$25 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$25))))(
      styles.foo.bar
    )),
  _$ssr(_tmpl$21, _v$26)),
  ((_v$28 = () =>
    (_v$27 => (_v$27 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$27))))(
      styles[foo()]
    )),
  _$ssr(_tmpl$21, _v$28))
];
var _ref$5 = a().b.c;
const template35 = _$ssr(_tmpl$9);
var _ref$6 = a().b?.c;
const template36 = _$ssr(_tmpl$9);
var _ref$7 = a() ? b : c;
const template37 = _$ssr(_tmpl$9);
var _ref$8 = a() ?? b;
const template38 = _$ssr(_tmpl$9);
const template39 = _$ssr(_tmpl$22);
var _v$29 = () => _$ssrStyleProperty("color:", _$escape(a(), true));
const template40 = _$ssr(_tmpl$16, _v$29);
var _s$ = _$ssrSelect(state.color),
  _v$31 = () => _$ssrOption(Color.Red, _s$),
  _v$33 = () => _$ssrOption(Color.Blue, _s$),
  _v$30 = () => _$ssrAttribute("value", _$escape(Color.Red, true)),
  _v$32 = () => _$ssrAttribute("value", _$escape(Color.Blue, true));
const template41 = _$ssr(_tmpl$23, _v$30, _v$31, _v$32, _v$33);
const template42 = _$ssr(_tmpl$24);
const template43 = _$ssr(_tmpl$25);
const template44 = _$ssr(_tmpl$26);
const template45 = _$ssr(_tmpl$27);
const template46 = _$ssr(_tmpl$28);
const template47 = _$ssr(_tmpl$29);
const template48 = _$ssr(_tmpl$30);
const template49 = _$ssr(_tmpl$31);
const template50 = _$ssr(_tmpl$32);
var _ref$9 = binding;
const template51 = _$ssr(_tmpl$9);
var _ref$0 = binding.prop;
const template52 = _$ssr(_tmpl$9);
var _ref$1 = refFn;
const template53 = _$ssr(_tmpl$9);
var _ref$10 = refConst;
const template54 = _$ssr(_tmpl$9);
var _ref$11 = refUnknown;
const template55 = _$ssr(_tmpl$9);
const template56 = _$ssr(_tmpl$33);
const template57 = _$ssr(_tmpl$34);
const template58 = _$ssr(_tmpl$9);
const template59 = _$ssr(_tmpl$35);
const template60 = _$ssr(
  _tmpl$36,
  _$ssrAttribute("i", _$escape(undefined, true)),
  _$ssrAttribute("j", _$escape(null, true)),
  _$ssrAttribute("k", void 0)
);
const template61 = _$ssr(_tmpl$37);
const template62 = _$ssr(_tmpl$38);
const template63 = _$ssr(_tmpl$16, _$ssrStyleProperty("background:", "red"));
const template64 = _$ssr(
  _tmpl$16,
  _$ssrStyleProperties("background:", "red", "color:", "green", "margin:", 3, "padding:", 0.4)
);
const template65 = _$ssr(
  _tmpl$16,
  _$ssrStyleProperties(
    "background:",
    "red",
    "color:",
    "green",
    "border:",
    _$escape(undefined, true)
  )
);
var _v$34 = () =>
  _$ssrStyleProperties(
    "background:",
    "red",
    "color:",
    "green",
    "border:",
    _$escape(signal(), true)
  );
const template66 = _$ssr(_tmpl$16, _v$34);
const template67 = _$ssr(
  _tmpl$16,
  _$ssrStyleProperties(
    "background:",
    "red",
    "color:",
    "green",
    "border:",
    _$escape(somevalue, true)
  )
);
var _v$35 = () =>
  _$ssrStyleProperties(
    "background:",
    "red",
    "color:",
    "green",
    "border:",
    _$escape(some.access, true)
  );
const template68 = _$ssr(_tmpl$16, _v$35);
const template69 = _$ssr(
  _tmpl$16,
  _$ssrStyleProperties("background:", "red", "color:", "green", "border:", _$escape(null, true))
);
const template70 = _$ssr(_tmpl$39, _$ssrAttribute("playsinline", _$escape(value, true)));
const template71 = _$ssr(_tmpl$40);
const template72 = _$ssr(_tmpl$41);
const template73 = _$ssr(_tmpl$42);
const template74 = _$ssr(_tmpl$43);
const template75 = _$ssr(_tmpl$41);
const template76 = _$ssr(_tmpl$44);

// STATIC TESTS

const template77 = _$ssr(
  _tmpl$16,
  _$ssrStyleProperties(
    "width:",
    _$escape(props.width, true),
    "height:",
    _$escape(props.height, true)
  )
);
var _v$36 = () => _$ssrAttribute("something", _$escape(color(), true));
const template78 = _$ssr(
  _tmpl$45,
  _$ssrStyleProperties(
    "width:",
    _$escape(props.width, true),
    "height:",
    _$escape(props.height, true)
  ),
  _v$36
);
var _v$37 = () =>
  _$ssrStyleProperties(
    "width:",
    _$escape(props.width, true),
    "height:",
    _$escape(/* @static */ props.height, true)
  );
const template79 = _$ssr(_tmpl$45, _v$37, _$ssrAttribute("something", _$escape(color(), true)));

// STATIC TESTS SPREADS

const propsSpread = {
  something: color(),
  style: {
    "background-color": color(),
    color: /* @static*/ color(),
    "margin-right": /* @static */ props.right
  }
};
const template80 = _$ssrElement("div", propsSpread, undefined, false);
const template81 = _$ssrElement("div", propsSpread, undefined, false);
const template82 = _$ssrElement(
  "div",
  propsSpread,
  undefined,
  false,
  _sk$4,
  () =>
    _$ssrElementAttribute("data-dynamic", color()) + _$ssrElementAttribute("data-static", color())
);
const template83 = _$ssrElement(
  "div",
  propsSpread,
  undefined,
  false,
  _sk$4,
  () =>
    _$ssrElementAttribute("data-dynamic", color()) + _$ssrElementAttribute("data-static", color())
);
const template84 = _$ssrElement(
  "div",
  [propsSpread1, propsSpread2, propsSpread3],
  undefined,
  false,
  _sk$4,
  () =>
    _$ssrElementAttribute("data-dynamic", color()) + _$ssrElementAttribute("data-static", color())
);

// STATIC PROPERTY OF OBJECT ACCESS

// https://github.com/ryansolid/dom-expressions/issues/252#issuecomment-1572220563
const styleProp = {
  style: {
    width: props.width,
    height: props.height
  }
};
const template85 = _$ssr(
  _tmpl$14,
  (_v$38 => (_v$38 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$38))))(styleProp.style)
);
var _v$40 = () =>
  (_v$39 => (_v$39 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$39))))(styleProp.style);
const template86 = _$ssr(_tmpl$14, _v$40);
const style = {
  background: "red",
  border: "solid black " + count() + "px"
};
var _v$41 = () => _$ssrAttribute("aria-label", _$escape(count(), true)),
  _v$44 = () => _$escape(count());
const template87 = _$ssr(
  _tmpl$46,
  _v$41,
  (_v$42 => (_v$42 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$42))))(style),
  (_v$43 => (_v$43 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$43))))(style),
  _v$44
);
var _v$45 = () => _$ssrAttribute("aria-label", _$escape(count(), true)),
  _v$48 = () => _$escape(count());
const template88 = _$ssr(
  _tmpl$46,
  _v$45,
  (_v$46 => (_v$46 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$46))))(style),
  (_v$47 => (_v$47 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$47))))(style),
  _v$48
);
const css = () => "&{color:red}";
const template89 = [
  ((_v$49 = () => css()), _$ssr(_tmpl$47, _v$49)),
  ((_v$50 = () => css()), _$ssr(_tmpl$47, _v$50)),
  ((_v$51 = () => css()), _$ssr(_tmpl$47, _v$51)),
  ((_v$52 = () => css()), _$ssr(_tmpl$47, _v$52)),
  ((_v$53 = () => css()), _$ssr(_tmpl$47, _v$53))
];
const styleProps = {
  children: css
};
const template90 = [
  _$ssrElement("style", styleProps, () => css(), false),
  _$ssrElement(
    "style",
    [
      styleProps,
      {
        get children() {
          return css();
        }
      }
    ],
    undefined,
    false
  ),
  _$ssrElement(
    "style",
    [
      styleProps,
      {
        get innerHTML() {
          return css();
        }
      }
    ],
    undefined,
    false
  ),
  _$ssrElement(
    "style",
    [
      styleProps,
      {
        get innerText() {
          return css();
        }
      }
    ],
    undefined,
    false
  ),
  _$ssrElement(
    "style",
    [
      styleProps,
      {
        get textContent() {
          return css();
        }
      }
    ],
    undefined,
    false
  )
];
const nope = () => undefined;
var _v$54 = () => _$ssrStyleProperty("--bg:", _$escape(nope(), true));
const template91 = _$ssr(_tmpl$48, _v$54);
const template92 = _$ssr(_tmpl$9);
var _v$55 = () => _$ssrAttribute("data-test", _$escape(state.flag || undefined, true));
const template93 = _$ssr(_tmpl$14, _v$55);
function Progress(props) {
  var _v$56 = () =>
    _$ssrStyleProperty(
      _$escape(props.orientation === "y" ? "height" : "width", true) + ":",
      `${props.value * 100}%`
    );
  return _$ssr(_tmpl$49, _v$56);
}
var _v$57 = () => _$escape(dynamicProperty()),
  _v$58 = () => _$escape(dynamicProperty()),
  _v$59 = () => _$escape(dynamicContent()),
  _v$60 = () => _$escape(dynamicContent());
const template94 = _$ssr(_tmpl$50, _v$57, _v$58, _v$59, _v$60);
var _v$61 = () => _$ssrAttribute("muted", _$escape(dynamicAttribute(), true));
const template95 = _$ssr(_tmpl$51, _v$61);
var _v$62 = _$ssrElement(
    "textarea",
    [
      spread,
      {
        value: "a <b> & c"
      }
    ],
    undefined,
    false
  ),
  _v$63 = _$ssrElement(
    "textarea",
    [
      spread,
      {
        value: "static"
      }
    ],
    undefined,
    false
  ),
  _v$64 = _$ssrElement(
    "textarea",
    [
      {
        value: "static"
      },
      spread
    ],
    undefined,
    false
  );
const template96 = _$ssr(_tmpl$52, _v$62, _v$63, _v$64);
const template97 = [
  _$ssrElement("script", spread, _$ssr(_tmpl$53), false),
  _$ssrElement("style", spread, _$ssr(_tmpl$54), false),
  _$ssrElement("div", spread, _$ssr(_tmpl$55), false)
];

// Static attributes after the last spread bake into ssrElement's attribute
// string with their keys skipped on the spread; statics before a spread, and
// anything between two spreads, stay a source the spread can override.
const template110 = _$ssrElement(
  "li",
  spread,
  undefined,
  false,
  _sk$5,
  ' class="row" data-kind="item"'
);
const template111 = _$ssrElement(
  "li",
  [
    {
      class: "row",
      "data-kind": "item"
    },
    spread
  ],
  undefined,
  false
);
const template112 = _$ssrElement(
  "li",
  spread,
  () => _$escape(dynamicContent()),
  false,
  _sk$6,
  () => ' class="row"' + _$ssrElementAttribute("data-id", dynamicAttribute())
);
const template113 = _$ssrElement(
  "div",
  [
    first,
    {
      class: "x"
    },
    second
  ],
  undefined,
  false,
  _sk$7,
  ' id="y"'
);
const template114 = _$ssrElement(
  "input",
  spread,
  undefined,
  false,
  _sk$8,
  ' type="text" tabindex="0" style=" color:red;top:0 "'
);
const template115 = _$ssrElement(
  "textarea",
  [
    spread,
    {
      innerHTML: "<b>x</b>"
    }
  ],
  undefined,
  false
);
const template116 = _$ssrElement(
  "li",
  spread,
  undefined,
  false,
  _sk$5,
  ' class="row" data-kind="item"'
);
var _v$65 = () =>
  _$ssrStyleProperties(
    "color:",
    _$escape(color(), true),
    _$escape(key, true) + ":",
    _$escape(size(), true),
    "margin-right:",
    "40px"
  );
const template117 = _$ssr(_tmpl$16, _v$65);
const nullishAttributes = _$ssr(
  _tmpl$56,
  (_v$66 => (_v$66 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$66))))(null),
  (_v$67 => (_v$67 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$67))))(undefined),
  _$ssrAttribute("title", _$escape(null, true))
);
var _g$4 = _$ssrGroup(
  () => [
    (_v$68 => (_v$68 == null ? "" : _$ssrAttribute("style", _$ssrStyle(_v$68))))(props.style),
    (_v$70 => (_v$70 == null ? "" : _$ssrAttribute("class", _$ssrClassName(_v$70))))(props.class),
    _$ssrAttribute("title", _$escape(props.title, true))
  ],
  3
);
const nullableAttributes = _$ssr(_tmpl$56, _g$4, _g$4, _g$4);
const emptyAttributes = _$ssr(_tmpl$57);

// solidjs/solid#4081: a ref expression that calls something is evaluated
// beside a spread too, as the template path evaluates it (`_ref$ = expr`), so
// a ref factory's owned setup runs on both sides. It runs in the attrs thunk:
// after the spread and the tail markup, before the children. A call-free ref
// (`ref={link}`, template116) is not evaluated.
const spreadRefFactory = _$ssrElement(
  "div",
  spread,
  undefined,
  false,
  undefined,
  () => (refFactory(), "")
);
const spreadRefTail = _$ssrElement(
  "div",
  spread,
  undefined,
  false,
  _sk$9,
  () => ([refFactory(), props.ref], ' class="row"')
);
const spreadRefDynamicTail = _$ssrElement(
  "input",
  spread,
  undefined,
  false,
  _sk$0,
  () => _$ssrElementAttribute("title", title()) + (refFactory(), "")
);

// only `+` writes its operands, so only `+` escapes them
var _g$5 = _$ssrGroup(
  () => [
    _$ssrAttribute("hidden", a() !== b()),
    _$ssrAttribute("title", "n" + (c() - d()) + _$escape(e(), true))
  ],
  2
);
const comparedAttributes = _$ssr(_tmpl$58, _g$5, _g$5);
var _v$75 = () => a() === "<i>";
const comparedContent = _$ssr(_tmpl$2, _v$75);
