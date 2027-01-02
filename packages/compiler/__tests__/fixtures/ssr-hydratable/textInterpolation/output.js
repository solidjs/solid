import { scope as _$scope } from "r-server";
import { escape as _$escape } from "r-server";
import { ssr as _$ssr } from "r-server";
import { ssrHydrationKey as _$ssrHydrationKey } from "r-server";
import { ssrHoles as _$ssrHoles } from "r-server";
import { ssrElement as _$ssrElement } from "r-server";
var _tmpl$ = ["<span", ">Hello </span>"];
var _tmpl$2 = ["<span", "> John</span>"];
var _tmpl$3 = ["<span", ">Hello John</span>"];
var _tmpl$4 = [
	"<span",
	">Hello <!--$-->",
	"<!--/--></span>"
];
var _tmpl$5 = [
	"<span",
	"><!--$-->",
	"<!--/--> John</span>"
];
var _tmpl$6 = [
	"<span",
	"><!--$-->",
	"<!--/--> <!--$-->",
	"<!--/--></span>"
];
var _tmpl$7 = [
	"<span",
	"> <!--$-->",
	"<!--/--> <!--$-->",
	"<!--/--> </span>"
];
var _tmpl$8 = [
	"<span",
	"> <!--$-->",
	"<!--/--><!--$-->",
	"<!--/--> </span>"
];
var _tmpl$9 = ["<span", ">Hello</span>"];
var _tmpl$10 = ["<span", ">&nbsp;&lt;Hi&gt;&nbsp;</span>"];
var _tmpl$11 = ["<span", ">Hi&lt;script>alert();&lt;/script></span>"];
var _tmpl$12 = ["<span", ">Hello World!</span>"];
var _tmpl$13 = ["<span", ">4 + 5 = 9</span>"];
var _tmpl$14 = [
	"<div",
	"><!--$-->",
	"<!--/-->\nd</div>"
];
var _tmpl$15 = [
	"<div",
	">",
	"</div>"
];
var _tmpl$16 = [
	"<span",
	"> <!--$-->",
	"<!--/--></span>"
];
var _tmpl$17 = [
	"<span",
	"><!--$-->",
	"<!--/--> </span>"
];
var _tmpl$18 = ["<div", " normal=\"Search&#8230;\" title=\"Search&amp;hellip;\"></div>"];
var _tmpl$19 = [
	"<div",
	"><div></div><!--$-->",
	"<!--/--></div>"
];
var _tmpl$20 = ["<p", " title=\"Next &#8594;\">Next &#8594; <style>.a::after{content:\"→\"}</style></p>"];
var _tmpl$21 = ["<style-guide", ">Next &#8594;</style-guide>"];
var _tmpl$22 = ".a::after{content:\"→\"}";
var _tmpl$23 = ["<script", ">x = \"<\/scripture>→\";<\/script>"];
var _tmpl$24 = ["<p", " title=\"café\">café </p>"];
var _tmpl$25 = "→";
var _tmpl$26 = ["<script", ">h = \"<!--<script><\/script>→\";<\/script>"];
var _tmpl$27 = ["<svg", "><text><![CDATA[→]]></text></svg>"];
var _tmpl$28 = "<span>→</span>";
var _tmpl$29 = ["<div", "><style data-x=a'b>.a::after{content:\"→\"}</style></div>"];
var _tmpl$30 = ["<div", "><plaintext><p>→</p></div>"];
var _sk$ = (k) => k === "title" || k === "data-static";
var _v$ = _$ssrHydrationKey();
const trailing = _$ssr(_tmpl$, _v$);
var _v$2 = _$ssrHydrationKey();
const leading = _$ssr(_tmpl$2, _v$2);
var _v$3 = _$ssrHydrationKey();
/* prettier-ignore */
const extraSpaces = _$ssr(_tmpl$3, _v$3);
var _v$4 = _$ssrHydrationKey(), _v$5 = _$escape(name);
const trailingExpr = _$ssr(_tmpl$4, _v$4, _v$5);
var _v$6 = _$ssrHydrationKey(), _v$7 = _$escape(greeting);
const leadingExpr = _$ssr(_tmpl$5, _v$6, _v$7);
var _v$8 = _$ssrHydrationKey(), _v$9 = _$escape(greeting), _v$10 = _$escape(name);
/* prettier-ignore */
const multiExpr = _$ssr(_tmpl$6, _v$8, _v$9, _v$10);
var _v$11 = _$ssrHydrationKey(), _v$12 = _$escape(greeting), _v$13 = _$escape(name);
/* prettier-ignore */
const multiExprSpaced = _$ssr(_tmpl$7, _v$11, _v$12, _v$13);
var _v$14 = _$ssrHydrationKey(), _v$15 = _$escape(greeting), _v$16 = _$escape(name);
/* prettier-ignore */
const multiExprTogether = _$ssr(_tmpl$8, _v$14, _v$15, _v$16);
var _v$17 = _$ssrHydrationKey();
/* prettier-ignore */
const multiLine = _$ssr(_tmpl$9, _v$17);
var _v$18 = _$ssrHydrationKey();
/* prettier-ignore */
const multiLineTrailingSpace = _$ssr(_tmpl$3, _v$18);
var _v$19 = _$ssrHydrationKey();
/* prettier-ignore */
const multiLineNoTrailingSpace = _$ssr(_tmpl$3, _v$19);
var _v$20 = _$ssrHydrationKey();
/* prettier-ignore */
const escape = _$ssr(_tmpl$10, _v$20);
/* prettier-ignore */
const escape2 = Comp({ children: "\xA0<Hi>\xA0" });
/* prettier-ignore */
const escape3 = "\xA0<Hi>\xA0";
var _v$21 = _$ssrHydrationKey();
const injection = _$ssr(_tmpl$11, _v$21);
let value = "World";
var _v$22 = _$ssrHydrationKey();
const evaluated = _$ssr(_tmpl$12, _v$22);
let number = 4 + 5;
var _v$23 = _$ssrHydrationKey();
const evaluatedNonString = _$ssr(_tmpl$13, _v$23);
var _v$24 = _$ssrHydrationKey(), _v$25 = _$escape(s);
const newLineLiteral = _$ssr(_tmpl$14, _v$24, _v$25);
var _v$26 = _$ssrHydrationKey(), _v$27 = _$escape(expr);
const trailingSpace = _$ssr(_tmpl$15, _v$26, _v$27);
const trailingSpaceComp = Comp({ children: expr });
const trailingSpaceFrag = expr;
var _v$28 = _$ssrHydrationKey(), _v$29 = _$escape(expr);
const leadingSpaceElement = _$ssr(_tmpl$16, _v$28, _v$29);
const leadingSpaceComponent = Div({ get children() {
	return [" ", expr];
} });
const leadingSpaceFragment = [" ", expr];
var _v$30 = _$ssrHydrationKey(), _v$31 = _$escape(expr);
const trailingSpaceElement = _$ssr(_tmpl$17, _v$30, _v$31);
const trailingSpaceComponent = Div({ get children() {
	return [expr, " "];
} });
const trailingSpaceFragment = [expr, " "];
var _v$32 = _$ssrHydrationKey();
const escapeAttribute = _$ssr(_tmpl$18, _v$32);
const escapeCompAttribute = Div({
	normal: "Search…",
	title: "Search&hellip;"
});
var _v$33 = _$ssrHydrationKey(), _v$34 = (_i$) => {
	return _$escape(expr());
};
const lastElementExpression = _$ssrHoles(_tmpl$19, 1, _v$33, _v$34);
var _v$35 = _$ssrHydrationKey();
const nonAsciiText = _$ssr(_tmpl$20, _v$35);
const nonAsciiSpreadTail = _$ssrElement("a", spread, undefined, true, _sk$, " title=\"Next &#8594;\" data-static=\"é\"");
var _v$36 = _$ssrHydrationKey();
const nonAsciiCustomElement = _$ssr(_tmpl$21, _v$36);
const nonAsciiSpreadStyle = _$ssrElement("style", spread, () => {
	return _$ssr(_tmpl$22);
}, true);
var _v$37 = _$ssrHydrationKey();
const nonAsciiScriptture = _$ssr(_tmpl$23, _v$37);
var _v$38 = _$ssrHydrationKey();
const latin1AndC1 = _$ssr(_tmpl$24, _v$38);
const nonAsciiSpreadXmp = _$ssrElement("xmp", spread, () => {
	return _$ssr(_tmpl$25);
}, true);
var _v$39 = _$ssrHydrationKey();
const nonAsciiEscapedScript = _$ssr(_tmpl$26, _v$39);
var _v$40 = _$ssrHydrationKey();
const nonAsciiCdata = _$ssr(_tmpl$27, _v$40);
const nonAsciiSpreadXmpElement = _$ssrElement("xmp", spread, () => {
	return _$ssr(_tmpl$28);
}, true);
const nonAsciiSpreadScriptElement = _$ssrElement("script", spread, () => {
	return _$ssr(_tmpl$28);
}, true);
var _v$41 = _$ssrHydrationKey();
const nonAsciiUnquotedQuote = _$ssr(_tmpl$29, _v$41);
var _v$42 = _$ssrHydrationKey();
const nonAsciiPlaintext = _$ssr(_tmpl$30, _v$42);
