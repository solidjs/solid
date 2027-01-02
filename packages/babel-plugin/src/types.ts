import type { NodePath } from "@babel/traverse";
import type * as t from "@babel/types";
import type { PluginConfig, RendererName } from "./config";

export interface PluginPass {
  opts: Partial<PluginConfig>;
  skip?: boolean;
}

export interface TemplateRecord {
  id: t.Identifier;
  template: string | t.Expression | t.ArrayExpression;
  templateWithClosingTags?: string | t.Expression | t.ArrayExpression;
  isImportNode?: boolean;
  isWrapped?: boolean;
  renderer: RendererName;
  /** First registration site, so `validate` failures point at the JSX (#3099). */
  node?: t.Node;
}

/** A hoisted `ssrElement` skip predicate (ssr/template.ts `registerSkip`). */
export interface SkipRecord {
  /** The baked key set, `\0`-joined — the dedupe key. */
  key: string;
  id: t.Identifier;
  predicate: t.ArrowFunctionExpression;
}

/**
 * A hoisted link-attributes object of a static anchor's `ssrLinkClaim` hole
 * (ssr/template.ts `registerLinkAttrs`).
 */
export interface LinkAttrsRecord {
  /** The attribute entries, `\0`-joined — the dedupe key. */
  key: string;
  id: t.Identifier;
  object: t.ObjectExpression;
}

export interface ProgramScopeData {
  imports?: Map<string, t.Identifier>;
  templates?: TemplateRecord[];
  /** SSR spread-element skip predicates, placed by postprocess. */
  ssrSkips?: SkipRecord[];
  /** SSR static anchors' link-attributes objects, placed by postprocess. */
  ssrLinkAttrs?: LinkAttrsRecord[];
  events?: Set<string>;
  /** SSR hoisted props shapes (ssr/props.ts), placed by postprocess. */
  hoistedProps?: t.Statement[];
  /** Props literals marked for it in this file; 0 skips the pass. */
  propsSites?: number;
}

export interface TsrxStyleResult {
  css: string;
  cssHash: string | null;
}

export type TsrxBabelAst = t.File & {
  tsrxStyle?: TsrxStyleResult;
};

export type BabelFileWithMetadata = {
  ast: TsrxBabelAst;
  /** Babel's normalized file options: `filename` is absent when the caller gave none. */
  opts?: { filename?: string | null; cwd?: string };
  metadata: {
    config?: PluginConfig;
    css?: string;
    cssHash?: string | null;
  };
};

export type BabelHubWithMetadata = {
  file: BabelFileWithMetadata;
};

export type TemplateResult = string | string[] | t.Expression | t.ArrayExpression;
export type ResultDeclaration = t.VariableDeclarator | t.Statement | null;
export type ResultExpression = t.Expression | t.Statement;
export type ResultTemplateValue = t.Expression;
export type ResultPostDeclaration = t.VariableDeclarator;
export type ResultPostExpression = t.Statement;
export type JSXNode =
  | t.JSXElement
  | t.JSXFragment
  | t.JSXText
  | t.JSXExpressionContainer
  | t.JSXSpreadChild;

export interface TransformResult {
  template: TemplateResult;
  templateValues?: ResultTemplateValue[];
  declarations: ResultDeclaration[];
  postDeclarations?: ResultPostDeclaration[];
  exprs: ResultExpression[];
  dynamics: DynamicBinding[];
  claims?: t.Identifier[];
  postExprs?: ResultPostExpression[];
  decl?: t.VariableDeclaration;
  id?: t.Identifier;
  text?: boolean;
  dynamic?: boolean;
  wontEscape?: boolean;
  rawText?: boolean;
  tagName?: string;
  renderer?: RendererName;
  isImportNode?: boolean;
  isWrapped?: boolean;
  skipTemplate?: boolean;
  templateWithClosingTags?: string;
  children?: TransformResult[];
  spreadElement?: boolean;
  groupable?: Set<string>;
  /** Set when the values are `_$ssrHoles`'s key and hole function: a bit per hole with its own id scope. */
  scopedHoles?: number;
  /** A link claim reuses values its anchor's attribute holes captured, so they must retry together. */
  groupedClaim?: boolean;
  groupId?: t.Identifier;
  /** `sourceNames.locations`: a hole's `{` start, `file:line:col` (shared/location.ts). */
  loc?: string;
}

export type TransformNodeResult = TransformResult | null | undefined;

export interface UniversalTransformResult extends TransformResult {
  template: "";
  id: t.Identifier;
  tagName: string;
  renderer: "universal";
  declarations: t.VariableDeclarator[];
  exprs: t.Statement[];
  postExprs: t.Statement[];
}

export interface DOMTransformResult extends TransformResult {
  template: string;
  templateWithClosingTags: string;
  tagName: string;
  renderer: "dom";
  declarations: t.VariableDeclarator[];
  exprs: t.Statement[];
  dynamics: DynamicBinding[];
  /**
   * Claim targets (`a[href]` / `form[action]`) with dynamic bindings in
   * `dynamics`: claimed at the tail of the template root's binding effect,
   * after its first run applies them (see `wrapDynamics`).
   */
  claims: t.Identifier[];
  postExprs: t.Statement[];
  toBeClosed?: Set<string>;
  hasHydratableEvent?: boolean;
}

export interface SSRTransformResult extends TransformResult {
  template: string[];
  templateValues: t.Expression[];
  declarations: Array<t.VariableDeclarator | null>;
  postDeclarations: t.VariableDeclarator[];
  exprs: t.Expression[];
  renderer: "ssr";
  tagName: string;
  wontEscape?: boolean;
}

export interface DynamicBinding {
  elem: t.Expression;
  key: string;
  value: t.Expression;
  tagName?: string;
  styleProperty?: boolean;
  classProperty?: boolean;
  checkableInput?: boolean;
  /** `sourceNames.locations`: the binding's attribute start, `file:line:col` (shared/location.ts). */
  loc?: string;
}

export interface SetAttrOptions {
  tagName?: string;
  dynamic?: boolean;
  prevId?: t.Expression;
  styleProperty?: boolean;
  classProperty?: boolean;
}

export interface DynamicOptions {
  checkMember?: boolean;
  checkTags?: boolean;
  checkCallExpressions?: boolean;
  native?: boolean;
}

export interface TransformInfo {
  topLevel?: boolean;
  lastElement?: boolean;
  fragmentChild?: boolean;
  componentChild?: boolean;
  doNotEscape?: boolean;
  /** Child of a universal-rendered element: text feeds the host's
   * createTextNode, so it is never HTML-escaped and JSX entities decode
   * (#3127). Element-scoped because dynamic mode mixes renderers. */
  universal?: boolean;
  skipId?: boolean;
  toBeClosed?: Set<string>;
  parentResults?: TransformResult;
  hydratable?: boolean;
  /** SSR: the enclosing same-template `<select>`'s bound-value state; `null`
   * inside a select with no bound value (see ssr/element.ts). */
  select?: t.Identifier | null;
}

export type BabelPath<TNode extends t.Node = t.Node> = NodePath<TNode>;
