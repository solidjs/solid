import * as babelTypes from "@babel/types";

const t = babelTypes;
import { decode } from "html-entities";
import { ChildProperties, LinkAttributes, VoidElements } from "../../../web/src/constants.js";
import {
  evaluateAndInline,
  getTagName,
  isStatefulDOMProperty,
  registerImportMethod,
  filterChildren,
  checkLength,
  escapeHTML,
  reservedNameSpaces,
  getConfig,
  trimWhitespace,
  isDynamic,
  isComponent,
  convertJSXIdentifier,
  inlineCallExpression,
  canChildSlotAllocateIds,
  isFunctionShapedHole,
  isEventName,
  isImportExpression,
  getStaticExpression
} from "../shared/utils";
import { transformNode, getCreateTemplate } from "../shared/transform";
import { decodedAttrValue } from "../universal/element";
import {
  asciiAttributeMarkup,
  createTemplate,
  rawTextElements,
  linkAttrsKey,
  registerLinkAttrs,
  registerSkip
} from "./template";
import { markPropsLiteral } from "./props";
import type {
  BabelPath,
  JSXNode,
  SSRTransformResult,
  TransformInfo,
  TransformResult
} from "../types";

type JSXAttributePath = BabelPath<babelTypes.JSXAttribute | babelTypes.JSXSpreadAttribute>;
type JSXAttributeOnlyPath = BabelPath<babelTypes.JSXAttribute>;
type JSXChildPath = BabelPath<JSXNode>;
type SSRTransformInfo = TransformInfo & ReturnType<typeof getConfig>;
type SSRSpreadTransformResult = TransformResult & {
  exprs: babelTypes.Expression[];
  template: "";
  declarations: [];
  spreadElement: true;
};

interface HoistOptions {
  group?: boolean;
  post?: boolean;
}

interface GroupRun {
  start: number;
  end: number;
  ids: string[];
}

function appendToTemplate(template: string[], value: string | string[]) {
  let array: string[] | undefined;
  if (Array.isArray(value)) {
    [value, ...array] = value;
  }
  template[template.length - 1] += value;
  if (array && array.length) template.push.apply(template, array);
}

function hoistExpression(
  path: BabelPath,
  results: SSRTransformResult,
  expr: babelTypes.Expression,
  { group, post }: HoistOptions = {}
): babelTypes.Identifier {
  // Each dynamic gets a temp `_v$N` variable that's later assigned + passed
  // to `ssr(_tmpl, _v$N, …)`. The temp-var indirection is a V8 call-site
  // IC stability tactic: when `ssr()` always sees stable `Identifier`
  // references at its argument positions (rather than mixed call
  // expressions / arrow literals / string results inlined directly), the
  // call site stays specialized. Inlining destabilizes the IC and
  // measurably regresses throughput.
  //
  // Evaluation ordering is preserved by JS left-to-right semantics — the
  // temp var exists solely for IC stability.
  const variable = path.scope.generateUidIdentifier("v$");
  post
    ? results.postDeclarations.push(t.variableDeclarator(variable, expr))
    : results.declarations.push(t.variableDeclarator(variable, expr));
  // `group: true` marks the entry eligible for `groupAttributeClosures`.
  // `post` entries live in a separate declaration bucket and never group.
  if (group && !post) {
    if (!results.groupable) results.groupable = new Set();
    results.groupable.add(variable.name);
  }
  return variable;
}

// Coalesce contiguous runs of >=2 groupable templateValues entries into
// `_$ssrGroup(() => [...bodies], N)`, repeated N times in the `ssr(...)`
// arg list. Inserts/children break a run, so child isolation is preserved.
function groupAttributeClosures(path: BabelPath, results: SSRTransformResult): void {
  const groupable = results.groupable;
  if (!groupable || groupable.size < 2) return;
  const tv = results.templateValues as babelTypes.Expression[];

  const runs: GroupRun[] = [];
  let runStart = -1;
  let runIds: string[] = [];
  for (let i = 0; i <= tv.length; i++) {
    const v = i < tv.length ? tv[i] : null;
    if (v && babelTypes.isIdentifier(v) && groupable.has(v.name)) {
      if (runStart === -1) {
        runStart = i;
        runIds = [];
      }
      runIds.push(v.name);
    } else if (runStart !== -1) {
      if (runIds.length >= 2) runs.push({ start: runStart, end: i, ids: runIds });
      runStart = -1;
      runIds = [];
    }
  }
  if (!runs.length) return;

  // Name → declarator index. Consumed slots are nulled in place (kept
  // stable for the whole pass, then filtered at the end).
  const declMap = new Map<string, number>();
  for (let i = 0; i < results.declarations.length; i++) {
    const d = results.declarations[i];
    if (d && babelTypes.isIdentifier(d.id)) declMap.set(d.id.name, i);
  }

  // Reverse so `tv.splice` for earlier runs doesn't shift later indices.
  for (let r = runs.length - 1; r >= 0; r--) {
    const run = runs[r];
    const bodies: babelTypes.Expression[] = [];
    let firstIdx = -1;
    for (let k = 0; k < run.ids.length; k++) {
      const di = declMap.get(run.ids[k])!;
      const init = results.declarations[di]!.init as babelTypes.Expression;
      // Arrow w/ expression body → inline its body. Anything else
      // (bare identifier, `_$escape(/*@static*/ x)`, …) gets dropped in
      // as-is; the runtime's type dispatch handles both fn and value slots.
      bodies.push(
        babelTypes.isArrowFunctionExpression(init) && !babelTypes.isBlockStatement(init.body)
          ? (init.body as babelTypes.Expression)
          : init
      );
      if (k === 0) firstIdx = di;
      else results.declarations[di] = null;
    }

    if (firstIdx < 0) continue;
    const groupId = path.scope.generateUidIdentifier("g$");
    const groupInit = t.callExpression(registerImportMethod(path, "ssrGroup"), [
      t.arrowFunctionExpression([], t.arrayExpression(bodies)),
      t.numericLiteral(bodies.length)
    ]);
    results.declarations[firstIdx] = t.variableDeclarator(groupId, groupInit);

    const replacements: babelTypes.Identifier[] = new Array(run.ids.length);
    for (let k = 0; k < run.ids.length; k++) replacements[k] = t.cloneNode(groupId);
    tv.splice(run.start, run.end - run.start, ...replacements);
  }

  results.declarations = results.declarations.filter(
    (d): d is babelTypes.VariableDeclarator => d !== null
  );
}

const isHelperCall = (node: babelTypes.Node, name: string): node is babelTypes.CallExpression =>
  t.isCallExpression(node) && t.isIdentifier(node.callee, { name: `_$${name}` });

// The value of a `() => value` whose body can move into another function.
function returnThunkValue(node: babelTypes.Node): babelTypes.Expression | undefined {
  if (!t.isArrowFunctionExpression(node) || node.async || node.params.length) return;
  if (!t.isBlockStatement(node.body)) return node.body;
  const { body, directives } = node.body;
  if (body.length !== 1 || directives.length || !t.isReturnStatement(body[0])) return;
  return body[0].argument || undefined;
}

// When the hydration key is the only value evaluated in argument position,
// turns the remaining closures into one `_i$ => _i$ === 0 ? … : …` for `_$ssrHoles`.
// Any other value could run code before the holes, or take a hydration id
// between them, so those templates keep `_$ssr`.
function mergeDeferredHoles(path: BabelPath, results: SSRTransformResult): void {
  const values = results.templateValues as babelTypes.Expression[];
  const count = values.length;
  // One bit per hole after the key.
  if (count < 2 || count > 32 || results.postDeclarations?.length) return;
  if (results.groupedClaim || results.declarations.length !== count) return;
  const inits = new Map<string, babelTypes.Expression>();
  for (const d of results.declarations) {
    if (!d || !t.isIdentifier(d.id) || !d.init) return;
    inits.set(d.id.name, d.init);
  }
  let scopes = 0;
  const bodies: babelTypes.Expression[] = [];
  for (let i = 0; i < count; i++) {
    const value = values[i];
    const init = t.isIdentifier(value) ? inits.get(value.name) : undefined;
    if (!init) return;
    if (i === 0) {
      if (!isHelperCall(init, "ssrHydrationKey")) return;
      continue;
    }
    const scoped = isHelperCall(init, "scope");
    const thunk = scoped ? init.arguments[0] : init;
    const body = thunk && returnThunkValue(thunk);
    if (!body) return;
    if (scoped) scopes |= 1 << (i - 1);
    bodies.push(body);
  }
  if (!scopes) return;
  const index = path.scope.generateUidIdentifier("i$");
  let body = bodies[bodies.length - 1];
  for (let i = bodies.length - 2; i >= 0; i--) {
    body = t.conditionalExpression(
      t.binaryExpression("===", t.cloneNode(index), t.numericLiteral(i)),
      bodies[i],
      body
    );
  }
  const [key, hole] = values as babelTypes.Identifier[];
  results.declarations = [
    t.variableDeclarator(key, inits.get(key.name)),
    t.variableDeclarator(hole, t.arrowFunctionExpression([index], body))
  ];
  results.templateValues = [key, hole];
  results.scopedHoles = scopes;
}

export function transformElement(
  path: BabelPath<babelTypes.JSXElement> & { doNotEscape?: boolean },
  info: TransformInfo = {}
): SSRTransformResult | SSRSpreadTransformResult {
  const tagName = getTagName(path.node);

  path
    .get("openingElement")
    .get("attributes")
    .forEach((attr: JSXAttributePath) => {
      if (t.isJSXAttribute(attr.node)) evaluateAndInline(attr.node.value, attr.get("value"));
    });

  const config = getConfig(path);
  // HTML-namespace `<script>`/`<style>` are raw text. Under `<svg>`/`<math>`
  // they are ordinary elements whose text parses as markup, so it escapes
  // (marked in preprocess).
  if (
    (tagName === "script" || tagName === "style") &&
    !(path.node as { _foreignContent?: boolean })._foreignContent
  )
    path.doNotEscape = true;

  // contains spread attributes
  if (path.node.openingElement.attributes.some(a => t.isJSXSpreadAttribute(a)))
    return createElement(path, { ...info, ...config });

  // Duplicate same-named attributes on the same element resolve to the
  // last value (matching DOM-mode and JSX spread semantics). Strip the
  // earlier occurrences before the rest of the SSR transform runs.
  {
    const seenAttributes: Record<string, JSXAttributePath> = {};
    const duplicates: JSXAttributePath[] = [];
    path
      .get("openingElement")
      .get("attributes")
      .forEach((attr: JSXAttributePath) => {
        if (!t.isJSXAttribute(attr.node)) return;
        const key = t.isJSXNamespacedName(attr.node.name)
          ? `${attr.node.name.namespace.name}:${attr.node.name.name.name}`
          : attr.node.name.name;

        if (key !== "ref" && seenAttributes[key]) {
          duplicates.push(seenAttributes[key]);
        }
        seenAttributes[key] = attr;
      });
    for (const duplicate of duplicates) {
      duplicate.remove();
    }
  }

  // A bound `<select value>` (#3013, #4891): the value is read once, ahead
  // of the children, into `ssrSelect`'s state on a transparent owner; the
  // select writes no value attribute (HTML has none) and each option below
  // asks `ssrOption` whether it is selected. `select` is that state for the
  // options of this template: an identifier, `null` inside a select with no
  // bound value, `undefined` outside any select (the option reads its owner).
  let select = info.select;
  let selectDecl: babelTypes.VariableDeclarator | undefined;
  if (tagName === "select") {
    select = null;
    const attr = path
      .get("openingElement")
      .get("attributes")
      .find(a => t.isJSXAttribute(a.node) && t.isJSXIdentifier(a.node.name, { name: "value" })) as
      | JSXAttributeOnlyPath
      | undefined;
    if (attr) {
      const v = attr.node.value;
      const expr = t.isJSXExpressionContainer(v)
        ? t.isJSXEmptyExpression(v.expression)
          ? undefined
          : (v.expression as babelTypes.Expression)
        : (decodedAttrValue(v) as babelTypes.StringLiteral | null) || t.stringLiteral("");
      attr.remove();
      if (expr) {
        select = path.scope.generateUidIdentifier("s$");
        selectDecl = t.variableDeclarator(
          select,
          t.callExpression(registerImportMethod(path, "ssrSelect"), [expr])
        );
      }
    }
  }

  const voidTag = VoidElements.has(tagName),
    results: SSRTransformResult = {
      template: [`<${tagName}`],
      templateValues: [],
      declarations: [],
      postDeclarations: [],
      exprs: [],
      dynamics: info.parentResults?.dynamics || [],
      tagName,
      wontEscape: (path.node as babelTypes.JSXElement & { wontEscape?: boolean }).wontEscape,
      renderer: "ssr",
      groupId: info.parentResults?.groupId
    };

  if (info.topLevel && config.hydratable) {
    results.template.push("");
    results.templateValues.push(
      hoistExpression(
        path,
        results,
        t.callExpression(registerImportMethod(path, "ssrHydrationKey"), [])
      )
    );
  }
  if (selectDecl) results.declarations.push(selectDecl);
  // Read before the attribute pass, which escapes the value in place.
  const option = tagName === "option" && select !== null ? optionHole(path, select) : undefined;
  transformAttributes(path, results, { ...config, ...info });
  if (option) {
    results.template.push("");
    results.templateValues.push(
      option.dynamic
        ? hoistExpression(path, results, t.arrowFunctionExpression([], option.hole), {
            group: true
          })
        : option.hole
    );
  }
  appendToTemplate(results.template, ">");
  if (!voidTag) {
    transformChildren(path, results, { ...config, ...info, select });
    appendToTemplate(results.template, `</${tagName}>`);
  }
  // Run grouping once at the top-level element so contiguous closures
  // across nested elements can collapse into a single grouped function.
  if (info.topLevel) {
    if (config.hydratable) mergeDeferredHoles(path, results);
    if (results.scopedHoles === undefined) groupAttributeClosures(path, results);
  }
  return results;
}

// Whether a static `value`, a literal string or number, else undefined.
function literalText(node: babelTypes.Node | null | undefined): string | undefined {
  if (t.isJSXExpressionContainer(node)) node = node.expression;
  if (t.isStringLiteral(node) || t.isNumericLiteral(node)) return String(node.value);
  if (t.isTemplateLiteral(node) && !node.expressions.length)
    return node.quasis[0].value.cooked ?? undefined;
  return undefined;
}

// A compiled `<option>`'s select-value hole: `ssrOption(value, select, own)`
// writes ` selected` when the option matches its select's bound value.
// `select` is the same-template select's state; without one the runtime
// reads the option's owner. The value is the `value` attribute, else the
// text content (spec: whitespace collapsed); an option whose text is markup
// has no hole. `own` marks an option carrying `selected` itself, the
// select's default. Static parts make one eager call; a dynamic part makes
// a grouped thunk, evaluated with the option's other attribute holes.
// Returns the call; the caller places it after the attributes.
function optionHole(
  path: BabelPath<babelTypes.JSXElement>,
  select: babelTypes.Identifier | undefined
): { hole: babelTypes.Expression; dynamic: boolean } | undefined {
  let value: babelTypes.Expression | undefined;
  let own: babelTypes.Expression | undefined;
  let dynamic = false;
  let hasValue = false;
  for (const attr of path.node.openingElement.attributes) {
    if (!t.isJSXAttribute(attr) || !t.isJSXIdentifier(attr.name)) continue;
    const name = attr.name.name;
    if (name !== "value" && name !== "selected") continue;
    const v = attr.value;
    if (t.isJSXExpressionContainer(v) && t.isJSXEmptyExpression(v.expression)) continue;
    if (name === "selected") {
      if (!v) own = t.numericLiteral(1);
      else if (t.isJSXExpressionContainer(v) && t.isBooleanLiteral(v.expression))
        own = v.expression.value ? t.numericLiteral(1) : undefined;
      else if (t.isJSXExpressionContainer(v)) {
        own = v.expression as babelTypes.Expression;
        dynamic = true;
      } else own = t.numericLiteral(1);
      continue;
    }
    hasValue = true;
    const text = v ? literalText(v) : "";
    if (text !== undefined) value = t.stringLiteral(text);
    else {
      value = (v as babelTypes.JSXExpressionContainer).expression as babelTypes.Expression;
      dynamic = true;
    }
  }
  if (!hasValue) {
    let text = "";
    const children = path.get("children");
    for (const childPath of children) {
      const child = childPath.node;
      if (t.isJSXText(child)) text += decode((child.extra?.raw as string | undefined) ?? "");
      else if (t.isJSXExpressionContainer(child)) {
        if (t.isJSXEmptyExpression(child.expression)) continue;
        const lit = getStaticExpression(childPath as BabelPath<babelTypes.JSXExpressionContainer>);
        if (lit !== false) text += String(lit);
        else if (children.length === 1) {
          value = child.expression as babelTypes.Expression;
          dynamic = true;
        } else return undefined;
      } else return undefined;
    }
    if (!value) value = t.stringLiteral(text.replace(/[\t\n\f\r ]+/g, " ").replace(/^ | $/g, ""));
  }
  const args: babelTypes.Expression[] = [value!];
  if (select || own) args.push(select ? t.cloneNode(select) : t.identifier("undefined"));
  if (own) args.push(own);
  return {
    hole: t.cloneNode(t.callExpression(registerImportMethod(path, "ssrOption"), args), true),
    dynamic
  };
}

function setAttr(
  tagName: string,
  attribute: BabelPath,
  results: SSRTransformResult,
  name: string,
  value: babelTypes.Expression,
  isDynamic: boolean | undefined,
  isBoolean: boolean
) {
  // strip out namespaces for now, everything at this point is an attribute
  let parts;
  if ((parts = name.split(":")) && parts[1] && reservedNameSpaces.has(parts[0])) {
    name = parts[1];
  }

  let attr: babelTypes.Expression = t.callExpression(
    registerImportMethod(attribute, "ssrAttribute"),
    [t.stringLiteral(name), value]
  );
  if (isDynamic) {
    attr = t.arrowFunctionExpression([], attr);

    const post = isStatefulDOMProperty(tagName, name);

    results.templateValues.push(
      hoistExpression(attribute, results, attr, {
        group: true,
        post
      })
    );
    results.template.push("");
  } else {
    results.templateValues.push(attr);
    results.template.push("");
  }
}

/**
 * How `escapeExpression` treats a string literal it reaches.
 * - `undefined`: the hole itself. The caller escapes a literal when it
 *   inlines it into the template, so it stays as written here.
 * - `"escape"`: a position whose value the runtime writes as is.
 * - `"keep"`: inside a function value in an attribute. `ssrAttribute`
 *   stringifies the function's source, so literals stay as written.
 */
type Literals = "escape" | "keep" | undefined;

function escapeExpression(
  path: BabelPath,
  expression:
    | babelTypes.Expression
    | babelTypes.JSXElement
    | babelTypes.JSXFragment
    | null
    | undefined,
  attr?: boolean,
  literals?: Literals
): babelTypes.Expression | babelTypes.JSXElement | babelTypes.JSXFragment | null | undefined {
  if (!expression) return expression;
  // A literal in a branch is the hole's value, which `ssr` and
  // `ssrAttribute` write as is, so branches escape literals.
  const branch: Literals = literals === "keep" ? "keep" : "escape";
  // A function's returns escape like branches, except for a function value in
  // an attribute: `ssrAttribute` stringifies its source, so its literals stay
  // as written at every depth.
  const returns: Literals = literals === undefined && attr ? "keep" : branch;
  if (
    t.isStringLiteral(expression) ||
    t.isNumericLiteral(expression) ||
    (t.isTemplateLiteral(expression) && expression.expressions.length === 0)
  ) {
    if (literals === "escape") {
      if (t.isStringLiteral(expression))
        return t.stringLiteral(escapeHTML(expression.value, attr) as string);
      else if (t.isTemplateLiteral(expression))
        return t.stringLiteral(
          escapeHTML(
            expression.quasis[0].value.cooked ?? expression.quasis[0].value.raw,
            attr
          ) as string
        );
    }
    return expression;
  } else if (t.isFunction(expression)) {
    escapeFunctionResult(path, expression, attr, returns);
    return expression;
  } else if (t.isTemplateLiteral(expression)) {
    // Interpolations are escaped recursively. The static quasis are not —
    // `url("${x}")` would otherwise leave a raw `"` inside style="..." /
    // attr="...". Escape those parts at compile time when this expression
    // is landing in an attribute.
    if (attr) escapeTemplateQuasis(expression, true);
    expression.expressions = expression.expressions.map(
      e =>
        escapeExpression(path, e as babelTypes.Expression, attr, literals) as babelTypes.Expression
    );
    return expression;
  } else if (t.isUnaryExpression(expression)) {
    return expression;
  } else if (t.isBinaryExpression(expression) && expression.operator !== "|>") {
    // Only `+` writes its operands. No other operator here gives a string; a
    // `|>` can, so it escapes as a whole below.
    if (expression.operator !== "+") return expression;
    expression.left = escapeExpression(
      path,
      expression.left as babelTypes.Expression,
      attr,
      literals
    ) as babelTypes.Expression | babelTypes.PrivateName;
    expression.right = escapeExpression(
      path,
      expression.right,
      attr,
      literals
    ) as babelTypes.Expression;
    return expression;
  } else if (t.isConditionalExpression(expression)) {
    expression.consequent = escapeExpression(
      path,
      expression.consequent,
      attr,
      branch
    ) as babelTypes.Expression;
    expression.alternate = escapeExpression(
      path,
      expression.alternate,
      attr,
      branch
    ) as babelTypes.Expression;
    return expression;
  } else if (t.isLogicalExpression(expression)) {
    // Preserve the cheaper short-circuit path for && while escaping the
    // selected result of || and ?? as a whole.
    if (expression.operator === "&&") {
      expression.right = escapeExpression(
        path,
        expression.right,
        attr,
        branch
      ) as babelTypes.Expression;
      return expression;
    }
  } else if (t.isCallExpression(expression) && t.isFunction(expression.callee)) {
    // The call's result is the hole's value, so its returns escape like
    // branches.
    escapeFunctionResult(path, expression.callee, attr, branch);
    return expression;
  } else if (t.isJSXElement(expression) && !isComponent(getTagName(expression))) {
    (expression as babelTypes.JSXElement & { wontEscape?: boolean }).wontEscape = true;
    return expression;
  } else if (t.isJSXFragment(expression) && fragmentWillSelfEscape(expression)) {
    // The fragment will later be transformed into an `_$ssr(...)` SSRNode
    // object the `escape` helper passes through unchanged (see
    // `fragmentWillSelfEscape`). Wrapping it in another `_$escape(...)`
    // here would be a guaranteed no-op, so leave the fragment in place
    // and let the later traversal emit the inner form directly.
    return expression;
  }

  return t.callExpression(
    registerImportMethod(path, "escape"),
    [expression as babelTypes.Expression].concat(attr ? [t.booleanLiteral(true)] : [])
  );
}

/** Escapes a function's expression body or its `return` arguments. */
function escapeFunctionResult(
  path: BabelPath,
  fn: babelTypes.Function,
  attr: boolean | undefined,
  literals: Literals
) {
  if (t.isBlockStatement(fn.body)) escapeReturns(path, fn.body, attr, literals);
  else
    fn.body = escapeExpression(path, fn.body, attr, literals) as
      | babelTypes.Expression
      | babelTypes.BlockStatement;
}

/**
 * Escapes the `return` arguments in a statement at any depth, without
 * entering nested functions or classes.
 */
function escapeReturns(
  path: BabelPath,
  statement: babelTypes.Statement | null | undefined,
  attr: boolean | undefined,
  literals: Literals
) {
  if (!statement) return;
  if (t.isReturnStatement(statement)) {
    statement.argument = escapeExpression(
      path,
      statement.argument,
      attr,
      literals
    ) as babelTypes.Expression | null;
  } else if (t.isBlockStatement(statement)) {
    for (const child of statement.body) escapeReturns(path, child, attr, literals);
  } else if (t.isIfStatement(statement)) {
    escapeReturns(path, statement.consequent, attr, literals);
    escapeReturns(path, statement.alternate, attr, literals);
  } else if (t.isSwitchStatement(statement)) {
    for (const switchCase of statement.cases)
      for (const child of switchCase.consequent) escapeReturns(path, child, attr, literals);
  } else if (t.isTryStatement(statement)) {
    escapeReturns(path, statement.block, attr, literals);
    escapeReturns(path, statement.handler?.body, attr, literals);
    escapeReturns(path, statement.finalizer, attr, literals);
  } else if (
    t.isLoop(statement) ||
    t.isLabeledStatement(statement) ||
    t.isWithStatement(statement)
  ) {
    escapeReturns(path, statement.body as babelTypes.Statement, attr, literals);
  }
}

function escapeTemplateQuasis(expression: babelTypes.TemplateLiteral, attr: boolean) {
  for (const quasi of expression.quasis) {
    const src = quasi.value.cooked != null ? quasi.value.cooked : quasi.value.raw;
    const escaped = escapeHTML(src, attr);
    if (typeof escaped !== "string" || escaped === src) continue;
    quasi.value.cooked = escaped;
    // Codegen prints `raw`. Re-escape template delimiters so `&quot;` etc.
    // stay literal text.
    quasi.value.raw = escaped.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
  }
}

// Predicts whether a JSXFragment AST will compile to a single runtime
// value for which the outer `_$escape(...)` wrap is a no-op. Must stay
// conservative: any shape this returns `true` for must, when later
// transformed, produce an escape-immune runtime value. When in doubt,
// return false so the outer `_$escape` wrap is kept.
//
// The one recognized shape is `<><native /></>` — a single native
// (non-component) JSXElement, whose `createTemplate` output is
// `_$ssr(_tmpl$N, …)`: an SSRNode object `escape` passes through.
//
// A single expression child (`<>{x()}</>`) is NOT immune: it compiles to a
// memo the runtime's `escape` defers into (a function's yield is content
// like any other), so the hole must keep its wrap.
function fragmentWillSelfEscape(fragment: babelTypes.JSXFragment): boolean {
  let only: babelTypes.JSXElement | null = null;
  for (const c of fragment.children) {
    if (t.isJSXText(c)) {
      if (trimWhitespace((c.extra?.raw as string | undefined) ?? "").length === 0) continue;
      return false;
    }
    if (babelTypes.isJSXExpressionContainer(c) && babelTypes.isJSXEmptyExpression(c.expression))
      continue;
    if (only !== null || !babelTypes.isJSXElement(c)) return false;
    only = c;
  }
  return only !== null && !isComponent(getTagName(only));
}

function normalizeAttributes(path: BabelPath<babelTypes.JSXElement>): JSXAttributePath[] {
  const attributes = path.get("openingElement").get("attributes");
  const classAttributes = attributes.filter(
    (a): a is JSXAttributeOnlyPath =>
      t.isJSXAttribute(a.node) && t.isJSXIdentifier(a.node.name, { name: "class" })
  );
  // combine class propertoes
  if (classAttributes.length > 1) {
    const first = classAttributes[0].node,
      values: babelTypes.Expression[] = [],
      quasis = [t.templateElement({ raw: "" })];
    for (let i = 0; i < classAttributes.length; i++) {
      const attr = classAttributes[i].node,
        isLast = i === classAttributes.length - 1;
      if (!t.isJSXExpressionContainer(attr.value)) {
        const prev = quasis.pop();
        quasis.push(
          t.templateElement({
            raw:
              (prev ? prev.value.raw : "") +
              `${(attr.value as babelTypes.StringLiteral).value}` +
              (isLast ? "" : " ")
          })
        );
      } else {
        let expr = attr.value.expression;
        if (t.isJSXEmptyExpression(expr)) continue;
        if (attr.name.name === "class") {
          if (t.isObjectExpression(expr) && !expr.properties.some(p => t.isSpreadElement(p))) {
            transformClasslistObject(path, expr, values, quasis);
            if (!isLast) quasis[quasis.length - 1].value.raw += " ";
            i && attributes.splice(attributes.indexOf(classAttributes[i]), 1);
            continue;
          }
          expr = t.callExpression(registerImportMethod(path, "ssrClassName"), [expr]);
        }
        values.push(t.logicalExpression("||", expr, t.stringLiteral("")));
        quasis.push(t.templateElement({ raw: isLast ? "" : " " }));
      }
      i && attributes.splice(attributes.indexOf(classAttributes[i]), 1);
    }
    first.name = t.jsxIdentifier("class");
    first.value = t.jsxExpressionContainer(t.templateLiteral(quasis, values));
  }
  return attributes;
}

/**
 * The compile-time value of a JSX attribute, as the SSR static branch sees
 * it: `null` for a bare attribute (`<a link>`), the literal for a string /
 * number / boolean (quoted or in a container), `undefined` when the value is
 * an expression the compiler cannot see through (dynamic, or an empty
 * container the attribute drops out for).
 */
function staticAttributeValue(
  value: babelTypes.JSXAttribute["value"]
): string | number | boolean | null | undefined {
  if (value == null) return null;
  if (t.isStringLiteral(value)) return value.value;
  if (!t.isJSXExpressionContainer(value)) return undefined;
  const expression = value.expression;
  if (t.isStringLiteral(expression) || t.isNumericLiteral(expression)) return expression.value;
  if (t.isBooleanLiteral(expression)) return expression.value;
  return undefined;
}

// A URL scheme at the start of an href. `http:`/`https:` (and a
// protocol-relative `//host`) may still be this origin — only the handler,
// which knows the request, can say — so only another scheme rules an
// anchor out at compile time.
const HREF_SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/**
 * Whether an anchor (the template path's, no spread) gets the `ssrLinkClaim`
 * hole (solidjs/solid#3878): it has an `href`, and nothing the compiler can
 * see rules it out as the current page — the anchors a link handler would
 * answer `""` for however the request looks. A static non-empty `target`,
 * a `download`, a `rel` naming `external`, an author-written `aria-current`
 * (hers to keep), an empty href or one with a non-HTTP scheme (`mailto:`,
 * `tel:`, `javascript:` …) get no hole and no per-render call; a dynamic
 * value in any of these positions is the handler's to judge at runtime.
 * Mirrors the DOM transform's `isClaimTarget` (`a[href]`), narrowed.
 */
function isLinkClaimCandidate(attributes: JSXAttributePath[]): boolean {
  let href = false;
  for (const attribute of attributes) {
    const node = attribute.node;
    if (!t.isJSXAttribute(node) || !t.isJSXIdentifier(node.name)) continue;
    const key = node.name.name;
    if (!LinkAttributes.has(key)) continue;
    if (t.isJSXExpressionContainer(node.value) && t.isJSXEmptyExpression(node.value.expression))
      continue;
    const value = staticAttributeValue(node.value);
    if (key === "href") {
      if (value === false) continue;
      href = true;
      if (value === undefined) continue;
      // bare `href`, `href=""`, `href={true}`: an empty href is no link
      if (value === null || value === true || value === "") return false;
      const scheme = typeof value === "string" ? HREF_SCHEME.exec(value) : null;
      if (scheme && scheme[1].toLowerCase() !== "http" && scheme[1].toLowerCase() !== "https")
        return false;
      continue;
    }
    // A dynamic value is the handler's to judge; `={false}` omits the attribute.
    if (value === undefined || value === false) continue;
    switch (key) {
      case "target":
        // A bare `target`, `target=""` or `target={true}` is the empty
        // target — still a link.
        if (value !== null && value !== true && value !== "") return false;
        break;
      case "rel":
        if (typeof value === "string" && value.split(/\s+/).includes("external")) return false;
        break;
      case "download":
      case "aria-current":
        // Present in any form: a download, or the author's own current marker.
        return false;
      // `link`: the explicit-links opt-in marker — the handler reads it.
    }
  }
  return href;
}

/**
 * The attribute entries of a candidate anchor's `ssrLinkClaim` hole,
 * collected by `transformAttributes` as it writes each attribute: a static
 * value as the string it serializes to, a dynamic value as the function-local
 * temp its attribute hole assigns (`_lv$N`), flagged when that hole is a
 * thunk (`isDynamic`) so the link hole is one too and reads the temp after it.
 */
type LinkClaimEntry = [key: string, value: string | babelTypes.Identifier, dynamic: boolean];

function transformAttributes(
  path: BabelPath<babelTypes.JSXElement> & { doNotEscape?: boolean },
  results: SSRTransformResult,
  info: SSRTransformInfo
): void {
  const tagName = getTagName(path.node);

  const hasChildren = path.node.children.length > 0,
    attributes = normalizeAttributes(path);
  let children: babelTypes.JSXExpressionContainer | undefined;
  // Link claims (solidjs/solid#3878): a candidate anchor gets one hole after
  // its attributes — `ssrLinkClaim(attrs)` — where a render's link handler
  // writes the anchor's link state (`aria-current="page"`, `data-active`)
  // into the server HTML, and `""` otherwise. `attrs` is the anchor's
  // link-relevant attributes: a static anchor's are a hoisted object, so the
  // hole is one eager call with no allocation per render; a dynamic one's
  // join the element's attribute group and reuse the values its attribute
  // holes evaluated. The hole never takes a hydration id.
  const linkEntries: LinkClaimEntry[] | null =
    tagName === "a" && isLinkClaimCandidate(attributes) ? [] : null;

  attributes.forEach(attribute => {
    if (!t.isJSXAttribute(attribute.node)) return;
    const node = attribute.node;

    let value = node.value,
      key = t.isJSXNamespacedName(node.name)
        ? `${node.name.namespace.name}:${node.name.name.name}`
        : node.name.name,
      reservedNameSpace =
        t.isJSXNamespacedName(node.name) && reservedNameSpaces.has(node.name.namespace.name);
    if (
      ((t.isJSXNamespacedName(node.name) && reservedNameSpace) || ChildProperties.has(key)) &&
      !t.isJSXExpressionContainer(value)
    ) {
      node.value = value = t.jsxExpressionContainer(value || t.jsxEmptyExpression());
    }

    if (
      t.isJSXExpressionContainer(value) &&
      (reservedNameSpace ||
        ChildProperties.has(key) ||
        !(
          t.isStringLiteral(value.expression) ||
          t.isNumericLiteral(value.expression) ||
          t.isBooleanLiteral(value.expression)
        ))
    ) {
      if (t.isJSXEmptyExpression(value.expression)) return;
      if (key === "ref") {
        results.declarations.push(
          t.variableDeclarator(path.scope.generateUidIdentifier("_ref$"), value.expression)
        );
        return;
      }
      if (key.startsWith("prop:")) return;
      if (isEventName(key)) return;
      if (ChildProperties.has(key)) {
        if (key === "children" && VoidElements.has(tagName)) return;
        if (info.hydratable && key === "textContent" && value && value.expression) {
          const comments = value.expression.leadingComments;
          const text = t.templateLiteral(
            [t.templateElement({ raw: "" }), t.templateElement({ raw: "" }, true)],
            [t.logicalExpression("??", value.expression, t.stringLiteral(""))]
          );
          value.expression = t.logicalExpression("||", text, t.stringLiteral(" "));
          comments && (value.expression.leadingComments = comments);
        }
        if (key === "innerHTML") path.doNotEscape = true;
        // textContent groups with attributes; innerHTML stays opaque.
        if (key === "textContent")
          (
            value as babelTypes.JSXExpressionContainer & { _groupableTextContent?: boolean }
          )._groupableTextContent = true;
        // innerHTML/textContent/innerText redirects travel the child pipeline,
        // but their values are opaque content (an HTML/text string), never
        // id-allocating JSX — and the client applies them as plain prop
        // effects with no owner. Flag them so transformChildren skips the
        // _$scope wrap a call-shaped value would otherwise get: the scope
        // reserves a hydration child id the client never allocates, shifting
        // every keyed sibling after it (#3015). The `children` attribute stays
        // eligible — it is a real insert on the client and scopes there too.
        if (key !== "children")
          (
            value as babelTypes.JSXExpressionContainer & { _childProperty?: boolean }
          )._childProperty = true;
        children = value;
      } else {
        const isDynamicValue = isDynamic(attribute.get("value").get("expression"), {
          checkMember: true,
          checkTags: true
        });
        // A candidate anchor's dynamic link attribute: the hole evaluates the
        // raw value ONCE into a function-local temp (`_$escape(_lv$ = expr,
        // true)`) that the link hole reads after it — the handler sees the
        // value as written, not attribute-escaped. A template literal keeps
        // its inline-quoted slot: the whole value is escaped at runtime
        // instead of its parts, the same bytes (escaping is per character),
        // and a template literal is never nullish.
        let linkTemplate = false;
        if (linkEntries !== null && LinkAttributes.has(key)) {
          const expression = value.expression as babelTypes.Expression;
          linkTemplate = t.isTemplateLiteral(expression);
          const temp = path.scope.generateUidIdentifier("lv$");
          path.scope.push({ id: temp, kind: "var" });
          value.expression = t.assignmentExpression("=", temp, expression);
          linkEntries.push([key, t.cloneNode(temp), !!isDynamicValue]);
        }
        if ((key === "class" || key === "style") && !t.isObjectExpression(value.expression)) {
          // The whole attribute must be absent for nullish values. Capture the
          // value once before testing it.
          const id = path.scope.generateUidIdentifier("v$");
          const attr = t.callExpression(
            t.arrowFunctionExpression(
              [id],
              t.conditionalExpression(
                t.binaryExpression("==", t.cloneNode(id), t.nullLiteral()),
                t.stringLiteral(""),
                t.callExpression(registerImportMethod(path, "ssrAttribute"), [
                  t.stringLiteral(key),
                  t.callExpression(
                    registerImportMethod(path, key === "class" ? "ssrClassName" : "ssrStyle"),
                    [t.cloneNode(id)]
                  )
                ])
              )
            ),
            [value.expression as babelTypes.Expression]
          );
          results.template.push("");
          results.templateValues.push(
            isDynamicValue
              ? hoistExpression(path, results, t.arrowFunctionExpression([], attr), { group: true })
              : attr
          );
          return;
        }
        let doEscape = true;
        let isBoolean =
          t.isBooleanLiteral(value) ||
          (t.isJSXExpressionContainer(value) && t.isBooleanLiteral(value.expression));
        if (isBoolean) doEscape = false;
        if (key === "style") {
          if (
            t.isJSXExpressionContainer(value) &&
            t.isObjectExpression(value.expression) &&
            !value.expression.properties.some(p => t.isSpreadElement(p))
          ) {
            if (value.expression.properties.length === 0) {
              return;
            }
            const entries = value.expression.properties.filter(
              (p): p is babelTypes.ObjectProperty => t.isObjectProperty(p)
            );
            // One entry is `ssrStyleProperty(name, value)`; several go to
            // `ssrStyleProperties`, which writes the `;` only between the
            // entries it writes, so a nullish one leaves no separator behind.
            const helper = registerImportMethod(
              path,
              entries.length === 1 ? "ssrStyleProperty" : "ssrStyleProperties"
            );
            const args = entries.flatMap(p => {
              let name: babelTypes.Expression;
              if (p.computed) {
                // Computed keys are user-controlled at runtime; wrap with
                // `_$escape(..., true)` so the style helpers can stay pure
                // string concat (the literal-key path is already safe).
                name = t.binaryExpression(
                  "+",
                  t.callExpression(registerImportMethod(path, "escape"), [
                    p.key as babelTypes.Expression,
                    t.booleanLiteral(true)
                  ]),
                  t.stringLiteral(":")
                );
              } else {
                name = t.stringLiteral(
                  (escapeHTML(
                    String(
                      t.isIdentifier(p.key)
                        ? p.key.name
                        : (p.key as babelTypes.StringLiteral | babelTypes.NumericLiteral).value
                    ),
                    true
                  ) as string) + ":"
                );
              }
              return [
                name,
                escapeExpression(
                  path,
                  p.value as babelTypes.Expression,
                  true,
                  "escape"
                ) as babelTypes.Expression
              ];
            });
            value.expression = t.callExpression(helper, args);
          } else {
            value.expression = t.callExpression(registerImportMethod(path, "ssrStyle"), [
              value.expression
            ]);
          }
          doEscape = false;
        }
        if (key === "class") {
          if (
            t.isObjectExpression(value.expression) &&
            !value.expression.properties.some(p => t.isSpreadElement(p))
          ) {
            const values: babelTypes.Expression[] = [],
              quasis = [t.templateElement({ raw: "" })];
            transformClasslistObject(path, value.expression, values, quasis, true);
            if (!values.length)
              value.expression = t.stringLiteral(quasis[0].value.cooked ?? quasis[0].value.raw);
            else if (values.length === 1 && !quasis[0].value.raw && !quasis[1].value.raw) {
              value.expression = values[0];
            } else value.expression = t.templateLiteral(quasis, values);
          } else {
            value.expression = t.callExpression(registerImportMethod(path, "ssrClassName"), [
              value.expression
            ]);
          }
          key = "class";
          doEscape = false;
        }
        if (doEscape)
          value.expression = escapeExpression(
            path,
            value.expression as babelTypes.Expression,
            true
          ) as babelTypes.Expression;
        const expression = value.expression as babelTypes.Expression;

        if (!(doEscape || isBoolean) || t.isLiteral(expression) || linkTemplate) {
          if (isBoolean) {
            t.isBooleanLiteral(expression) &&
              expression.value === true &&
              appendToTemplate(results.template, ` ${key}`);
            return;
          }
          appendToTemplate(results.template, ` ${key}="`);
          results.template.push(`"`);
          if (isDynamicValue) {
            results.templateValues.push(
              hoistExpression(path, results, inlineCallExpression(expression), {
                group: true
              })
            );
          } else results.templateValues.push(expression);
        } else setAttr(tagName, attribute, results, key, expression, isDynamicValue, isBoolean);
      }
    } else {
      if (key === "$ServerOnly") return;
      let staticValue: babelTypes.Expression | babelTypes.JSXAttribute["value"] = value;
      if (t.isJSXExpressionContainer(value)) {
        if (t.isJSXEmptyExpression(value.expression)) return;
        staticValue = value.expression as babelTypes.Expression;
      }
      const booleanLiteral = t.isBooleanLiteral(staticValue) ? staticValue : undefined;
      const isBoolean = !!booleanLiteral;
      if (booleanLiteral && !booleanLiteral.value) return;
      appendToTemplate(results.template, ` ${key}`);
      // A candidate anchor's static link attribute travels as the string the
      // attribute carries: a bare attribute's is `""`.
      if (linkEntries !== null && LinkAttributes.has(key))
        linkEntries.push([
          key,
          !staticValue || isBoolean
            ? ""
            : String((staticValue as babelTypes.StringLiteral | babelTypes.NumericLiteral).value),
          false
        ]);
      if (!staticValue) return;
      let text = isBoolean
        ? ""
        : (staticValue as babelTypes.StringLiteral | babelTypes.NumericLiteral).value;
      if (key === "style" || key === "class") {
        text = trimWhitespace(String(text));
        if (key === "style") {
          text = text.replace(/; /g, ";").replace(/: /g, ":");
        }
      }

      appendToTemplate(
        results.template,
        // `String(text)` is needed, as text.length will mess up `attr=10>` becomes `attr>` without it
        String(text) === "" ? `` : `="${escapeHTML(text, true)}"`
      );
    }
  });
  if (linkEntries !== null) {
    const ssrLinkClaim = registerImportMethod(path, "ssrLinkClaim");
    let hole: babelTypes.Expression;
    if (linkEntries.every(([, value]) => typeof value === "string")) {
      // Every link attribute static: `_$ssrLinkClaim(_lk$N)` over the hoisted
      // object, evaluated in argument position like a hydration key.
      hole = t.callExpression(ssrLinkClaim, [
        registerLinkAttrs(
          path,
          linkEntries.map(([key, value]) => [key, value as string])
        )
      ]);
    } else {
      // `_$ssrLinkClaim({ href: _lv$, rel: "noopener" })`, built per render.
      // A thunk when any captured attribute hole is one — it must run after
      // them — and groupable, so it joins the element's attribute group.
      hole = t.callExpression(ssrLinkClaim, [
        t.objectExpression(
          linkEntries.map(([key, value]) =>
            t.objectProperty(
              linkAttrsKey(key),
              typeof value === "string" ? t.stringLiteral(value) : value
            )
          )
        )
      ]);
      if (linkEntries.some(([, , dynamic]) => dynamic)) {
        results.groupedClaim = true;
        hole = hoistExpression(path, results, t.arrowFunctionExpression([], hole), {
          group: true
        });
      }
    }
    results.template.push("");
    results.templateValues.push(hole);
  }
  if (!hasChildren && children) {
    path.node.children.push(children);
  }
}

function transformClasslistObject(
  path: BabelPath,
  expr: babelTypes.ObjectExpression,
  values: babelTypes.Expression[],
  quasis: babelTypes.TemplateElement[],
  attr = false
) {
  expr.properties.forEach((prop, i) => {
    if (t.isSpreadElement(prop) || t.isObjectMethod(prop)) return;
    const isLast = expr.properties.length - 1 === i;
    let key: babelTypes.Expression;
    if (t.isIdentifier(prop.key) && !prop.computed) key = t.stringLiteral(prop.key.name);
    else if (prop.computed) {
      key = t.callExpression(registerImportMethod(path, "escape"), [
        prop.key as babelTypes.Expression,
        t.booleanLiteral(true)
      ]);
    } else
      key = t.stringLiteral(
        escapeHTML((prop.key as babelTypes.StringLiteral).value, attr) as string
      );
    if (t.isBooleanLiteral(prop.value)) {
      if (prop.value.value === true) {
        if (!prop.computed) {
          const prev = quasis.pop();
          const text =
            (i ? " " : "") + (key as babelTypes.StringLiteral).value + (isLast ? "" : " ");
          quasis.push(
            t.templateElement({
              raw:
                (prev ? prev.value.raw : "") +
                text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${"),
              cooked: (prev ? (prev.value.cooked ?? prev.value.raw) : "") + text
            })
          );
        } else {
          values.push(key as babelTypes.Expression);
          quasis.push(t.templateElement({ raw: isLast ? "" : " " }));
        }
      }
    } else {
      values.push(
        t.conditionalExpression(
          prop.value as babelTypes.Expression,
          key as babelTypes.Expression,
          t.stringLiteral("")
        )
      );
      quasis.push(t.templateElement({ raw: isLast ? "" : " " }));
    }
  });
}

function transformChildren(
  path: BabelPath<babelTypes.JSXElement> & { doNotEscape?: boolean },
  results: SSRTransformResult,
  { hydratable, select }: SSRTransformInfo
): void {
  const doNotEscape = path.doNotEscape;
  const tagName = getTagName(path.node);
  const filteredChildren = filterChildren(path.get("children"));
  const multi = checkLength(filteredChildren),
    markers = hydratable && multi;
  filteredChildren.forEach((node: JSXChildPath) => {
    if (node.isJSXFragment()) {
      throw new Error(
        `Fragments can only be used top level in JSX. Not used under a <${tagName}>.`
      );
    }
    const allocatesIds =
      hydratable &&
      !(node.node as babelTypes.Node & { _childProperty?: boolean })._childProperty &&
      canChildSlotAllocateIds(node);
    const child = transformNode(node, { doNotEscape, parentResults: results, select });
    if (!child) return;
    appendToTemplate(results.template, child.template as string | string[]);
    results.templateValues.push.apply(results.templateValues, child.templateValues || []);
    child.declarations &&
      results.declarations.push(
        ...(child.declarations as Array<babelTypes.VariableDeclarator | null>)
      );
    child.postDeclarations && results.postDeclarations.push(...child.postDeclarations);
    if (child.groupable) {
      if (!results.groupable) results.groupable = new Set();
      for (const name of child.groupable) results.groupable.add(name);
    }
    results.groupId ||= child.groupId;
    results.groupedClaim ||= child.groupedClaim;
    if (child.exprs.length) {
      if (!doNotEscape && !child.spreadElement)
        child.exprs[0] = escapeExpression(path, child.exprs[0] as babelTypes.Expression)!;

      // textContent flows through here as a synthesized child; flag it
      // for grouping (see `transformAttributes`).
      const hoistOpts = (node.node as babelTypes.Node & { _groupableTextContent?: boolean })
        ._groupableTextContent
        ? { group: true }
        : undefined;
      // Deferred holes that can allocate hydration ids evaluate under their
      // own owner scope so retry timing can't skew sibling ids (mirrors the
      // dom generate's `scope()` wrap around the matching insert accessor).
      // Keyed off `dynamic` so both generates decide identically. Function
      // children never classify as dynamic but are deferred holes all the
      // same, so they take the scope too.
      let expr = child.exprs[0] as babelTypes.Expression;
      // A bound select's holes render under its owner, so an option a
      // component or a later async pass produces finds the select's state.
      if (select) expr = selectScoped(path, select, expr);
      if (allocatesIds && (child.dynamic || isFunctionShapedHole(node))) {
        expr = t.callExpression(registerImportMethod(path, "scope"), [expr]);
      }

      // boxed by textNodes
      if (markers && !child.spreadElement) {
        appendToTemplate(results.template, `<!--$-->`);
        results.template.push("");
        results.templateValues.push(hoistExpression(path, results, expr, hoistOpts));
        appendToTemplate(results.template, `<!--/-->`);
      } else {
        results.template.push("");
        results.templateValues.push(hoistExpression(path, results, expr, hoistOpts));
      }
    }
  });
}

// `ssrIn(select, () => E)`, or for a thunk hole `() => ssrIn(select, () => B)`:
// a thunk runs later, inside `ssr()`, so its body takes the owner.
function selectScoped(
  path: BabelPath,
  select: babelTypes.Identifier,
  expr: babelTypes.Expression
): babelTypes.Expression {
  const ssrIn = (body: babelTypes.Expression) =>
    t.callExpression(registerImportMethod(path, "ssrIn"), [
      t.cloneNode(select),
      t.arrowFunctionExpression([], body)
    ]);
  return t.isArrowFunctionExpression(expr) && !expr.params.length && !t.isBlockStatement(expr.body)
    ? t.arrowFunctionExpression([], ssrIn(expr.body as babelTypes.Expression))
    : ssrIn(expr);
}

function createElement(
  path: BabelPath<babelTypes.JSXElement> & { doNotEscape?: boolean },
  { topLevel, hydratable }: SSRTransformInfo
): SSRSpreadTransformResult {
  const tagName = getTagName(path.node),
    config = getConfig(path),
    attributes = normalizeAttributes(path),
    doNotEscape = path.doNotEscape;

  const filteredChildren = filterChildren(path.get("children")),
    multi = checkLength(filteredChildren),
    markers = hydratable && multi,
    childNodes = filteredChildren.reduce((memo: babelTypes.Expression[], path: JSXChildPath) => {
      if (t.isJSXText(path.node)) {
        const v = decode(trimWhitespace((path.node.extra?.raw as string | undefined) ?? ""));
        if (v.length) memo.push(t.stringLiteral(doNotEscape ? v : (escapeHTML(v) as string)));
      } else {
        if (path.isJSXFragment()) {
          throw new Error(
            `Fragments can only be used top level in JSX. Not used under a <${tagName}>.`
          );
        }
        const allocatesIds = hydratable && canChildSlotAllocateIds(path);
        const child = transformNode(path, { doNotEscape });
        if (!child) return memo;
        if (rawTextElements.has(tagName)) child.rawText = true;
        if (markers && child.exprs.length && !child.spreadElement)
          memo.push(t.stringLiteral("<!--$-->"));
        if (child.exprs.length && !doNotEscape && !child.spreadElement)
          child.exprs[0] = escapeExpression(path, child.exprs[0] as babelTypes.Expression)!;
        // Deferred holes that can allocate hydration ids evaluate under their
        // own owner scope, exactly like `transformChildren` does for the
        // template path. Spread elements render through `ssrElement` instead
        // of a template, but their children holes still need the wrap — the
        // dom generate scope()s the matching insert accessor regardless of
        // spread, so skipping it here desyncs every hydration id that follows
        // the hole.
        if (child.exprs.length && allocatesIds && (child.dynamic || isFunctionShapedHole(path))) {
          child.exprs[0] = t.callExpression(registerImportMethod(path, "scope"), [
            child.exprs[0] as babelTypes.Expression
          ]);
        }
        memo.push(
          getCreateTemplate(config, path, child)(path, child, false) as babelTypes.Expression
        );
        if (markers && child.exprs.length && !child.spreadElement)
          memo.push(t.stringLiteral("<!--/-->"));
      }
      return memo;
    }, []);

  // The DOM transform handles `ref` outside its spread prop sources.
  const propAttributes = attributes.filter(attribute => {
    const node = attribute.node;
    return !(t.isJSXAttribute(node) && t.isJSXIdentifier(node.name) && node.name.name === "ref");
  });
  let props: babelTypes.Expression[];
  // Attributes written AFTER the last spread are markup, not a source: no
  // later source can override them, so they go to `ssrElement` as its
  // attribute string and their keys are skipped on every source — the
  // spread's own copy of `class` is never read or emitted, exactly as if they
  // were the winning last source. A static is written as the template path
  // writes it; a dynamic one is `ssrElementAttribute(key, expr)`, the spread
  // walk's own rules for one key, and makes the string a thunk that
  // `ssrElement` calls after the walk — the point where the trailing source's
  // getters were read, so the expressions keep their place in the
  // hydration-id sequence. What goes away per element is the trailing object
  // literal (with getters, a dictionary-mode object and a closure per
  // getter), its key list, and the "does a later source own this key" check
  // on every key of the spread; an element whose only other source is the
  // spread serializes from ONE plain object. Attributes before a spread stay
  // a source: the spread may override them, and only the runtime knows its
  // keys.
  const tail: Array<string | babelTypes.Expression> = [];
  const skipKeys: string[] = [];
  // Plain SSR evaluates a named `ref` expression without calling the ref, as
  // the template path does (`_ref$ = expr`), so a ref factory's owned setup
  // (`ref={tooltip()}`) runs on both sides and the hydration ids after it
  // line up (#4081). The client evaluates it after applying the spread and
  // before the children; `ssrElement` calls the `attrs` thunk at that point.
  // Only an expression that calls something can run setup: `ref={el}` and
  // `ref={props.ref}` stay out of the thunk.
  const refs: babelTypes.Expression[] = [];
  for (const attribute of attributes) {
    const node = attribute.node;
    if (
      t.isJSXAttribute(node) &&
      t.isJSXIdentifier(node.name, { name: "ref" }) &&
      t.isJSXExpressionContainer(node.value) &&
      !t.isJSXEmptyExpression(node.value.expression) &&
      callsOutsideFunctions(node.value.expression)
    )
      refs.push(node.value.expression);
  }
  if (propAttributes.length === 1 && t.isJSXSpreadAttribute(propAttributes[0].node)) {
    // A lone dynamic spread defers behind a thunk too (#4240): see the
    // source loop below. `ssrElement` calls a function props argument after
    // allocating the key.
    const argument = propAttributes[0].node.argument;
    props = [
      isDynamic(propAttributes[0].get("argument"), { checkMember: true })
        ? inlineCallExpression(argument)
        : argument
    ];
  } else {
    props = [];
    let runningObject: Array<babelTypes.ObjectProperty | babelTypes.ObjectMethod> = [],
      hasChildren = path.node.children.length > 0;
    // A source object with getters is the same shape as a component's props
    // literal, and a candidate for the same hoisted constructor (ssr/props.ts).
    const sourceLiteral = (properties: typeof runningObject) => {
      const literal = t.objectExpression(properties);
      markPropsLiteral(literal, path, config);
      return literal;
    };
    let lastSpread = -1;
    attributes.forEach((attribute, i) => {
      if (t.isJSXSpreadAttribute(attribute.node)) lastSpread = i;
    });

    attributes.forEach((attribute, i) => {
      const node = attribute.node;
      if (t.isJSXSpreadAttribute(node)) {
        if (runningObject.length) {
          props.push(sourceLiteral(runningObject));
          runningObject = [];
        }
        // A dynamic spread defers behind a thunk: evaluated in argument
        // position it would run before `ssrElement` allocates the element's
        // own hydration id, while the client claims the element
        // (getNextElement) before applying the spread — shifting the
        // element's id by one and leaving it unclaimed. `ssrElement` calls
        // function sources after allocating the key, matching that order.
        props.push(
          isDynamic(attribute.get("argument"), {
            checkMember: true
          })
            ? inlineCallExpression(node.argument)
            : node.argument
        );
      } else if (t.isJSXAttribute(node)) {
        const value = decodedAttrValue(node.value) || t.booleanLiteral(true),
          id = convertJSXIdentifier(node.name),
          key = t.isJSXNamespacedName(node.name)
            ? `${node.name.namespace.name}:${node.name.name.name}`
            : node.name.name;

        if (hasChildren && key === "children") return;
        if (key === "ref" || isEventName(key)) return;
        if (key.startsWith("prop:")) return;
        // An anchor's link-relevant attributes stay a source, never baked
        // markup: `ssrElement` collects them from the walk for the render's
        // link handler (solidjs/solid#3878), and a baked tail is invisible to
        // it.
        if (i > lastSpread && !(tagName === "a" && LinkAttributes.has(key))) {
          const part = tailAttribute(path, tagName, key, node);
          if (part !== undefined) {
            if (typeof part === "string" && typeof tail[tail.length - 1] === "string")
              tail[tail.length - 1] += part;
            else tail.push(part);
            skipKeys.push(key);
            return;
          }
        }
        if (t.isJSXExpressionContainer(value)) {
          if (t.isJSXEmptyExpression(value.expression)) return;
          const expression = value.expression as babelTypes.Expression;
          if (
            isDynamic(attribute.get("value").get("expression"), {
              checkMember: true,
              checkTags: true
            })
          ) {
            runningObject.push(
              t.objectMethod(
                "get",
                id,
                [],
                t.blockStatement([t.returnStatement(expression)]),
                false // never computed; see shared/component.ts (#3511)
              )
            );
          } else runningObject.push(t.objectProperty(id, expression));
        } else runningObject.push(t.objectProperty(id, value as babelTypes.Expression));
      }
    });

    if (runningObject.length || !props.length) props.push(sourceLiteral(runningObject));

    // Several sources go as an ARRAY, not a mergeProps() call: ssrElement
    // serializes straight from the sources (later wins per key, only the
    // winner read) with no merged object to build and walk once, and a
    // function source is a plain thunk called after the key — no memo, so no
    // hydration id, matching the client spread() array form. A single
    // source, thunk included, passes through as the props argument itself.
    if (props.length > 1) props = [t.arrayExpression(props)];
  }

  const args: babelTypes.Expression[] = [
    t.stringLiteral(tagName),
    props[0],
    childNodes.length
      ? // A spread select's children render under its bound value's owner
        // (`ssrElement` reads the value first), so they wait behind a thunk.
        hydratable || tagName === "select"
        ? t.arrowFunctionExpression(
            [],
            childNodes.length === 1 ? childNodes[0] : t.arrayExpression(childNodes)
          )
        : childNodes.length === 1
          ? childNodes[0]
          : t.arrayExpression(childNodes)
      : t.identifier("undefined"),
    t.booleanLiteral(Boolean(topLevel && config.hydratable))
  ];
  // The tail rides as `ssrElement`'s skip predicate (hoisted, one per key
  // set) and attribute string — a literal when every part is static, else a
  // thunk concatenating the parts in source order. A `false` static bakes to
  // no markup but still skips its key.
  if (skipKeys.length || refs.length) {
    let markup: babelTypes.Expression;
    if (tail.every(part => typeof part === "string")) {
      markup = t.stringLiteral(tail.join(""));
      // The refs run after the tail's (static) markup and return it.
      if (refs.length)
        markup = t.arrowFunctionExpression([], t.sequenceExpression([...refs, markup]));
    } else {
      let concat: babelTypes.Expression | undefined;
      for (const part of tail) {
        const expr = typeof part === "string" ? t.stringLiteral(part) : part;
        concat = concat ? t.binaryExpression("+", concat, expr) : expr;
      }
      // The tail's getters run first, as the client applies them with the
      // spread before it evaluates the ref: `markup + (ref, "")`.
      if (refs.length)
        concat = t.binaryExpression(
          "+",
          concat!,
          t.sequenceExpression([...refs, t.stringLiteral("")])
        );
      markup = t.arrowFunctionExpression([], concat!);
    }
    args.push(skipKeys.length ? registerSkip(path, skipKeys) : t.identifier("undefined"), markup);
  }
  const exprs = [t.callExpression(registerImportMethod(path, "ssrElement"), args)];
  return { exprs, template: "", declarations: [], dynamics: [], spreadElement: true };
}

/** Does evaluating `node` call anything? A function's body does not run. */
function callsOutsideFunctions(node: babelTypes.Node): boolean {
  if (
    t.isCallExpression(node) ||
    t.isOptionalCallExpression(node) ||
    t.isNewExpression(node) ||
    t.isTaggedTemplateExpression(node) ||
    isImportExpression(node)
  )
    return true;
  if (t.isFunction(node)) return false;
  for (const key of t.VISITOR_KEYS[node.type] ?? []) {
    const child = (node as any)[key];
    if (Array.isArray(child)) {
      for (const c of child) if (c && callsOutsideFunctions(c)) return true;
    } else if (child && typeof child.type === "string" && callsOutsideFunctions(child)) return true;
  }
  return false;
}

/**
 * What an attribute after an element's last spread contributes to
 * `ssrElement`'s attribute string. A static is written as the template path
 * writes the same attribute (`transformAttributes`' static branch): a bare or
 * `true` attribute as ` key`, a string or number as ` key="value"` with the
 * value attribute-escaped and class/style whitespace normalized, `false` as
 * nothing. An expression is `ssrElementAttribute("key", expr)` — the spread
 * walk's rules for one key, evaluated when `ssrElement` calls the thunk.
 * `undefined` when the attribute is content rather than markup and must stay
 * a source: a child property (`innerHTML`, `textContent`, `children`), a
 * textarea's value (its text content on the server), a reserved namespace,
 * or a JSX value.
 */
function tailAttribute(
  path: BabelPath,
  tagName: string,
  key: string,
  node: babelTypes.JSXAttribute
): string | babelTypes.Expression | undefined {
  if (
    ChildProperties.has(key) ||
    key === "$ServerOnly" ||
    (tagName === "textarea" && (key === "value" || key === "defaultValue")) ||
    (t.isJSXNamespacedName(node.name) && reservedNameSpaces.has(node.name.namespace.name))
  )
    return undefined;
  const value = node.value;
  const literal: babelTypes.Node | null | undefined = t.isJSXExpressionContainer(value)
    ? value.expression
    : value;
  if (literal == null) return ` ${key}`;
  if (t.isBooleanLiteral(literal)) return literal.value ? ` ${key}` : "";
  if (t.isStringLiteral(literal) || t.isNumericLiteral(literal)) {
    let text = String(literal.value);
    if (key === "style" || key === "class") {
      text = trimWhitespace(text);
      if (key === "style") text = text.replace(/; /g, ";").replace(/: /g, ":");
    }
    return text === "" ? ` ${key}` : asciiAttributeMarkup(` ${key}="${escapeHTML(text, true)}"`);
  }
  if (t.isJSXEmptyExpression(literal) || t.isJSXElement(literal) || t.isJSXFragment(literal))
    return undefined;
  return t.callExpression(registerImportMethod(path, "ssrElementAttribute"), [
    t.stringLiteral(key),
    literal as babelTypes.Expression
  ]);
}
