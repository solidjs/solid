import * as t from "@babel/types";
import { addNamed } from "@babel/helper-module-imports";
import {
  DOMWithState,
  MathMLElements,
  Namespaces,
  SVGElements
} from "../../../web/src/constants.js";
import type { NodePath, Visitor } from "@babel/traverse";
import type { PluginConfig, RendererConfig } from "../config";
import type {
  BabelHubWithMetadata,
  DynamicOptions,
  ProgramScopeData,
  TransformResult
} from "../types";

type JSXElementName = t.JSXIdentifier | t.JSXMemberExpression | t.JSXNamespacedName;
type StaticMarkerNode = t.Node & { expression?: unknown };
type JSXElementPath = NodePath<t.JSXElement>;
type JSXAttributePath = NodePath<t.JSXAttribute>;
type ConditionPath = NodePath<t.Expression | t.JSXEmptyExpression>;
type ExpressionArrowFunction = t.ArrowFunctionExpression & { body: t.Expression };
type TransformConditionStatements = [t.VariableDeclaration, t.ArrowFunctionExpression];
type TransformConditionResult = ExpressionArrowFunction | TransformConditionStatements;
type EvaluateAndInlineNode = t.Node | t.JSXAttribute["value"];

export const reservedNameSpaces = new Set(["prop"]);

export const nonSpreadNameSpaces = new Set(["prop"]);

/**
 * Whether JSX is the initializer of a standalone variable declaration.
 *
 * Hoisting generated setup before that declaration preserves evaluation
 * order. A declaration used in a control-flow header (`for (let x = <JSX />)`)
 * is deliberately excluded: its statement parent is the loop, and inserting
 * before it can move JSX work outside a surrounding condition.
 */
export function isStatementVariableInitializer(path: NodePath): boolean {
  if (!t.isVariableDeclarator(path.parent) || path.parent.init !== path.node) return false;

  const declaration = path.parentPath?.parentPath;
  const statement = path.getStatementParent();
  if (!declaration?.isVariableDeclaration() || !statement) return false;
  if (statement.node === declaration.node) return true;

  return (
    (statement.isExportNamedDeclaration() || statement.isExportDefaultDeclaration()) &&
    statement.node.declaration === declaration.node
  );
}

/**
 * The statement that generated setup for statement-position JSX goes before.
 *
 * For `return <JSX />` that is the return itself. `getStatementParent()` only
 * stops at a statement inside a statement list, so for a braceless `if`,
 * `else` or loop body it returns the whole `if` or loop: setup inserted there
 * runs on every path, and outside the loop's bindings. Inserting before the
 * return lets Babel wrap that body in a block.
 *
 * JSX in a later declarator (`const a = 1, b = <div>{a}</div>`, the shape
 * minifiers make by joining declarations) splits the declarators before it
 * into their own statement first, so its setup runs after them.
 */
export function getSetupStatement(path: NodePath): NodePath | null {
  if (t.isReturnStatement(path.parent)) return path.parentPath;
  const statement = path.getStatementParent();
  const declaration = path.parentPath?.parentPath;
  if (statement && declaration?.isVariableDeclaration()) {
    const index = declaration.node.declarations.indexOf(path.parent as t.VariableDeclarator);
    if (index > 0) {
      const before = t.variableDeclaration(
        declaration.node.kind,
        declaration.node.declarations.splice(0, index)
      );
      statement.insertBefore(
        statement.isExportNamedDeclaration() ? t.exportNamedDeclaration(before) : before
      );
    }
  }
  return statement;
}

export function getConfig(path: NodePath): PluginConfig {
  return (path.hub as unknown as BabelHubWithMetadata).file.metadata.config as PluginConfig;
}

export const getRendererConfig = (
  path: NodePath,
  renderer: string
): PluginConfig | RendererConfig => {
  const config = getConfig(path);
  return config?.renderers?.find(r => r.name === renderer) ?? config;
};

export function registerImportMethod(
  path: NodePath,
  name: string,
  moduleName?: string
): t.Identifier {
  const data = path.scope.getProgramParent().data as ProgramScopeData;
  const imports = data.imports || (data.imports = new Map<string, t.Identifier>());
  moduleName = moduleName || getConfig(path).moduleName;
  if (!imports.has(`${moduleName}:${name}`)) {
    let id = addNamed(path, name, moduleName, {
      nameHint: `_$${name}`
    });
    imports.set(`${moduleName}:${name}`, id);
    return id;
  } else {
    let iden = imports.get(`${moduleName}:${name}`)!;
    // the cloning is required to play well with babel-preset-env which is
    // transpiling import as we add them and using the same identifier causes
    // problems with the multiple identifiers of the same thing
    return t.cloneNode(iden);
  }
}

function jsxElementNameToString(node: JSXElementName | t.Identifier): string {
  if (t.isJSXMemberExpression(node)) {
    return `${jsxElementNameToString(node.object)}.${node.property.name}`;
  }
  if (t.isJSXIdentifier(node) || t.isIdentifier(node)) {
    return node.name;
  }
  return `${node.namespace.name}:${node.name.name}`;
}

export function tagNameToIdentifier(name: string): t.Identifier | t.MemberExpression {
  const parts = name.split(".");
  if (parts.length === 1) return t.identifier(name);
  let part;
  let base: t.Identifier | t.MemberExpression = t.identifier(parts.shift()!);
  while ((part = parts.shift())) {
    base = t.memberExpression(base, t.identifier(part)) as t.MemberExpression;
  }
  return base;
}

export function getTagName(tag: t.JSXElement): string {
  const jsxName = tag.openingElement.name;
  return jsxElementNameToString(jsxName);
}

export function isComponent(tagName: string): boolean {
  return (
    (tagName[0] && tagName[0].toLowerCase() !== tagName[0]) ||
    tagName.includes(".") ||
    /[^a-zA-Z]/.test(tagName[0])
  );
}

export function hasStaticMarker(
  object: StaticMarkerNode | null | undefined,
  path: NodePath
): boolean | undefined {
  if (!object) return false;
  if (
    object.leadingComments &&
    object.leadingComments[0] &&
    object.leadingComments[0].value.trim() === getConfig(path).staticMarker
  )
    return true;
  if (object.expression && typeof object.expression === "object")
    return hasStaticMarker(object.expression as StaticMarkerNode, path);
}

/** `import()`: an `ImportExpression` on Babel 8 (and 7 with
 * `createImportExpressions`), a `CallExpression` with an `Import` callee
 * otherwise. Checked by type so older `@babel/types` builds still match. */
export function isImportExpression(node: t.Node): boolean {
  return node.type === ("ImportExpression" as t.Node["type"]);
}

export function isDynamic(
  path: NodePath,
  { checkMember, checkTags, checkCallExpressions = true }: DynamicOptions
): boolean | undefined {
  const config = getConfig(path);
  const expr = path.node;
  if (t.isFunction(expr)) return false;
  if (
    expr.leadingComments &&
    expr.leadingComments[0] &&
    expr.leadingComments[0].value.trim() === config.staticMarker
  ) {
    return false;
  }

  if (
    checkCallExpressions &&
    (t.isCallExpression(expr) ||
      t.isOptionalCallExpression(expr) ||
      t.isTaggedTemplateExpression(expr) ||
      isImportExpression(expr))
  ) {
    return true;
  }

  if (checkMember && t.isMemberExpression(expr)) {
    // Do not assume property access on namespaced imports as dynamic.
    const object = path.get("object").node;

    if (
      t.isIdentifier(object) &&
      (!expr.computed ||
        !isDynamic(path.get("property"), {
          checkMember,
          checkTags,
          checkCallExpressions
        }))
    ) {
      const binding = path.scope.getBinding(object.name);

      if (binding && binding.path.isImportNamespaceSpecifier()) {
        return false;
      }
    }

    return true;
  }

  if (
    checkMember &&
    (t.isOptionalMemberExpression(expr) ||
      t.isSpreadElement(expr) ||
      (t.isBinaryExpression(expr) && expr.operator === "in"))
  ) {
    return true;
  }

  if (checkTags && (t.isJSXElement(expr) || (t.isJSXFragment(expr) && expr.children.length))) {
    return true;
  }

  let dynamic: boolean | undefined;
  const visitor: Visitor = {
    // `ImportExpression` is matched by type rather than visitor key: a Babel
    // core older than 7.23 rejects visitors for node types it doesn't know.
    enter(p) {
      checkCallExpressions && isImportExpression(p.node) && (dynamic = true) && p.stop();
    },
    Function(p) {
      if (t.isObjectMethod(p.node) && p.node.computed) {
        dynamic = isDynamic(p.get("key"), { checkMember, checkTags, checkCallExpressions });
      }
      p.skip();
    },
    CallExpression(p) {
      checkCallExpressions && (dynamic = true) && p.stop();
    },
    OptionalCallExpression(p) {
      checkCallExpressions && (dynamic = true) && p.stop();
    },
    MemberExpression(p) {
      checkMember && (dynamic = true) && p.stop();
    },
    OptionalMemberExpression(p) {
      checkMember && (dynamic = true) && p.stop();
    },
    SpreadElement(p) {
      checkMember && (dynamic = true) && p.stop();
    },
    BinaryExpression(p) {
      checkMember && p.node.operator === "in" && (dynamic = true) && p.stop();
    },
    JSXElement(p) {
      checkTags ? (dynamic = true) && p.stop() : p.skip();
    },
    JSXFragment(p) {
      checkTags && p.node.children.length ? (dynamic = true) && p.stop() : p.skip();
    }
  };
  path.traverse(visitor);
  return dynamic;
}

export function getStaticExpression(
  path: NodePath<t.JSXExpressionContainer>
): string | number | false {
  const node = path.node;
  let value, type;
  return (
    t.isJSXExpressionContainer(node) &&
    t.isJSXElement(path.parent) &&
    !isComponent(getTagName(path.parent)) &&
    !t.isSequenceExpression(node.expression) &&
    (value = path.get("expression").evaluate().value) !== undefined &&
    ((type = typeof value) === "string" || type === "number") &&
    value
  );
}

const coverageIgnoreCommentData = "solid.coverageIgnoreComments";

export function getCoverageIgnoreComments(path: NodePath): t.Comment[] | undefined {
  return path.getData(coverageIgnoreCommentData) as t.Comment[] | undefined;
}

function isComponentElementPath(path: NodePath): boolean {
  return t.isJSXElement(path.node) && isComponent(getTagName(path.node));
}

/**
 * Coverage pragmas that should lead *this* component's `children` getter.
 * A pragma immediately before a nested component belongs on that child's
 * getter instead (see #2138); fragments are transparent for the hand-off.
 */
export function takeCoverageIgnoreCommentsForParent(path: NodePath): t.Comment[] | undefined {
  if (isComponentElementPath(path)) return undefined;
  if (t.isJSXFragment(path.node)) {
    const filtered = filterChildren(path.get("children"));
    for (const child of filtered) {
      const comments = takeCoverageIgnoreCommentsForParent(child);
      if (comments?.length) return comments;
      if (isComponentElementPath(child)) return undefined;
      break;
    }
    return undefined;
  }
  return getCoverageIgnoreComments(path);
}

/**
 * Pragmas handed to a nested component that never built a `children` getter
 * stay on that component path (or under a transparent fragment). Reclaim them
 * for the parent's getter (#4701).
 *
 * Does not call `filterChildren` — that would re-attach already-consumed
 * pragmas onto nested components after they cleared the hand-off.
 */
export function reclaimCoverageIgnoreComments(path: NodePath): t.Comment[] | undefined {
  if (isComponentElementPath(path)) {
    const comments = getCoverageIgnoreComments(path);
    if (comments?.length) path.setData(coverageIgnoreCommentData, undefined);
    return comments;
  }
  if (t.isJSXFragment(path.node)) {
    for (const child of path.get("children")) {
      const node = child.node;
      if (t.isJSXExpressionContainer(node) && t.isJSXEmptyExpression(node.expression)) {
        continue;
      }
      if (t.isJSXText(node) && /^[\r\n]\s*$/.test((node.extra?.raw as string | undefined) ?? "")) {
        continue;
      }
      const comments = reclaimCoverageIgnoreComments(child);
      if (comments?.length) return comments;
      break;
    }
  }
  return undefined;
}

// remove unnecessary JSX Text nodes
export function filterChildren<TPath extends NodePath>(children: TPath[]): TPath[] {
  const filtered: TPath[] = [];
  let pendingCoverageIgnoreComments: t.Comment[] = [];

  for (const path of children) {
    const child = path.node;
    if (t.isJSXExpressionContainer(child) && t.isJSXEmptyExpression(child.expression)) {
      pendingCoverageIgnoreComments.push(
        ...(child.expression.innerComments?.filter(
          comment =>
            comment.type === "CommentBlock" && /^\s*(istanbul|c8)\s+ignore\b/.test(comment.value)
        ) ?? [])
      );
      continue;
    }
    if (t.isJSXText(child) && /^[\r\n]\s*$/.test((child.extra?.raw as string | undefined) ?? "")) {
      continue;
    }
    if (pendingCoverageIgnoreComments.length) {
      path.setData(coverageIgnoreCommentData, pendingCoverageIgnoreComments);
      pendingCoverageIgnoreComments = [];
    }
    filtered.push(path);
  }
  return filtered;
}

export function checkLength(children: NodePath[]): boolean {
  let i = 0;
  children.forEach(path => {
    const child = path.node;
    !(t.isJSXExpressionContainer(child) && t.isJSXEmptyExpression(child.expression)) &&
      (!t.isJSXText(child) ||
        !/^\s*$/.test((child.extra?.raw as string | undefined) ?? "") ||
        /^ *$/.test((child.extra?.raw as string | undefined) ?? "")) &&
      i++;
  });
  return i > 1;
}

export function trimWhitespace(text: string): string {
  text = text.replace(/\r/g, "");
  if (/\n/g.test(text)) {
    text = text
      .split("\n")
      .map((text, i) => (i ? text.replace(/^\s*/g, "") : text))
      .filter((s: string) => !/^\s*$/.test(s))
      .join(" ");
  }
  return text.replace(/\s+/g, " ");
}

// Only `on` + an uppercase letter is an event handler. Lowercase `on*`
// names (`onclick`) are plain attributes.
export function isEventName(name: string): boolean {
  return /^on[A-Z]/.test(name);
}

export function toEventName(name: string): string {
  return name.slice(2).toLowerCase();
}

// === Hole-scope predicates (shared by dom + ssr generates) ===
//
// A dynamic element child ("hole") whose evaluation can allocate hydration
// ids (create hydratable elements, run components, register memos) gets its
// own owner scope so server and client allocate identical ids regardless of
// WHEN the hole evaluates (eager, deferred by async, or re-run). Both
// generates must agree exactly on which holes qualify, so the predicates
// live here.

// A hole is scoped unless its value is provably a primitive: any other shape
// (a call, a property read behind a getter, an array) can build JSX at read
// time, and only `props.children` used to count (#3567).
function canReturnHydratableChild(node: t.Node): boolean {
  if (
    t.isTSNonNullExpression(node) ||
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isParenthesizedExpression(node)
  )
    return canReturnHydratableChild(node.expression);
  if (t.isConditionalExpression(node)) {
    return canReturnHydratableChild(node.consequent) || canReturnHydratableChild(node.alternate);
  }
  if (t.isLogicalExpression(node)) {
    return canReturnHydratableChild(node.left) || canReturnHydratableChild(node.right);
  }
  if (t.isSequenceExpression(node)) {
    return canReturnHydratableChild(node.expressions[node.expressions.length - 1]);
  }
  if (t.isAssignmentExpression(node)) return canReturnHydratableChild(node.right);
  if (t.isArrayExpression(node)) {
    return node.elements.some(
      element =>
        element !== null &&
        canReturnHydratableChild(t.isSpreadElement(element) ? element.argument : element)
    );
  }
  return !(
    t.isLiteral(node) ||
    t.isUnaryExpression(node) ||
    t.isBinaryExpression(node) ||
    t.isUpdateExpression(node)
  );
}

export function canChildSlotAllocateIds(node: NodePath): boolean {
  if (node.isJSXElement() || node.isJSXFragment()) return true;
  if (node.isJSXSpreadChild()) return true;
  return node.isJSXExpressionContainer() && canReturnHydratableChild(node.node.expression);
}

// A syntactic function-expression hole (`{() => ...}` / `{function () {}}`,
// TS casts unwrapped). Function children never classify as `dynamic` — the
// literal reads nothing at template time — yet at runtime they are deferred
// holes exactly like call-shaped values, so the scope gates treat them as
// scope-eligible alongside `dynamic` (solidjs/solid#3068 follow-up).
export function isFunctionShapedHole(node: NodePath): boolean {
  if (!node.isJSXExpressionContainer()) return false;
  let expression: t.Node = node.node.expression;
  while (
    t.isTSNonNullExpression(expression) ||
    t.isTSAsExpression(expression) ||
    t.isTSSatisfiesExpression(expression)
  )
    expression = expression.expression;
  return t.isFunction(expression);
}

/** Strip TS casts / non-null / satisfies and parentheses for shape checks. */
export function unwrapTSExpression(node: t.Expression): t.Expression {
  while (
    t.isTSNonNullExpression(node) ||
    t.isTSAsExpression(node) ||
    t.isTSSatisfiesExpression(node) ||
    t.isParenthesizedExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

/**
 * `{props.children}` / `{dynamic.children}` — Identifier object, non-computed
 * `children` property (after TS/parens unwrap). Only this shape takes the
 * `isStatic(obj, "children")` fast path (#5398). Other members stay reactive:
 * frame slot args and Show callback fields are often Identifier reads whose
 * data properties are rewritten in place on a live instance.
 */
export function getStaticMemberChild(
  expression: t.Expression
): { object: t.Expression; key: string; member: t.MemberExpression } | null {
  const node = unwrapTSExpression(expression);
  if (
    t.isMemberExpression(node) &&
    !node.computed &&
    t.isIdentifier(node.object) &&
    t.isIdentifier(node.property) &&
    node.property.name === "children"
  ) {
    return { object: node.object, key: node.property.name, member: node };
  }
  return null;
}

/**
 * From a deferred child expression (`() => obj.prop`, or the bare member),
 * recover the StaticMemberExpression parts for the `#5398` isStatic ternary.
 */
export function getStaticMemberFromDeferredChild(
  expression: t.Expression
): { object: t.Expression; key: string; member: t.MemberExpression } | null {
  let node = unwrapTSExpression(expression);
  if (
    t.isArrowFunctionExpression(node) &&
    node.params.length === 0 &&
    !t.isBlockStatement(node.body)
  ) {
    node = unwrapTSExpression(node.body as t.Expression);
  }
  return getStaticMemberChild(node);
}

/**
 * JSX child path whose expression is a StaticMemberExpression (`{props.children}`).
 */
export function getStaticMemberFromJSXChild(
  node: NodePath
): { object: t.Expression; key: string; member: t.MemberExpression } | null {
  let expression: t.Expression | null = null;
  if (node.isJSXExpressionContainer() && !t.isJSXEmptyExpression(node.node.expression)) {
    expression = node.node.expression as t.Expression;
  } else if (node.isJSXSpreadChild()) {
    expression = node.node.expression;
  }
  return expression ? getStaticMemberChild(expression) : null;
}

/**
 * `_$isStatic(obj, "key") ? plain : deferred` — plain is the bare member;
 * deferred is the existing arrow / `_$scope(() => …)` branch (#5398).
 */
export function wrapIsStaticMemberChild(
  path: NodePath,
  member: { object: t.Expression; key: string; member: t.MemberExpression },
  deferred: t.Expression,
  plain: t.Expression,
  moduleName?: string
): t.ConditionalExpression {
  const isStatic = registerImportMethod(path, "isStatic", moduleName);
  return t.conditionalExpression(
    t.callExpression(isStatic, [t.cloneNode(member.object), t.stringLiteral(member.key)]),
    plain,
    deferred
  );
}

export function wrappedByText(list: TransformResult[], startIndex: number): boolean {
  let index = startIndex,
    wrapped;
  while (--index >= 0) {
    const node = list[index];
    if (!node) continue;
    if (node.text) {
      wrapped = true;
      break;
    }
    if (node.id) return false;
  }
  if (!wrapped) return false;
  index = startIndex;
  while (++index < list.length) {
    const node = list[index];
    if (!node) continue;
    if (node.text) return true;
    if (node.id) return false;
  }
  return false;
}

const BOOLEAN_BINARY_OPS = new Set([
  "==",
  "!=",
  "===",
  "!==",
  "<",
  ">",
  "<=",
  ">=",
  "instanceof",
  "in"
]);

// Statically guaranteed to evaluate to a boolean: the memoized value IS the
// expression's value (`false` is the only falsy boolean), so no `!!` coercion
// is needed and the `&&` wrap can keep the logical form instead of the
// value-preserving ternary (no second evaluation of the left).
function isBooleanExpression(node: t.Expression): boolean {
  return (
    (t.isBinaryExpression(node) && BOOLEAN_BINARY_OPS.has(node.operator)) ||
    (t.isUnaryExpression(node) && node.operator === "!")
  );
}

export function transformCondition(path: ConditionPath, inline: true): ExpressionArrowFunction;
export function transformCondition(
  path: ConditionPath,
  inline: boolean | undefined
): ExpressionArrowFunction | TransformConditionStatements;
export function transformCondition(
  path: ConditionPath,
  inline?: false
): ExpressionArrowFunction | TransformConditionStatements;
export function transformCondition(
  path: ConditionPath,
  inline?: boolean
): TransformConditionResult {
  const config = getConfig(path);
  let expr = path.node as t.Expression;
  // memoWrapper: false compiles memo-less — inline memos collapse to plain
  // thunks and the hoisted declaration keeps its bare arrow.
  const memo = config.memoWrapper
    ? registerImportMethod(path, config.memoWrapper, undefined)
    : undefined;
  let dTest: boolean | undefined,
    cond: t.Expression | undefined,
    id: t.Expression | t.Identifier | undefined;
  if (
    t.isConditionalExpression(expr) &&
    (isDynamic(path.get("consequent"), {
      checkTags: true,
      checkMember: true
    }) ||
      isDynamic(path.get("alternate"), { checkTags: true, checkMember: true }))
  ) {
    dTest = isDynamic(path.get("test"), { checkMember: true });
    if (dTest) {
      cond = expr.test;
      if (!isBooleanExpression(cond))
        cond = t.unaryExpression("!", t.unaryExpression("!", cond, true), true);
      id = inline
        ? memo
          ? t.callExpression(memo, [t.arrowFunctionExpression([], cond)])
          : t.arrowFunctionExpression([], cond)
        : path.scope.generateUidIdentifier("_c$");
      expr.test = t.callExpression(id, []);
      if (t.isConditionalExpression(expr.consequent) || t.isLogicalExpression(expr.consequent)) {
        expr.consequent = transformCondition(path.get("consequent") as ConditionPath, true).body;
      }
      if (t.isConditionalExpression(expr.alternate) || t.isLogicalExpression(expr.alternate)) {
        expr.alternate = transformCondition(path.get("alternate") as ConditionPath, true).body;
      }
    }
  } else if (t.isLogicalExpression(expr)) {
    let nextPath = path as NodePath<t.LogicalExpression>;
    // handle top-level or, ie cond && <A/> || <B/>
    while (nextPath.node.operator !== "&&" && t.isLogicalExpression(nextPath.node.left)) {
      nextPath = nextPath.get("left") as NodePath<t.LogicalExpression>;
    }
    nextPath.node.operator === "&&" &&
      isDynamic(nextPath.get("right"), { checkTags: true, checkMember: true }) &&
      (dTest = isDynamic(nextPath.get("left"), {
        checkMember: true
      }));
    if (dTest) {
      cond = nextPath.node.left;
      // `left && right` is exactly `left ? right : left`. Branch on the
      // memoized truthiness (so truthy-value churn never re-creates the right
      // side) but return the raw left in the alternate so the expression keeps
      // JS value semantics — `0`/`""`/`undefined` flow through instead of
      // collapsing to `false`, matching the untransformed ssr output (#532).
      // Statically boolean lefts skip the ternary: the memo's value is the
      // expression's value, so the logical form is already exact and the left
      // never evaluates twice.
      const boolLeft = isBooleanExpression(cond);
      if (!boolLeft) cond = t.unaryExpression("!", t.unaryExpression("!", cond, true), true);
      id = inline
        ? memo
          ? t.callExpression(memo, [t.arrowFunctionExpression([], cond)])
          : t.arrowFunctionExpression([], cond)
        : path.scope.generateUidIdentifier("_c$");
      if (boolLeft) {
        nextPath.node.left = t.callExpression(id, []);
      } else {
        const alternate = t.cloneNode(nextPath.node.left, true);
        nextPath.replaceWith(
          t.conditionalExpression(t.callExpression(id, []), nextPath.node.right, alternate)
        );
        // replaceWith swaps the node out of the tree; when the `&&` was the
        // top-level expression the local reference is stale.
        expr = path.node as t.Expression;
      }
    }
  }
  if (dTest && !inline && cond && id) {
    const statements: TransformConditionStatements = [
      t.variableDeclaration("var", [
        t.variableDeclarator(
          id as t.LVal,
          memo
            ? t.callExpression(memo, [t.arrowFunctionExpression([], cond)])
            : t.arrowFunctionExpression([], cond)
        )
      ]),
      t.arrowFunctionExpression([], expr)
    ];
    return statements;
  }
  return t.arrowFunctionExpression([], expr) as ExpressionArrowFunction;
}

export function escapeHTML(s: unknown, attr?: boolean): unknown {
  if (typeof s !== "string") return s;
  if (attr) {
    // Attr mode escapes `&` `"` AND `<` (compile-time statics half of the
    // runtime's ESCAPE_ATTR: a raw `<` byte in SSR output is always a
    // genuine tag start, React/octane norms). Amp first so entities aren't
    // double-escaped; compile-time only, so plain replaces beat pointer games.
    if (!/[&"<]/.test(s)) return s;
    return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }
  const delim = "<";
  const escDelim = "&lt;";
  let iDelim = s.indexOf(delim);
  let iAmp = s.indexOf("&");

  if (iDelim < 0 && iAmp < 0) return s;

  let left = 0,
    out = "";

  while (iDelim >= 0 && iAmp >= 0) {
    if (iDelim < iAmp) {
      if (left < iDelim) out += s.substring(left, iDelim);
      out += escDelim;
      left = iDelim + 1;
      iDelim = s.indexOf(delim, left);
    } else {
      if (left < iAmp) out += s.substring(left, iAmp);
      out += "&amp;";
      left = iAmp + 1;
      iAmp = s.indexOf("&", left);
    }
  }

  if (iDelim >= 0) {
    do {
      if (left < iDelim) out += s.substring(left, iDelim);
      out += escDelim;
      left = iDelim + 1;
      iDelim = s.indexOf(delim, left);
    } while (iDelim >= 0);
  } else {
    while (iAmp >= 0) {
      if (left < iAmp) out += s.substring(left, iAmp);
      out += "&amp;";
      left = iAmp + 1;
      iAmp = s.indexOf("&", left);
    }
  }

  return left < s.length ? out + s.substring(left) : out;
}

export function convertJSXIdentifier(
  node: t.JSXIdentifier | t.JSXMemberExpression | t.JSXNamespacedName
): t.Expression {
  if (t.isJSXIdentifier(node)) {
    if (t.isValidIdentifier(node.name)) {
      const identifier = node as unknown as t.Identifier;
      identifier.type = "Identifier";
      return identifier;
    } else {
      return t.stringLiteral(node.name);
    }
  } else if (t.isJSXMemberExpression(node)) {
    return t.memberExpression(
      convertJSXIdentifier(node.object),
      convertJSXIdentifier(node.property)
    );
  }

  return t.stringLiteral(`${node.namespace.name}:${node.name.name}`);
}

export function canNativeSpread(
  key: string,
  { checkNameSpaces }: { checkNameSpaces?: boolean } = {}
): boolean {
  if (checkNameSpaces && key.includes(":") && nonSpreadNameSpaces.has(key.split(":")[0]))
    return false;
  // TODO: figure out how to detect definitely function ref
  if (key === "ref") return false;
  return true;
}

export function inlineCallExpression(node: t.Expression): t.Expression {
  return t.isCallExpression(node) &&
    !node.arguments.length &&
    !t.isCallExpression(node.callee) &&
    !t.isMemberExpression(node.callee)
    ? (node.callee as t.Expression)
    : t.arrowFunctionExpression([], node);
}

// Like inlineCallExpression, but only unwraps IIFEs — never a bare identifier
// call. Used for the first argument of a two-arg effect, where the reactive
// system passes the previous value into the compute function and a bare
// identifier callee would leak that prev into user-authored accessors.
export function wrapForEffect(node: t.Expression): t.Expression {
  return t.isCallExpression(node) &&
    !node.arguments.length &&
    (t.isArrowFunctionExpression(node.callee) || t.isFunctionExpression(node.callee))
    ? node.callee
    : t.arrowFunctionExpression([], node);
}

const chars = "etaoinshrdlucwmfygpbTAOISWCBvkxjqzPHFMDRELNGUKVYJQZX_$";
const base = chars.length;

// Identifiers produced by getNumberedId are used as object shorthand
// destructuring bindings (e.g. `({ in }) => ...`), which is invalid for any
// reserved word. We shift past the natural indices that would encode to one
// so the mapping stays injective and the output is always a valid binding.
const reservedWords = [
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
  "let",
  "static",
  "implements",
  "interface",
  "package",
  "private",
  "protected",
  "public",
  "await"
];

const reservedIndices = reservedWords
  .map(word => {
    let num = 0;
    for (const ch of word) {
      const i = chars.indexOf(ch);
      if (i < 0) return -1;
      num = num * base + i;
    }
    return num;
  })
  .filter(n => n >= 0)
  .sort((a, b) => a - b);

export function getNumberedId(num: number): string {
  for (const r of reservedIndices) {
    if (r <= num) num++;
    else break;
  }

  let out = "";

  do {
    const digit = num % base;

    num = Math.floor(num / base);
    out = chars[digit] + out;
  } while (num !== 0);

  return out;
}

export function escapeStringForTemplate(str: string): string {
  return str.replace(/[{\\`\n\t\b\f\v\r\u2028\u2029]/g, ch => templateEscapes.get(ch)!);
}

const templateEscapes = new Map([
  ["{", "\\{"],
  ["`", "\\`"],
  ["\\", "\\\\"],
  ["\n", "\\n"],
  ["\t", "\\t"],
  ["\b", "\\b"],
  ["\f", "\\f"],
  ["\v", "\\v"],
  ["\r", "\\r"],
  ["\u2028", "\\u2028"],
  ["\u2029", "\\u2029"]
]);

// A NumericLiteral for any evaluated number, so `-1` and `NaN` stay static
// literals downstream. @babel/types 8's builder rejects negative and
// non-finite values (`t.valueToNode` builds `-1` / `0 / 0` expressions
// instead), so those are built as plain nodes; generators print them as
// `-1` / `NaN` / `Infinity`, as Babel 7's builder did (@babel/generator
// 8.1.3+ prints NaN as `(0 / 0)` and Infinity as `1e999`).
export function numberLiteral(value: number): t.NumericLiteral {
  if (value >= 0 && Number.isFinite(value) && !Object.is(value, -0)) return t.numericLiteral(value);
  const node = { type: "NumericLiteral", value } as t.NumericLiteral;
  if (Object.is(value, -0)) node.extra = { raw: "-0", rawValue: -0 };
  return node;
}

export function evaluateAndInline(
  value: EvaluateAndInlineNode | null | undefined,
  valueNode: NodePath<EvaluateAndInlineNode>
): void {
  if (t.isJSXExpressionContainer(value)) {
    evaluateAndInline(value.expression, valueNode.get("expression"));
  } else if (t.isObjectProperty(value)) {
    evaluateAndInline(value.value, valueNode.get("value"));
  } else if (
    t.isStringLiteral(value) ||
    t.isNumericLiteral(value) ||
    t.isBooleanLiteral(value) ||
    t.isNullLiteral(value)
  ) {
    // already native literal
  } else if (t.isObjectExpression(value)) {
    const properties = value.properties;
    const propertiesNode = valueNode.get("properties");
    for (let i = 0; i < properties.length; i++) {
      evaluateAndInline(properties[i], propertiesNode[i]);
    }
  } else {
    const r = valueNode.evaluate();
    if (r.confident) {
      if (typeof r.value === "string") {
        valueNode.replaceWith(t.stringLiteral(r.value));
      } else if (typeof r.value === "number") {
        valueNode.replaceWith(numberLiteral(r.value));
      } else if (typeof r.value === "boolean") {
        valueNode.replaceWith(t.booleanLiteral(r.value));
      }
    }
  }
}

export function getAttributeNamed(
  path: JSXElementPath,
  name: string
): JSXAttributePath | undefined {
  return path
    .get("openingElement")
    .get("attributes")
    .find((attr): attr is JSXAttributePath => {
      if (attr.isJSXAttribute()) {
        const key = t.isJSXNamespacedName(attr.node.name)
          ? `${attr.node.name.namespace.name}:${attr.node.name.name.name}`
          : attr.node.name.name;
        return key === name;
      }
      return false;
    });
}

/**
 * `$key` on an intrinsic element is entity identity — the element-level
 * spelling of the slot-call `$key` — and it is SERVER MARKUP identity: only
 * frame content is morph-managed, so only SSR output carries it. SSR compiles
 * it away into the `_key` attribute the morph matches keyed elements by (the
 * `_hk` family — framework-owned marks, not user-visible `data-*` space); a
 * DOM compile of the same source (a hydratable twin) strips it — client-owned
 * DOM is never morphed, and a literal `$key` attribute is never intended
 * output. Components are untouched everywhere: there `$key` is slot
 * occurrence identity, a prop the runtime owns.
 */
export function renameElementKey(path: JSXElementPath, ssr: boolean): void {
  const attr = getAttributeNamed(path, "$key");
  if (!attr) return;
  if (ssr) renameAttribute(attr, "_key");
  else attr.remove();
}

function renameAttribute(attr: NodePath<t.JSXAttribute>, name: string): void {
  const original = attr.node.name;
  const [ns, propName] = name.split(":");
  if (propName) {
    attr
      .get("name")
      .replaceWith(
        t.inherits(t.jsxNamespacedName(t.jsxIdentifier(ns), t.jsxIdentifier(propName)), original)
      );
  } else {
    attr.get("name").replaceWith(t.inherits(t.jsxIdentifier(name), original));
  }
}

export function transformSpecialCaseAttributes(
  path: JSXElementPath,
  tagName: string,
  isSSR: boolean
): void {
  tagName = tagName.toUpperCase();
  const transforms: { propName: string; attr: NodePath<t.JSXAttribute> }[] = [];
  const hasSpread = path.node.openingElement.attributes.some(a => t.isJSXSpreadAttribute(a));

  let hasOrHadAttribute: Record<string, boolean> = {};

  for (const propName in DOMWithState[tagName]) {
    const attr = getAttributeNamed(path, propName);
    if (attr) {
      hasOrHadAttribute[propName] = true;
      transforms.push({ propName, attr: attr as NodePath<t.JSXAttribute> });
    }
  }

  for (const { propName, attr } of transforms) {
    // Resolve confident const bindings before deciding whether a stateful DOM
    // property must be rewritten to `prop:`. Literal initial state belongs in
    // the template just like an equivalent literal written directly in JSX.
    evaluateAndInline(attr.node.value, attr.get("value"));
    const value =
      attr.node.value == null
        ? t.booleanLiteral(true)
        : t.cloneNode(
            t.isJSXExpressionContainer(attr.node.value)
              ? attr.node.value.expression
              : attr.node.value
          );

    const isDefault =
      propName.includes("default") ||
      !hasOrHadAttribute["default" + propName[0].toUpperCase() + propName.slice(1)];

    const defaultAttrName = propName.replace("default", "").toLowerCase();

    const isLiteral =
      t.isStringLiteral(value) ||
      t.isNumericLiteral(value) ||
      t.isBooleanLiteral(value) ||
      t.isNullLiteral(value);

    if (
      isDefault &&
      tagName === "TEXTAREA" &&
      defaultAttrName === "value" &&
      !t.isNullLiteral(value) &&
      // A spread element keeps `value` a prop: the runtime spread orders sources.
      !hasSpread &&
      // Only fold into children when SSR (HTML output needs the text content)
      // or when the value is a static literal (template-inlined HTML attribute
      // on parse). For dynamic DOM, prop:* survives the textarea "dirty" flag
      // and preserves any user-supplied children.
      (isSSR || isLiteral)
    ) {
      let child;
      if (t.isStringLiteral(value)) {
        const text = escapeHTML(value.value) as string;
        child = t.jsxText(text);
        // filterChildren reads child.extra.raw for JSXText nodes
        child.extra = { raw: text, rawValue: text };
      } else {
        child = t.jsxExpressionContainer(value);
        // The folded value is the textarea's text content on the server, but
        // the client writes it as a plain `value` property effect that never
        // allocates a hydration id. Flag it like the innerHTML/textContent
        // redirects (#3015) so the SSR child pipeline skips the `_$scope` id
        // reservation — otherwise the reservation shifts every keyed sibling
        // after the textarea by one id (#3691).
        (child as t.JSXExpressionContainer & { _childProperty?: boolean })._childProperty = true;
      }
      path.node.children = [child];
      attr.remove();
    } else if (isDefault && (isLiteral || isSSR)) {
      // should inline
      if (propName !== defaultAttrName) {
        renameAttribute(attr, defaultAttrName);
      }
    } else {
      renameAttribute(attr, "prop:" + propName);
    }
  }
}

export function isDOMWithState(tagName: string | undefined, propName: string): number | undefined {
  if (!tagName) return undefined;
  tagName = tagName.toUpperCase();

  if (propName.includes("prop:")) {
    propName = propName.replace("prop:", "");
  }

  return DOMWithState[tagName]?.[propName];
}

export function isStatefulDOMProperty(tagName: string | undefined, propName: string): boolean {
  return isDOMWithState(tagName, propName) === 1;
}

export function isLockedDOMProperty(tagName: string | undefined, propName: string): boolean {
  return !!isDOMWithState(tagName, propName);
}

export function addAttribute(
  path: JSXElementPath,
  name: t.JSXIdentifier,
  value: t.JSXAttribute["value"]
): void {
  path.get("openingElement").pushContainer("attributes", t.jsxAttribute(name, value));
}

// Start tags that leave foreign content: the HTML parser closes the open
// `<svg>`/`<math>` and creates them as HTML elements (`font` only with
// color/face/size, so it is left undecided).
const foreignBreakoutTags = new Set(
  "b,big,blockquote,body,br,center,code,dd,div,dl,dt,em,embed,h1,h2,h3,h4,h5,h6,head,hr,i,img,li,listing,menu,meta,nobr,ol,p,pre,ruby,s,small,span,strike,strong,sub,sup,table,tt,u,ul,var".split(
    ","
  )
);
// Children of these parse as HTML again: SVG's HTML integration points and
// MathML's text integration points.
const htmlIntegrationPoints = new Set([
  "foreignObject",
  "desc",
  "title",
  "mi",
  "mo",
  "mn",
  "ms",
  "mtext"
]);

function staticAttribute(node: t.JSXElement, name: string): string | undefined {
  for (const attr of node.openingElement.attributes) {
    if (!t.isJSXAttribute(attr) || t.isJSXNamespacedName(attr.name) || attr.name.name !== name)
      continue;
    const value = attr.value;
    if (t.isStringLiteral(value)) return value.value;
    if (t.isJSXExpressionContainer(value) && t.isStringLiteral(value.expression))
      return value.expression.value;
  }
}

/**
 * Whether an element parses in SVG/MathML (foreign) content, where `<style>`
 * and `<script>` are ordinary elements: their text is markup and character
 * references, so it has to be escaped like any other text. Decided by the
 * nearest JSX ancestor that settles the namespace; components are transparent
 * (their children usually render in place), and an element with no deciding
 * ancestor is HTML.
 */
export function isInForeignContent(path: NodePath<t.JSXElement>): boolean {
  const ownXmlns = staticAttribute(path.node, "xmlns");
  if (ownXmlns === Namespaces.svg || ownXmlns === Namespaces.mathml) return true;
  for (let p: NodePath | null = path.parentPath; p; p = p.parentPath) {
    if (!p.isJSXElement()) continue;
    const name = getTagName(p.node);
    if (isComponent(name)) continue;
    if (htmlIntegrationPoints.has(name) || foreignBreakoutTags.has(name)) return false;
    if (name === "annotation-xml") {
      const encoding = staticAttribute(p.node, "encoding")?.toLowerCase();
      if (encoding === "text/html" || encoding === "application/xhtml+xml") return false;
      return true;
    }
    const xmlns = staticAttribute(p.node, "xmlns");
    if (xmlns === Namespaces.svg || xmlns === Namespaces.mathml) return true;
    if (name !== "font" && (SVGElements.has(name) || MathMLElements.has(name))) return true;
  }
  return false;
}
