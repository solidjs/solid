use crate::error::{Error, Result};
use oxc_allocator::{Allocator, CloneIn, Vec as ArenaVec};
use oxc_ast::ast::{
    Argument, Expression, JSXAttributeItem, JSXAttributeValue, JSXChild, JSXElement, JSXExpression,
    JSXFragment, ObjectPropertyKind, Program, Statement,
};
use oxc_ast_visit::VisitMut;
use oxc_span::{GetSpan, SPAN, Span};

use crate::dom::element::jsx_expression_to_expression;
use crate::shared::array::expression_to_array_element;
use crate::shared::ast::{
    arrow_iife, arrow_return_expression, expression_to_argument, function_body_statements,
    import_named, object_getter_property, object_property, variable_statement,
    zero_arg_iife_statements,
};
use crate::shared::ast_builder::AstBuilder;
use crate::shared::attr_plan::{AttrPlan, AttrPlanner, PlanValue};
use crate::shared::bindings::BindingTable;
use crate::shared::classify::{Classify, jsx_text_is_filtered, significant_children};
use crate::shared::component_callee::{ComponentCalleeContext, component_callee_expression};
use crate::shared::component_children::coverage_pragma_span_for;
use crate::shared::component_props::{
    ComponentPropContext, component_property, component_props_expression,
    component_spread_expression, flush_component_props,
};
use crate::shared::condition::{
    ConditionBuilder, is_condition_shape, transform_condition, transform_condition_inline,
    zero_arg_call_thunk,
};
use crate::shared::constants::{
    DomPropertyState, child_properties, dom_with_state, is_event_name, is_link_attribute,
    reserved_namespace,
};
use crate::shared::utils::{
    child_slot_allocates_ids, decode_html_entities, decode_jsx_attribute_entities, element_name,
    escape_html_attribute, escape_html_text_expression, expression_can_return_hydratable_child,
    expression_is_function_shaped, format_number, is_component_name, is_void_element,
    normalize_static_attribute_value, trim_jsx_text,
};

use super::template::SsrTemplate;

pub(crate) struct AstSsrTransform<'a, 'source> {
    pub(crate) allocator: &'a Allocator,
    source: &'source str,
    module_name: &'source str,
    pub(crate) built_ins: std::vec::Vec<String>,
    built_in_imports: std::vec::Vec<String>,
    hydratable: bool,
    wrap_conditionals: bool,
    /// Babel's `sourceNames.components` on SSR output: keep the `createComponent`
    /// call (instead of inlining `Comp(props)`) and pass the source tag text
    /// as its third argument, so the server runtime labels the owner.
    component_names: bool,
    /// Babel's `sourceNames.locations`: the root-relative path every
    /// location string of this module starts with; `None` when the kind is
    /// off or the module has no filename, and then no location is emitted.
    location_base: Option<String>,
    /// The memo wrapper import name; `None` disables memo wrapping.
    memo_wrapper: Option<String>,
    static_marker: String,
    /// The `validate` option: malformed template markup is a compile error.
    validate: bool,
    uses_ssr: bool,
    uses_create_component: bool,
    uses_ssr_hydration_key: bool,
    uses_ssr_select: bool,
    uses_ssr_in: bool,
    uses_ssr_option: bool,
    /// Counter for the `_s$N` select states (`ssrSelect`).
    select_index: usize,
    /// The enclosing same-template `<select>`'s state for the next native
    /// template element (`ssr_template` takes it): `None` outside a select,
    /// `Some(None)` inside one with no bound value (Babel's `info.select`).
    select_state: Option<Option<String>>,
    uses_escape: bool,
    uses_ssr_element: bool,
    uses_merge_props: bool,
    uses_scope: bool,
    uses_memo: bool,
    uses_ssr_attribute: bool,
    uses_ssr_element_attribute: bool,
    uses_ssr_style: bool,
    uses_ssr_style_property: bool,
    uses_ssr_style_properties: bool,
    uses_ssr_class_name: bool,
    uses_ssr_group: bool,
    uses_ssr_holes: bool,
    uses_apply_ref: bool,
    uses_ssr_link_claim: bool,
    pub(crate) pending_this_capture: Option<String>,
    pub(crate) current_this_capture: Option<String>,
    pub(crate) function_parent_stack: std::vec::Vec<crate::shared::transform::FunctionParentKind>,
    pub(crate) next_function_class_method: bool,
    pub(crate) lowered_function_bodies: std::collections::HashSet<usize>,
    this_index: usize,
    value_index: usize,
    ref_index: usize,
    group_index: usize,
    hole_index: usize,
    condition_index: usize,
    /// Last used 0-based `_tmpl$` index (collision skips advance it past the
    /// registry length).
    template_index: usize,
    statement_depth: usize,
    /// Hoisted multi-part templates, deduped by content (Babel's program
    /// `templates` scope data): (parts, local name).
    templates: std::vec::Vec<(std::vec::Vec<String>, String)>,
    /// Hoisted `ssrElement` skip predicates for baked static tails, deduped
    /// by key set (Babel's `ssrSkips` scope data): (keys, local name).
    skips: std::vec::Vec<(std::vec::Vec<String>, String)>,
    skip_index: usize,
    /// Hoisted link-attributes objects of static anchors' `ssrLinkClaim`
    /// holes, deduped by entries (Babel's `ssrLinkAttrs` scope data):
    /// (entries, local name).
    link_attrs: std::vec::Vec<(std::vec::Vec<(String, String)>, String)>,
    link_attrs_index: usize,
    /// Counter for the `_lv$N` temps a dynamic link attribute's hole assigns.
    link_value_index: usize,
    /// Bare `var` names hoisted to program top for expression-position
    /// temp assignments (Babel's `path.scope.push`).
    hoisted_var_names: std::vec::Vec<String>,
    /// Span starts of component elements whose props literals are candidates
    /// for the hoisted shape (ssr/props.rs); `None` when the option is off.
    props_sites: Option<std::collections::HashSet<u32>>,
    /// Span starts of the module-level `_self$` capture IIFEs (see
    /// `JsxTransform::note_module_capture_iife`); transparent to the pass.
    pub(crate) module_capture_iifes: std::collections::HashSet<u32>,
    /// Inside a class field initializer (see `lower_class_field_value`).
    pub(crate) in_class_field: bool,
    /// Module-level shapes `hoist_props` produced, placed by `prepend_helpers`.
    hoisted_props: std::vec::Vec<Statement<'a>>,
    /// Declaration statements to insert before the statement currently being
    /// processed (Babel's `getStatementParent().insertBefore`).
    pending_statements: std::vec::Vec<Statement<'a>>,
    /// The JSX root each `pending_statements` entry was hoisted for, in step
    /// with it, so a later declarator's setup can split the declarators
    /// before it off first (#5102).
    pending_jsx_spans: std::vec::Vec<Span>,
    /// Spans of JSX elements sitting in statement position (`return <jsx/>`,
    /// `const x = <jsx/>`) for the statement currently being processed.
    statement_jsx_spans: std::vec::Vec<Span>,
    /// Direct component children are deferred values even when the generated
    /// getter eventually places them in a return statement.
    component_child_depth: usize,
    /// Scope stack for bare `var` hoisting, mirroring Babel's `Scope.push`
    /// targeting rules: the nearest block parent normally, the function
    /// parent from switch statements, and the scope *outside* the enclosing
    /// function from parameter positions (`getPatternParent`). Falls back to
    /// program top (`hoisted_var_names`) when nothing matches.
    var_scope_stack: std::vec::Vec<VarScope>,
    /// Native elements marked pass-through by `escapeExpression` (Babel's
    /// `wontEscape`), identified by node address, not span: the TSRX route
    /// clears every span to the same empty one, so a span would mark every
    /// element of the module.
    wont_escape_elements: std::vec::Vec<*const JSXElement<'a>>,
    /// Native children of a spread raw-text element, whose templates keep their characters.
    raw_text_spans: std::vec::Vec<Span>,
    /// `<script>`/`<style>` elements in SVG/MathML content, whose children
    /// escape (see `ssr::foreign`).
    pub(crate) foreign_raw_text_spans: std::vec::Vec<Span>,
    /// Span of the JSX root currently being lowered via the visitor entry.
    /// Babel keeps a raw `this` in the tag callee of the root element of each
    /// `transformJSX` call; only descendants use the `_self$` capture.
    pub(crate) jsx_root_span: Option<Span>,
    /// True while the deferred-JSX pass re-walks lowered output. Nested
    /// `process_statements` runs (getter bodies) must not flush a `this`
    /// capture pending from the outer statement into their own body.
    deferring: bool,
    /// Node addresses of anonymous function expressions currently being
    /// visited as IIFE callees (`(() => ...)()`): Babel's `scope.push` adds
    /// hoisted `var` uids to these as parameters instead of forcing a block
    /// body.
    pub(crate) iife_callee_addrs: std::vec::Vec<usize>,
    pub(crate) bindings: BindingTable,
    pub(crate) error: Option<String>,
}

/// The Babel scope shapes `Scope.push` distinguishes when placing hoisted
/// `var` declarations.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum VarScopeKind {
    /// A function or block-bodied arrow body — `ensureBlock` + unshift.
    FunctionBody,
    /// An expression-bodied arrow: eligible for the anonymous-IIFE parameter
    /// fast path, otherwise blockified.
    ArrowExpression,
    /// A plain `BlockStatement` (if/loop/catch bodies, naked blocks).
    Block,
    /// A `class { static { ... } }` block.
    StaticBlock,
    /// A switch statement — never targeted directly; pushes route to the
    /// function parent.
    Switch,
    /// Formal parameters — transparent; `getPatternParent` resolves outside
    /// the enclosing function.
    Params,
    /// A manual collection frame (component prop values, class-field arrows)
    /// that intercepts pushes for local placement.
    Collector,
}

struct VarScope {
    kind: VarScopeKind,
    names: std::vec::Vec<String>,
}

/// One entry of a candidate anchor's `ssrLinkClaim` hole (Babel's
/// `LinkClaimEntry`): the attribute's static value as the string it
/// serializes to, or the function-local temp its attribute hole assigns
/// (`_lv$N`), flagged when that hole is a thunk so the link hole is one too.
enum LinkValue {
    Static(String),
    Temp(String, bool),
}

/// A `textContent`/`innerHTML` attribute redirected into the element's
/// children (Babel's ChildProperties handling in the SSR generate).
struct AttrChildren<'a> {
    span: Span,
    value: Expression<'a>,
    /// `innerHTML` renders raw; `textContent` escapes like a text child.
    do_not_escape: bool,
    /// `textContent` groups with attribute closures; `innerHTML` stays
    /// opaque (Babel's `_groupableTextContent`).
    groupable: bool,
    /// The source attribute carried the `/*@static*/` marker.
    marker_static: bool,
    /// Only the `children` attribute redirect may allocate hydration ids —
    /// it is a real insert on the client. innerHTML/textContent/innerText
    /// are opaque prop writes there, so their holes never take the
    /// `_$scope` id reservation (solidjs/solid#3015).
    can_allocate_ids: bool,
}

impl<'a, 'source> AstSsrTransform<'a, 'source> {
    /// Local for the configured memo wrapper (Babel's `_$${name}` hint).
    pub(crate) fn memo_wrapper_local(&self) -> String {
        format!("_${}", self.memo_wrapper.as_deref().unwrap_or("memo"))
    }

    /// The shared classification authority over this transform's bindings,
    /// source, and configured static marker.
    pub(crate) fn classify(&self) -> Classify<'_> {
        Classify::new(&self.bindings, self.source, &self.static_marker)
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn new(
        allocator: &'a Allocator,
        source: &'source str,
        module_name: &'source str,
        hydratable: bool,
        wrap_conditionals: bool,
        component_names: bool,
        location_base: Option<String>,
        memo_wrapper: Option<String>,
        static_marker: String,
        validate: bool,
        built_ins: std::vec::Vec<String>,
    ) -> Self {
        Self {
            allocator,
            source,
            module_name,
            built_ins,
            built_in_imports: std::vec::Vec::new(),
            hydratable,
            wrap_conditionals,
            component_names,
            location_base,
            memo_wrapper,
            static_marker,
            validate,
            uses_ssr: false,
            uses_create_component: false,
            uses_ssr_hydration_key: false,
            uses_ssr_select: false,
            uses_ssr_in: false,
            uses_ssr_option: false,
            select_index: 0,
            select_state: None,
            uses_escape: false,
            uses_ssr_element: false,
            uses_merge_props: false,
            uses_scope: false,
            uses_memo: false,
            uses_ssr_attribute: false,
            uses_ssr_element_attribute: false,
            uses_ssr_style: false,
            uses_ssr_style_property: false,
            uses_ssr_style_properties: false,
            uses_ssr_class_name: false,
            uses_ssr_group: false,
            uses_ssr_holes: false,
            uses_apply_ref: false,
            uses_ssr_link_claim: false,
            pending_this_capture: None,
            current_this_capture: None,
            function_parent_stack: std::vec::Vec::new(),
            next_function_class_method: false,
            lowered_function_bodies: std::collections::HashSet::new(),
            this_index: 0,
            value_index: 0,
            ref_index: 0,
            group_index: 0,
            hole_index: 0,
            condition_index: 0,
            template_index: 0,
            statement_depth: 0,
            templates: std::vec::Vec::new(),
            skips: std::vec::Vec::new(),
            skip_index: 0,
            link_attrs: std::vec::Vec::new(),
            link_attrs_index: 0,
            link_value_index: 0,
            hoisted_var_names: std::vec::Vec::new(),
            props_sites: None,
            module_capture_iifes: std::collections::HashSet::new(),
            in_class_field: false,
            hoisted_props: std::vec::Vec::new(),
            pending_statements: std::vec::Vec::new(),
            pending_jsx_spans: std::vec::Vec::new(),
            statement_jsx_spans: std::vec::Vec::new(),
            component_child_depth: 0,
            var_scope_stack: std::vec::Vec::new(),
            wont_escape_elements: std::vec::Vec::new(),
            raw_text_spans: std::vec::Vec::new(),
            foreign_raw_text_spans: std::vec::Vec::new(),
            jsx_root_span: None,
            deferring: false,
            iife_callee_addrs: std::vec::Vec::new(),
            bindings: BindingTable::default(),
            error: None,
        }
    }

    pub(crate) fn push_var_scope(&mut self, kind: VarScopeKind) {
        self.var_scope_stack.push(VarScope {
            kind,
            names: std::vec::Vec::new(),
        });
    }

    pub(crate) fn pop_var_scope(&mut self) -> std::vec::Vec<String> {
        self.var_scope_stack
            .pop()
            .map(|scope| scope.names)
            .unwrap_or_default()
    }

    /// Babel's `Scope.push` targeting: pattern scopes (parameter positions)
    /// resolve outside the enclosing function, switch statements target the
    /// function parent, everything else lands in the innermost block-like
    /// scope. Program top is the final fallback.
    fn push_scope_var(&mut self, name: String) {
        let mut index = self.var_scope_stack.len();
        while index > 0 {
            index -= 1;
            match self.var_scope_stack[index].kind {
                // `getPatternParent` skips both the pattern and the function
                // it belongs to; the function's body frame isn't on the stack
                // while its parameters are being visited, so simply continue.
                VarScopeKind::Params => continue,
                // `if (path.isSwitchStatement()) path = (getFunctionParent()
                // || getProgramParent()).path`.
                VarScopeKind::Switch => {
                    while index > 0 {
                        index -= 1;
                        if matches!(
                            self.var_scope_stack[index].kind,
                            VarScopeKind::FunctionBody
                                | VarScopeKind::ArrowExpression
                                | VarScopeKind::Collector
                        ) {
                            self.var_scope_stack[index].names.push(name);
                            return;
                        }
                    }
                    self.hoisted_var_names.push(name);
                    return;
                }
                _ => {
                    self.var_scope_stack[index].names.push(name);
                    return;
                }
            }
        }
        self.hoisted_var_names.push(name);
    }

    /// One combined `var a, b;` statement (Babel's `Scope.push` caches a
    /// single declaration per block and appends declarators to it).
    fn bare_var_declaration(&self, vars: &[String]) -> Option<Statement<'a>> {
        if vars.is_empty() {
            return None;
        }
        let declarators = self.ast().vec_from_iter(vars.iter().map(|name| {
            self.ast().variable_declarator(
                SPAN,
                oxc_ast::ast::VariableDeclarationKind::Var,
                self.ast()
                    .binding_pattern_binding_identifier(SPAN, self.ast().ident(name)),
                None,
                None,
                false,
            )
        }));
        Some(Statement::VariableDeclaration(
            self.ast().alloc_variable_declaration(
                SPAN,
                oxc_ast::ast::VariableDeclarationKind::Var,
                declarators,
                false,
            ),
        ))
    }

    /// Pops the current var scope and unshifts its combined declaration into
    /// the statement list.
    pub(crate) fn attach_var_scope_to_statements(
        &mut self,
        statements: &mut ArenaVec<'a, Statement<'a>>,
    ) {
        let vars = self.pop_var_scope();
        if let Some(declaration) = self.bare_var_declaration(&vars) {
            let mut body = self.ast().vec1(declaration);
            body.extend(statements.drain(..));
            statements.extend(body);
        }
    }

    /// Loops are block parents in Babel's scope model: `Scope.push` on a loop
    /// runs `ensureBlock` and unshifts the `var` declaration into the body,
    /// so a single-statement body gets blockified.
    pub(crate) fn attach_var_scope_to_loop_body(&mut self, body: &mut Statement<'a>) {
        let vars = self.pop_var_scope();
        let Some(declaration) = self.bare_var_declaration(&vars) else {
            return;
        };
        if let Statement::BlockStatement(block) = body {
            let mut statements = self.ast().vec1(declaration);
            statements.extend(block.body.drain(..));
            block.body = statements;
            return;
        }
        let span = body.span();
        let original = std::mem::replace(body, self.ast().statement_empty(span));
        let mut statements = self.ast().vec1(declaration);
        statements.push(original);
        *body = Statement::BlockStatement(self.ast().alloc_block_statement(span, statements));
    }

    /// Attaches collected bare `var` declarations to an arrow function,
    /// converting an expression body into a block (Babel's `scope.push` +
    /// `ensureBlock`).
    pub(crate) fn attach_scope_vars_to_arrow(
        &mut self,
        arrow: &mut oxc_ast::ast::ArrowFunctionExpression<'a>,
        vars: std::vec::Vec<String>,
    ) {
        if vars.is_empty() {
            return;
        }
        // Babel's `Scope.push` fast path: an anonymous function expression
        // that is the callee of its own call (`(() => ...)()`) receives the
        // hoisted uid as a parameter; everything else gets `ensureBlock` plus
        // a `var` declaration unshifted into the body.
        if self
            .iife_callee_addrs
            .contains(&(std::ptr::from_ref(&*arrow) as usize))
        {
            let span = arrow.span;
            for name in &vars {
                arrow.params.items.push(
                    self.ast().formal_parameter(
                        span,
                        self.ast().vec(),
                        self.ast()
                            .binding_pattern_binding_identifier(span, self.ast().ident(name)),
                        None,
                        None,
                        false,
                        None,
                        false,
                        false,
                    ),
                );
            }
            return;
        }
        let Some(declaration) = self.bare_var_declaration(&vars) else {
            return;
        };
        let mut statements = self.ast().vec1(declaration);
        if arrow.is_expression() {
            let expression = arrow
                .get_expression_mut()
                .expect("expression arrow has an expression body");
            let span = expression.span();
            let placeholder = self.ast().expression_null_literal(span);
            let value = std::mem::replace(expression, placeholder);
            statements.push(self.ast().statement_return(span, Some(value)));
            arrow.body = self
                .ast()
                .arrow_function_body_block(self.ast().function_body(
                    span,
                    self.ast().vec(),
                    statements,
                ));
        } else {
            let body = arrow
                .get_function_body_mut()
                .expect("block arrow has a function body");
            statements.extend(body.statements.drain(..));
            body.statements.extend(statements);
        }
    }

    /// The shared attribute preprocessing context (Babel's `willBeSSR`
    /// branches enabled).
    fn attr_planner(&self) -> AttrPlanner<'a, '_> {
        AttrPlanner {
            allocator: self.allocator,
            source: self.source,
            static_marker: &self.static_marker,
            bindings: &self.bindings,
            // SSR has no template-inlined styles pass; the flag only gates
            // dom-generate preprocessing that `is_ssr` skips entirely.
            inline_styles: true,
            skip_xmlns_attribute: false,
            is_ssr: true,
        }
    }

    /// Opts the component props literals in for the hoisted shape
    /// (`hoistProps`, default on); call before `visit_program`.
    pub(crate) fn enable_hoist_props(&mut self) {
        self.props_sites = Some(std::collections::HashSet::new());
    }

    /// Rewrites the marked props literals (ssr/props.rs) after the transform
    /// and before `prepend_helpers`, which places the resulting shapes.
    pub(crate) fn hoist_props(&mut self, program: &mut Program<'a>, dev: bool) {
        let Some(sites) = self.props_sites.take() else {
            return;
        };
        let hoisted = crate::ssr::props::hoist_props(
            self.allocator,
            program,
            &sites,
            &self.module_capture_iifes,
            &self.bindings.taken_names,
            dev,
        );
        self.hoisted_props = hoisted;
    }

    pub(crate) fn prepend_helpers(&mut self, program: &mut Program<'a>) {
        if !self.uses_ssr
            && !self.uses_ssr_hydration_key
            && !self.uses_ssr_select
            && !self.uses_ssr_option
            && !self.uses_escape
            && !self.uses_ssr_element
            && !self.uses_merge_props
            && !self.uses_create_component
            && !self.uses_scope
            && !self.uses_memo
            && !self.uses_apply_ref
            && self.templates.is_empty()
            && self.skips.is_empty()
            && self.link_attrs.is_empty()
            && self.hoisted_var_names.is_empty()
            && self.hoisted_props.is_empty()
            && self.built_in_imports.is_empty()
        {
            return;
        }
        let mut statements = std::vec::Vec::new();
        if self.uses_memo {
            let name = self.memo_wrapper.as_deref().unwrap_or("memo").to_string();
            statements.push(self.import_named(&name, &format!("_${name}")));
        }
        if self.uses_scope {
            statements.push(self.import_named("scope", "_$scope"));
        }
        if self.uses_escape {
            statements.push(self.import_named("escape", "_$escape"));
        }
        if self.uses_ssr {
            statements.push(self.import_named("ssr", "_$ssr"));
        }
        if self.uses_ssr_hydration_key {
            statements.push(self.import_named("ssrHydrationKey", "_$ssrHydrationKey"));
        }
        if self.uses_ssr_select {
            statements.push(self.import_named("ssrSelect", "_$ssrSelect"));
        }
        if self.uses_ssr_in {
            statements.push(self.import_named("ssrIn", "_$ssrIn"));
        }
        if self.uses_ssr_option {
            statements.push(self.import_named("ssrOption", "_$ssrOption"));
        }
        if self.uses_ssr_attribute {
            statements.push(self.import_named("ssrAttribute", "_$ssrAttribute"));
        }
        if self.uses_ssr_class_name {
            statements.push(self.import_named("ssrClassName", "_$ssrClassName"));
        }
        if self.uses_ssr_style {
            statements.push(self.import_named("ssrStyle", "_$ssrStyle"));
        }
        if self.uses_ssr_style_property {
            statements.push(self.import_named("ssrStyleProperty", "_$ssrStyleProperty"));
        }
        if self.uses_ssr_style_properties {
            statements.push(self.import_named("ssrStyleProperties", "_$ssrStyleProperties"));
        }
        if self.uses_ssr_group {
            statements.push(self.import_named("ssrGroup", "_$ssrGroup"));
        }
        if self.uses_ssr_holes {
            statements.push(self.import_named("ssrHoles", "_$ssrHoles"));
        }
        if self.uses_ssr_element {
            statements.push(self.import_named("ssrElement", "_$ssrElement"));
        }
        if self.uses_ssr_element_attribute {
            statements.push(self.import_named("ssrElementAttribute", "_$ssrElementAttribute"));
        }
        if self.uses_merge_props {
            statements.push(self.import_named("mergeProps", "_$mergeProps"));
        }
        if self.uses_create_component {
            statements.push(self.import_named("createComponent", "_$createComponent"));
        }
        if self.uses_apply_ref {
            statements.push(self.import_named("applyRef", "_$applyRef"));
        }
        if self.uses_ssr_link_claim {
            statements.push(self.import_named("ssrLinkClaim", "_$ssrLinkClaim"));
        }
        for built_in in &self.built_in_imports {
            statements.push(self.import_named(built_in, &format!("_${built_in}")));
        }
        // Bare `var _v$N;` hoists for expression-position temp assignments,
        // then the deduped template declarations — matching Babel's
        // program-top layout (one combined `var _ref$, _v$…;` declaration,
        // then `var _tmpl$ = …`).
        let hoisted = std::mem::take(&mut self.hoisted_var_names);
        if let Some(declaration) = self.bare_var_declaration(&hoisted) {
            statements.push(declaration);
        }
        for (parts, name) in std::mem::take(&mut self.templates) {
            // Single-part templates register as plain strings, multi-part as
            // arrays (Babel's `createTemplate` for SSR).
            let init = if parts.len() == 1 {
                self.ast()
                    .expression_string_literal(SPAN, self.ast().str(&parts[0]), None)
            } else {
                self.template_array_expression(SPAN, &parts)
            };
            statements.push(variable_statement(
                self.allocator,
                SPAN,
                oxc_ast::ast::VariableDeclarationKind::Var,
                &name,
                init,
            ));
        }
        // Static anchors' link-attributes objects right after the templates
        // (Babel's `appendLinkAttrs`): `var _lk$N = { href: "/about" };`.
        for (entries, name) in std::mem::take(&mut self.link_attrs) {
            let init = self.link_attrs_object(SPAN, &entries);
            statements.push(variable_statement(
                self.allocator,
                SPAN,
                oxc_ast::ast::VariableDeclarationKind::Var,
                &name,
                init,
            ));
        }
        // Spread-element skip predicates after the templates (Babel's
        // `appendSkips`): `var _sk$N = k => k === "a" || k === "b";`.
        for (keys, name) in std::mem::take(&mut self.skips) {
            let init = self.skip_predicate(&keys);
            statements.push(variable_statement(
                self.allocator,
                SPAN,
                oxc_ast::ast::VariableDeclarationKind::Var,
                &name,
                init,
            ));
        }
        // SSR hoisted props shapes after the templates they reference (Babel
        // unshifts them right after its templates).
        statements.extend(std::mem::take(&mut self.hoisted_props));
        statements.extend(program.body.drain(..));
        let mut body = ArenaVec::new_in(&self.allocator);
        body.extend(statements);
        program.body = body;
    }

    fn template_array_expression(&self, span: Span, parts: &[String]) -> Expression<'a> {
        self.ast().expression_array(
            span,
            self.ast().vec_from_iter(parts.iter().map(|part| {
                oxc_ast::ast::ArrayExpressionElement::StringLiteral(
                    self.ast()
                        .alloc_string_literal(span, self.ast().str(part), None),
                )
            })),
        )
    }

    /// Registers a multi-part template in the program-level table, deduping
    /// by content, and returns the `_tmpl$N` local (Babel's `templates`
    /// program-scope data).
    fn register_template(&mut self, parts: &[String]) -> String {
        let parts = crate::shared::utils::ascii_template_parts(parts);
        self.register_template_parts(parts)
    }

    /// `register_template` for a spread raw-text element's child, left as written.
    fn register_raw_template(&mut self, parts: &[String]) -> String {
        self.register_template_parts(std::borrow::Cow::Borrowed(parts))
    }

    fn register_template_parts(&mut self, parts: std::borrow::Cow<'_, [String]>) -> String {
        if let Some((_, name)) = self
            .templates
            .iter()
            .find(|(existing, _)| existing[..] == parts[..])
        {
            return name.clone();
        }
        let name =
            crate::shared::utils::next_unique_template_id(&mut self.template_index, &self.bindings);
        self.templates.push((parts.into_owned(), name.clone()));
        name
    }

    /// Registers the skip predicate of an `ssrElement` call whose static tail
    /// attributes were baked into its attribute string, deduped by key set,
    /// and returns the `_sk$N` local (Babel's `registerSkip`).
    fn register_skip(&mut self, keys: &[String]) -> String {
        if let Some((_, name)) = self.skips.iter().find(|(existing, _)| existing == keys) {
            return name.clone();
        }
        let name =
            crate::shared::utils::next_unique_local("_sk", &mut self.skip_index, &self.bindings);
        self.skips.push((keys.to_vec(), name.clone()));
        name
    }

    /// Registers the link-attributes object of a static anchor's
    /// `ssrLinkClaim` hole, deduped by entries, and returns the `_lk$N` local
    /// (Babel's `registerLinkAttrs`).
    fn register_link_attrs(&mut self, entries: &[(String, String)]) -> String {
        if let Some((_, name)) = self
            .link_attrs
            .iter()
            .find(|(existing, _)| existing == entries)
        {
            return name.clone();
        }
        let name = crate::shared::utils::next_unique_local(
            "_lk",
            &mut self.link_attrs_index,
            &self.bindings,
        );
        self.link_attrs.push((entries.to_vec(), name.clone()));
        name
    }

    /// `{ href: "/about", rel: "noopener" }` over a static anchor's entries.
    fn link_attrs_object(&self, span: Span, entries: &[(String, String)]) -> Expression<'a> {
        let mut properties = self.ast().vec();
        for (name, value) in entries {
            let literal = self
                .ast()
                .expression_string_literal(span, self.ast().str(value), None);
            properties.push(self.object_property(span, name, literal));
        }
        self.ast().expression_object(span, properties)
    }

    fn next_link_value_id(&mut self) -> String {
        crate::shared::utils::next_unique_local("_lv", &mut self.link_value_index, &self.bindings)
    }

    /// `k => k === "a" || k === "b"` over the baked keys.
    fn skip_predicate(&self, keys: &[String]) -> Expression<'a> {
        let ast = self.ast();
        let k = |ast: &AstBuilder<'a>| ast.expression_identifier(SPAN, ast.ident("k"));
        let mut test = ast.expression_binary(
            SPAN,
            k(&ast),
            oxc_ast::ast::BinaryOperator::StrictEquality,
            ast.expression_string_literal(SPAN, ast.str(&keys[0]), None),
        );
        for key in &keys[1..] {
            let right = ast.expression_binary(
                SPAN,
                k(&ast),
                oxc_ast::ast::BinaryOperator::StrictEquality,
                ast.expression_string_literal(SPAN, ast.str(key), None),
            );
            test = ast.expression_logical(SPAN, test, oxc_ast::ast::LogicalOperator::Or, right);
        }
        let param = ast.formal_parameter(
            SPAN,
            ast.vec(),
            ast.binding_pattern_binding_identifier(SPAN, ast.ident("k")),
            None,
            None,
            false,
            None,
            false,
            false,
        );
        let params = ast.formal_parameters(
            SPAN,
            oxc_ast::ast::FormalParameterKind::ArrowFormalParameters,
            ast.vec1(param),
            None,
        );
        let body = ast.function_body(
            SPAN,
            ast.vec(),
            ast.vec1(ast.statement_expression(SPAN, test)),
        );
        ast.expression_arrow_function(SPAN, true, false, None, params, None, body)
    }

    /// Babel's `getStaticExpression` (`path.evaluate()`): resolves constant
    /// string/number bindings collected while walking statements.
    fn static_jsx_expression_value(&self, expression: &JSXExpression<'_>) -> Option<String> {
        crate::shared::utils::static_jsx_expression(expression, Some(&self.bindings))
            .map(crate::shared::utils::StaticValue::into_template_value)
    }

    fn next_value_id(&mut self) -> String {
        crate::shared::utils::next_unique_local("_v", &mut self.value_index, &self.bindings)
    }

    fn next_ref_id(&mut self) -> String {
        crate::shared::utils::next_unique_local("_ref", &mut self.ref_index, &self.bindings)
    }

    fn next_group_id(&mut self) -> String {
        crate::shared::utils::next_unique_local("_g", &mut self.group_index, &self.bindings)
    }

    /// Babel's `hoistExpression`: every dynamic hole gets a `_v$N` temp for
    /// call-site IC stability. `group` marks it groupable; `post` routes it
    /// to the post bucket (stateful attrs evaluate last, never group).
    fn hoist_expression(
        &mut self,
        template: &mut SsrTemplate<'a>,
        span: Span,
        value: Expression<'a>,
        group: bool,
        post: bool,
    ) -> Expression<'a> {
        let name = self.next_value_id();
        if post {
            template.post_declarations.push((name.clone(), value));
        } else {
            template.declarations.push(Some((name.clone(), value)));
            if group {
                template.groupable.push(name.clone());
            }
        }
        self.ast()
            .expression_identifier(span, self.ast().ident(&name))
    }

    pub(crate) fn lower_element(&mut self, element: &JSXElement<'a>) -> Result<Expression<'a>> {
        self.lower_element_impl(element, true)
    }

    fn lower_element_impl(
        &mut self,
        element: &JSXElement<'a>,
        top_level: bool,
    ) -> Result<Expression<'a>> {
        if is_component_name(&element.opening_element.name) {
            return self.lower_component(element);
        }
        if element
            .opening_element
            .attributes
            .iter()
            .any(|attr| matches!(attr, JSXAttributeItem::SpreadAttribute(_)))
        {
            return self.lower_spread_element(element, top_level);
        }
        let mut template = self.ssr_template(element, top_level)?;
        // Grouping runs once at the top-level element so contiguous closures
        // across nested elements can collapse into a single grouped function.
        if top_level {
            self.merge_deferred_holes(&mut template);
            if template.scoped_holes.is_none() {
                self.group_attribute_closures(&mut template);
            }
        }
        self.finalize_template(element, template)
    }

    /// Emits the `ssr(...)` call for a lowered template root and flushes its
    /// hoisted declarations — before the enclosing statement when the JSX
    /// sits in statement position, or as program-hoisted bare vars plus a
    /// comma sequence otherwise (Babel's `createTemplate` for SSR).
    fn finalize_template(
        &mut self,
        element: &JSXElement<'a>,
        template: SsrTemplate<'a>,
    ) -> Result<Expression<'a>> {
        let span = element.span;
        let wont_escape = self
            .wont_escape_elements
            .contains(&(element as *const JSXElement<'a>));
        // The DOM `validate` pass (#3099) over the SSR markup, so templates
        // that only ever compile for the server (server components) are
        // checked too. Content holes are opaque — under an `<html>` root one
        // may render the `<head>`/`<body>`, so those shells are skipped.
        if self.validate {
            let (mut html, content_holes) = template.validation_markup();
            // Like the DOM compile, a template rooted at an SVG/MathML element
            // (`<g>`, `<image>`, …) is parsed under its owner tag: it renders
            // inside an `<svg>`/`<math>` of an enclosing template (#4241).
            if let Some(wrapper) = element_name(&element.opening_element.name)
                .ok()
                .and_then(|tag_name| crate::dom::element::xml_wrapper_tag(element, &tag_name))
            {
                html = format!("<{wrapper}>{html}</{wrapper}>");
            }
            let shell_with_holes = content_holes && html.starts_with("<html>");
            if let Some(result) = (!shell_with_holes)
                .then(|| crate::shared::validate::is_invalid_markup(&html))
                .flatten()
            {
                let (line, column) = crate::dom::template::line_and_column(self.source, span.start);
                return Err(Error::transform(format!(
                    "The HTML provided is malformed and will yield unexpected output when evaluated by a browser. ({line}:{column})\n\
                     User HTML:\n {}\n\
                     Browser HTML:\n {}\n\
                     Original HTML:\n {}",
                    result.html, result.browser, html
                )));
            }
        }
        let template_local = if self.raw_text_spans.contains(&element.span) {
            self.register_raw_template(&template.parts)
        } else {
            self.register_template(&template.parts)
        };
        // A pass-through element (already inside `_$escape`) with a static
        // template needs no `ssr()` wrapper — the raw HTML template reference
        // suffices (Babel returns the `_tmpl$` id directly).
        if wont_escape && template.parts.len() == 1 {
            return Ok(self
                .ast()
                .expression_identifier(span, self.ast().ident(&template_local)));
        }
        let ssr_call = if let Some(scopes) = template.scoped_holes {
            self.uses_ssr_holes = true;
            let mut args = vec![
                self.ast()
                    .expression_identifier(span, self.ast().ident(&template_local)),
                self.ast().expression_numeric_literal(
                    SPAN,
                    f64::from(scopes),
                    None,
                    oxc_ast::ast::NumberBase::Decimal,
                ),
            ];
            args.extend(template.values);
            self.helper_call(span, "_$ssrHoles", args)
        } else {
            self.uses_ssr = true;
            self.ssr_call(span, &template_local, template.parts.len(), template.values)
        };
        let declarations: std::vec::Vec<(String, Expression<'a>)> = template
            .declarations
            .into_iter()
            .flatten()
            .chain(template.post_declarations)
            .collect();
        if declarations.is_empty() {
            return Ok(ssr_call);
        }

        if self.component_child_depth == 0 && self.statement_jsx_spans.contains(&element.span) {
            // Statement position: one combined `var _v$ = init1, _v$2 = …;`
            // declaration before the parent statement (Babel's
            // `insertBefore` in `ssr/template.ts`).
            let declarators =
                self.ast()
                    .vec_from_iter(declarations.into_iter().map(|(name, init)| {
                        self.ast().variable_declarator(
                            span,
                            oxc_ast::ast::VariableDeclarationKind::Var,
                            self.ast()
                                .binding_pattern_binding_identifier(span, self.ast().ident(&name)),
                            None,
                            Some(init),
                            false,
                        )
                    }));
            self.pending_jsx_spans.push(element.span);
            self.pending_statements.push(Statement::VariableDeclaration(
                self.ast().alloc_variable_declaration(
                    span,
                    oxc_ast::ast::VariableDeclarationKind::Var,
                    declarators,
                    false,
                ),
            ));
            return Ok(ssr_call);
        }

        // Expression position: hoist bare `var` declarations to the scope
        // Babel's `Scope.push` would target and assign inline so side effects
        // fire only when the surrounding control flow selects this branch.
        let mut expressions = self.ast().vec();
        for (name, init) in declarations {
            self.push_scope_var(name.clone());
            let target = oxc_ast::ast::AssignmentTarget::AssignmentTargetIdentifier(
                self.ast()
                    .alloc_identifier_reference(span, self.ast().ident(&name)),
            );
            expressions.push(self.ast().expression_assignment(
                span,
                oxc_ast::ast::AssignmentOperator::Assign,
                target,
                init,
            ));
        }
        expressions.push(ssr_call);
        Ok(self.ast().expression_sequence(span, expressions))
    }

    /// Babel's `groupAttributeClosures`: coalesce contiguous runs of >=2
    /// groupable template values into `_$ssrGroup(() => [...bodies], N)`,
    /// repeated N times in the value list.
    fn group_attribute_closures(&mut self, template: &mut SsrTemplate<'a>) {
        if template.groupable.len() < 2 {
            return;
        }
        struct GroupRun {
            start: usize,
            end: usize,
            ids: std::vec::Vec<String>,
        }
        let is_groupable = |value: &Expression<'a>, groupable: &[String]| -> Option<String> {
            if let Expression::Identifier(identifier) = value
                && groupable
                    .iter()
                    .any(|name| name == identifier.name.as_str())
            {
                return Some(identifier.name.to_string());
            }
            None
        };
        let mut runs: std::vec::Vec<GroupRun> = std::vec::Vec::new();
        let mut run_start: Option<usize> = None;
        let mut run_ids: std::vec::Vec<String> = std::vec::Vec::new();
        for index in 0..=template.values.len() {
            let id = template
                .values
                .get(index)
                .and_then(|value| is_groupable(value, &template.groupable));
            match id {
                Some(id) => {
                    if run_start.is_none() {
                        run_start = Some(index);
                        run_ids = std::vec::Vec::new();
                    }
                    run_ids.push(id);
                }
                None => {
                    if let Some(start) = run_start.take() {
                        if run_ids.len() >= 2 {
                            runs.push(GroupRun {
                                start,
                                end: index,
                                ids: std::mem::take(&mut run_ids),
                            });
                        } else {
                            run_ids.clear();
                        }
                    }
                }
            }
        }
        if runs.is_empty() {
            return;
        }

        // Reverse so splices for earlier runs don't shift later indices.
        for run in runs.into_iter().rev() {
            let mut bodies = self.ast().vec();
            let mut first_slot: Option<usize> = None;
            for (position, id) in run.ids.iter().enumerate() {
                let Some(slot) = template.declarations.iter().position(|declaration| {
                    declaration.as_ref().is_some_and(|(name, _)| name == id)
                }) else {
                    continue;
                };
                let (_, init) = template.declarations[slot]
                    .take()
                    .expect("declaration slot exists after position check");
                // Arrow with a single-return body inlines its body; anything
                // else (identifiers, escape calls, …) drops in as-is — the
                // runtime's type dispatch handles both fn and value slots.
                let body = self.unwrap_expression_arrow(init);
                bodies.push(expression_to_array_element(body));
                if position == 0 {
                    first_slot = Some(slot);
                }
            }
            let Some(first_slot) = first_slot else {
                continue;
            };
            let group_id = self.next_group_id();
            self.uses_ssr_group = true;
            let count = bodies.len();
            let body_array = self.ast().expression_array(SPAN, bodies);
            let group_arrow = arrow_return_expression(self.allocator, SPAN, body_array);
            let group_init = self.call_expression(
                SPAN,
                self.ast()
                    .expression_identifier(SPAN, self.ast().ident("_$ssrGroup")),
                vec![
                    group_arrow,
                    self.ast().expression_numeric_literal(
                        SPAN,
                        count as f64,
                        None,
                        oxc_ast::ast::NumberBase::Decimal,
                    ),
                ],
            );
            template.declarations[first_slot] = Some((group_id.clone(), group_init));

            let replacements: std::vec::Vec<Expression<'a>> = (0..run.ids.len())
                .map(|_| {
                    self.ast()
                        .expression_identifier(SPAN, self.ast().ident(&group_id))
                })
                .collect();
            template.values.splice(run.start..run.end, replacements);
        }
    }

    /// When the hydration key is the only value evaluated in argument position,
    /// turns the remaining closures into one `_i$ => _i$ === 0 ? … : …` for
    /// `_$ssrHoles`. Any other value could run code before the holes, or take a
    /// hydration id between them, so those templates keep `_$ssr`.
    fn merge_deferred_holes(&mut self, template: &mut SsrTemplate<'a>) {
        let count = template.values.len();
        // One bit per hole after the key.
        if !self.hydratable
            || !(2..=32).contains(&count)
            || !template.post_declarations.is_empty()
            || template.grouped_claim
            || template.declarations.iter().flatten().count() != count
        {
            return;
        }
        let mut slots = std::vec::Vec::with_capacity(count);
        let mut scopes = 0u32;
        for (index, value) in template.values.iter().enumerate() {
            let Expression::Identifier(identifier) = value else {
                return;
            };
            let Some(slot) = template.declarations.iter().position(|declaration| {
                declaration
                    .as_ref()
                    .is_some_and(|(name, _)| name == identifier.name.as_str())
            }) else {
                return;
            };
            let (_, init) = template.declarations[slot]
                .as_ref()
                .expect("declaration slot exists after position check");
            if index == 0 {
                if helper_call_argument(init, "_$ssrHydrationKey").is_none() {
                    return;
                }
            } else if is_return_thunk(init) {
                // An attribute hole.
            } else if let Some(Some(argument)) = helper_call_argument(init, "_$scope")
                && is_return_thunk(argument)
            {
                scopes |= 1 << (index - 1);
            } else {
                return;
            }
            slots.push(slot);
        }
        if scopes == 0 {
            return;
        }
        let hole_slot = slots[1];
        let hole_name = template.declarations[hole_slot]
            .as_ref()
            .expect("declaration slots are distinct")
            .0
            .clone();
        let index_local =
            crate::shared::utils::next_unique_local("_i", &mut self.hole_index, &self.bindings);
        let mut body: Option<Expression<'a>> = None;
        for (hole, slot) in slots.into_iter().enumerate().skip(1).rev() {
            let (_, init) = template.declarations[slot]
                .take()
                .expect("declaration slots are distinct");
            let thunk = match init {
                Expression::CallExpression(call) => call
                    .unbox()
                    .arguments
                    .into_iter()
                    .next()
                    .expect("checked above")
                    .into_expression(),
                init => init,
            };
            let value = self.unwrap_expression_arrow(thunk);
            body = Some(match body {
                None => value,
                Some(rest) => {
                    let test = self.ast().expression_binary(
                        SPAN,
                        self.ast()
                            .expression_identifier(SPAN, self.ast().ident(&index_local)),
                        oxc_ast::ast::BinaryOperator::StrictEquality,
                        self.ast().expression_numeric_literal(
                            SPAN,
                            (hole - 1) as f64,
                            None,
                            oxc_ast::ast::NumberBase::Decimal,
                        ),
                    );
                    self.ast().expression_conditional(SPAN, test, value, rest)
                }
            });
        }
        let Expression::ArrowFunctionExpression(mut arrow) = arrow_return_expression(
            self.allocator,
            SPAN,
            body.expect("at least one hole follows the key"),
        ) else {
            unreachable!("arrow_return_expression builds an arrow");
        };
        arrow.params.items.push(
            self.ast().formal_parameter(
                SPAN,
                self.ast().vec(),
                self.ast()
                    .binding_pattern_binding_identifier(SPAN, self.ast().ident(&index_local)),
                None,
                None,
                false,
                None,
                false,
                false,
            ),
        );
        template.declarations[hole_slot] =
            Some((hole_name, Expression::ArrowFunctionExpression(arrow)));
        template.values.truncate(2);
        template.scoped_holes = Some(scopes);
    }

    /// Every props literal a component call (or a spread element's source
    /// objects) emits carries a span the hoisted-shape pass (ssr/props.rs)
    /// finds it by once every body is final.
    fn note_props_site(&mut self, span: Span) {
        if let Some(sites) = &mut self.props_sites {
            sites.insert(span.start);
        }
    }

    fn lower_component(&mut self, element: &JSXElement<'a>) -> Result<Expression<'a>> {
        let root_tag = self.jsx_root_span == Some(element.span);
        self.note_props_site(element.span);
        let component = component_callee_expression(self, &element.opening_element.name, root_tag)?;
        let mut prop_objects = std::vec::Vec::new();
        let mut running_props = std::vec::Vec::new();
        let mut force_merge_props = false;
        // Ref-protocol `var _ref$ = call();` statements — Babel pushes these
        // to `exprs` and wraps the component call in an IIFE at the end.
        let mut component_setup = std::vec::Vec::new();

        for attr in &element.opening_element.attributes {
            let attr = match attr {
                JSXAttributeItem::Attribute(attr) => attr,
                JSXAttributeItem::SpreadAttribute(spread) => {
                    flush_component_props(
                        self,
                        &mut running_props,
                        &mut prop_objects,
                        element.span,
                    );
                    let spread = component_spread_expression(self, &spread.argument, spread.span);
                    force_merge_props = force_merge_props || spread.force_merge;
                    prop_objects.push(spread.value);
                    continue;
                }
            };
            // Namespaced attributes pass through as literal `ns:name` prop
            // keys (Babel's `convertJSXIdentifier` string form).
            let name = match &attr.name {
                oxc_ast::ast::JSXAttributeName::Identifier(name) => name.name.to_string(),
                oxc_ast::ast::JSXAttributeName::NamespacedName(name) => {
                    format!("{}:{}", name.namespace.name, name.name.name)
                }
            };
            // The component ref protocol only applies to expression-container
            // values (Babel's `isJSXExpressionContainer` gate).
            if name == "ref"
                && let Some(JSXAttributeValue::ExpressionContainer(container)) = &attr.value
                && container.expression.as_expression().is_some()
            {
                let value = self.transform_component_expression(&container.expression);
                if let Some(prop) = crate::shared::refs::component_ref_property(
                    self,
                    attr.span,
                    value,
                    &mut component_setup,
                ) {
                    running_props.push(prop);
                }
                continue;
            }
            let (value, needs_getter, setup) = match &attr.value {
                None => (
                    self.ast().expression_boolean_literal(attr.span, true),
                    false,
                    std::vec::Vec::new(),
                ),
                Some(JSXAttributeValue::StringLiteral(value)) => {
                    let value = decode_jsx_attribute_entities(&value.value);
                    (
                        self.ast().expression_string_literal(
                            attr.span,
                            self.ast().str(&value),
                            None,
                        ),
                        false,
                        std::vec::Vec::new(),
                    )
                }
                Some(JSXAttributeValue::ExpressionContainer(container)) => {
                    let needs_getter = self.component_prop_requires_getter(&name, container);
                    if needs_getter {
                        // Babel leaves the raw expression in the generated
                        // getter and transforms it there on re-traversal: a
                        // root JSX value behaves like `return <jsx/>` (its
                        // `var _v$ = init;` declarations become getter setup
                        // statements) and nested JSX hoists bare vars to the
                        // getter scope.
                        let root_jsx_span = match &container.expression {
                            JSXExpression::JSXElement(element) => Some(element.span),
                            _ => None,
                        };
                        if let Some(span) = root_jsx_span {
                            self.statement_jsx_spans.push(span);
                        }
                        self.push_var_scope(VarScopeKind::Collector);
                        let pending_before = self.pending_statements.len();
                        let mut value = self.transform_component_expression(&container.expression);
                        // Condition memo parity with the dom generate: the
                        // server sync memo allocates an owner id just like the
                        // client's, so skipping the wrap here drifts every
                        // hydration id the prop's branch content allocates
                        // (#2959, component flavor — mirrors Babel
                        // shared/component.ts).
                        if self.wrap_conditionals && is_condition_shape(&value) {
                            let span = value.span();
                            value = transform_condition_inline(self, span, value);
                        }
                        let bare_vars = self.pop_var_scope();
                        let mut setup: std::vec::Vec<Statement<'a>> =
                            self.bare_var_declaration(&bare_vars).into_iter().collect();
                        setup.extend(self.pending_statements.split_off(pending_before));
                        self.pending_jsx_spans.truncate(pending_before);
                        if root_jsx_span.is_some() {
                            self.statement_jsx_spans.pop();
                        }
                        (value, true, setup)
                    } else {
                        (
                            self.transform_component_expression(&container.expression),
                            false,
                            std::vec::Vec::new(),
                        )
                    }
                }
                Some(JSXAttributeValue::Element(_) | JSXAttributeValue::Fragment(_)) => {
                    return Err(Error::from_reason(
                        "SSR component JSX attribute values are not implemented yet",
                    ));
                }
            };
            if needs_getter {
                // Babel inlines a zero-arg arrow IIFE value's body straight
                // into the getter (`when={(() => {...})()}` →
                // `get when() {...}`).
                match zero_arg_iife_statements(self.allocator, attr.span, value) {
                    Ok(statements) => {
                        let mut all = self.ast().vec();
                        all.extend(setup);
                        all.extend(statements);
                        running_props.push(
                            crate::shared::ast::object_getter_property_with_statements(
                                self.allocator,
                                attr.span,
                                &name,
                                all,
                            ),
                        );
                    }
                    Err(value) if !setup.is_empty() => {
                        running_props.push(crate::shared::ast::object_getter_property_with_setup(
                            self.allocator,
                            attr.span,
                            &name,
                            setup,
                            value,
                        ));
                    }
                    Err(value) => {
                        running_props.push(component_property(self, attr.span, &name, value, true));
                    }
                }
            } else {
                running_props.push(component_property(
                    self,
                    attr.span,
                    &name,
                    value,
                    needs_getter,
                ));
            }
        }

        if let Some((children, dynamic, coverage_pragma_span)) =
            self.component_children_expression(element.span.start, &element.children)?
        {
            if dynamic {
                // Babel's getter-body inlining for dynamic children: unwrap a
                // `memo(fn)` call to `fn.body`, a plain function to its body,
                // otherwise `return value`.
                let statements =
                    component_children_getter_statements(self.allocator, element.span, children);
                running_props.push(crate::shared::ast::object_getter_property_with_statements(
                    self.allocator,
                    coverage_pragma_span.unwrap_or(element.span),
                    "children",
                    statements,
                ));
            } else {
                running_props.push(object_property(
                    self.allocator,
                    element.span,
                    "children",
                    children,
                ));
            }
        }

        flush_component_props(self, &mut running_props, &mut prop_objects, element.span);
        let props = component_props_expression(self, element.span, prop_objects, force_merge_props);
        // Babel: SSR inlines `createComponent(Comp, props)` to `Comp(props)`
        // (the prod server wrapper is that call), except under
        // `sourceNames.components`, where the wrapper carries the label:
        // `_$createComponent(Comp, props, "Comp")`.
        let call = if self.component_names {
            self.uses_create_component = true;
            let name = crate::shared::component::jsx_tag_name(
                &|span| self.source.get(span.start as usize..span.end as usize) == Some("this"),
                &element.opening_element.name,
            );
            let label =
                self.ast()
                    .expression_string_literal(element.span, self.ast().str(&name), None);
            let mut args = vec![component, props, label];
            // `sourceNames.locations`: the position of the opening element
            // (`<Comp`) as the fourth argument, like the DOM generate.
            if let Some(location) = self.location_base.as_deref().map(|base| {
                crate::shared::location::source_location(
                    base,
                    self.source,
                    element.opening_element.span.start,
                )
            }) {
                args.push(self.ast().expression_string_literal(
                    element.span,
                    self.ast().str(&location),
                    None,
                ));
            }
            self.call_identifier(element.span, "_$createComponent", args)
        } else {
            self.call_expression(element.span, component, vec![props])
        };
        if component_setup.is_empty() {
            return Ok(call);
        }
        // Babel: `exprs.length > 1` → `(() => { var _ref$ = …; return Comp(props); })()`.
        let mut statements = self.ast().vec();
        statements.extend(component_setup);
        statements.push(self.ast().statement_return(element.span, Some(call)));
        let iife = arrow_iife(self.allocator, element.span, statements);
        Ok(self.call_expression(element.span, iife, std::vec::Vec::new()))
    }

    /// Babel's `transformComponentChildren` (SSR): returns the transformed
    /// children value plus whether it is dynamic (getter-hosted).
    fn component_children_expression(
        &mut self,
        element_start: u32,
        children: &[JSXChild<'a>],
    ) -> Result<Option<(Expression<'a>, bool, Option<Span>)>> {
        let coverage_pragma_span = coverage_pragma_span_for(element_start, children, self.source);
        // `filterChildren`: drop empty expression containers and JSXText whose
        // raw starts with a newline and contains only whitespace.
        let filtered: std::vec::Vec<&JSXChild<'a>> = children
            .iter()
            .filter(|child| match child {
                JSXChild::ExpressionContainer(container) => {
                    !matches!(container.expression, JSXExpression::EmptyExpression(_))
                }
                JSXChild::Text(text) => !jsx_text_is_filtered(&text.value),
                _ => true,
            })
            .collect();
        if filtered.is_empty() {
            return Ok(None);
        }
        // Babel passes `filteredChildren.length > 1` as the per-child
        // createTemplate `wrap` flag — whitespace-only text children that
        // survive `filterChildren` still count toward it.
        let wrap = filtered.len() > 1;

        struct ChildValue<'a> {
            value: Expression<'a>,
            dynamic: bool,
            /// Source node was a container/spread/text (Babel keeps those
            /// as-is when single; elements/fragments force a thunk).
            expression_source: bool,
        }
        let mut values: std::vec::Vec<ChildValue<'a>> = std::vec::Vec::new();
        for child in &filtered {
            match child {
                JSXChild::Text(text) => {
                    let span = text.span;
                    let value = decode_html_entities(&trim_jsx_text(&text.value));
                    if !value.is_empty() {
                        values.push(ChildValue {
                            value: self.ast().expression_string_literal(
                                span,
                                self.ast().str(&value),
                                None,
                            ),
                            dynamic: false,
                            expression_source: true,
                        });
                    }
                }
                JSXChild::Element(element) => {
                    self.component_child_depth += 1;
                    let value = self.lower_element(element);
                    self.component_child_depth -= 1;
                    values.push(ChildValue {
                        value: value?,
                        dynamic: false,
                        expression_source: false,
                    });
                }
                JSXChild::Fragment(fragment) => {
                    self.component_child_depth += 1;
                    let value = self.lower_fragment(fragment);
                    self.component_child_depth -= 1;
                    values.push(ChildValue {
                        value: value?,
                        dynamic: false,
                        expression_source: false,
                    });
                }
                JSXChild::ExpressionContainer(container) => {
                    let dynamic = container.expression.as_expression().is_some_and(|raw| {
                        self.classify()
                            .is_dynamic(Some(container.span.start), raw, true)
                    });
                    if !dynamic {
                        values.push(ChildValue {
                            value: self.transform_component_expression(&container.expression),
                            dynamic: false,
                            expression_source: true,
                        });
                        continue;
                    }
                    let expression =
                        jsx_expression_to_expression(&container.expression, self.allocator);
                    // Component children never use the zero-arg call unwrap
                    // (Babel's `!info.componentChild` gate); conditionals
                    // inline their memos (`transformCondition(..., true)`).
                    let inner = if self.wrap_conditionals && is_condition_shape(&expression) {
                        transform_condition_inline(self, container.span, expression)
                    } else {
                        expression
                    };
                    // Component children are values, not HTML: the callee's
                    // own insert/SSR sites escape (a hole's `_$escape` covers
                    // strings, array items and what a function yields). Mixed
                    // children (`wrap`) take the fragment path — a bare
                    // `_$memo(() => ...)` for hydration-id alignment, never
                    // an escape: that double-escaped through
                    // `<Comp>{props.children}</Comp>`.
                    // memoWrapper: false + multiple children: Babel's
                    // `transformComponentChildren` strips the thunk down to
                    // its body before createTemplate sees it.
                    let value = if wrap && self.memo_wrapper.is_none() {
                        inner
                    } else {
                        let thunk = self.arrow_return_expression(container.span, inner);
                        if wrap {
                            self.memo_wrap_fragment_child(container.span, thunk)
                        } else {
                            thunk
                        }
                    };
                    values.push(ChildValue {
                        value,
                        dynamic: true,
                        expression_source: true,
                    });
                }
                JSXChild::Spread(spread) => {
                    let expression = spread.expression.clone_in(self.allocator);
                    let dynamic = self.classify().is_dynamic(None, &expression, false);
                    if !dynamic {
                        values.push(ChildValue {
                            value: expression,
                            dynamic: false,
                            expression_source: true,
                        });
                        continue;
                    }
                    let value = if wrap && self.memo_wrapper.is_none() {
                        expression
                    } else {
                        let thunk = self.arrow_return_expression(spread.span, expression);
                        if wrap {
                            self.memo_wrap_fragment_child(spread.span, thunk)
                        } else {
                            thunk
                        }
                    };
                    values.push(ChildValue {
                        value,
                        dynamic: true,
                        expression_source: true,
                    });
                }
            }
        }

        Ok(match values.len() {
            0 => None,
            1 => {
                let child = values.pop().expect("component child exists");
                if child.expression_source {
                    Some((child.value, child.dynamic, coverage_pragma_span))
                } else {
                    // Elements/fragments force a thunk (Babel's single-child
                    // branch in `transformComponentChildren`): a zero-arg
                    // IIFE unwraps to its callee, anything else — including
                    // `memo(...)` calls from fragment children — arrow-wraps
                    // so the getter returns it as-is instead of unwrapping
                    // the memo.
                    let span = child.value.span();
                    let (value, setup) =
                        crate::shared::ast::split_zero_arg_iife(self.allocator, child.value);
                    let mut statements = self.ast().vec();
                    statements.extend(setup);
                    statements.push(self.ast().statement_return(span, Some(value)));
                    Some((
                        arrow_iife(self.allocator, span, statements),
                        true,
                        coverage_pragma_span,
                    ))
                }
            }
            _ => {
                let span = children
                    .first()
                    .map_or_else(|| Span::new(0, 0), |child| child.span());
                let elements = values
                    .into_iter()
                    .map(|child| expression_to_array_element(child.value));
                Some((
                    self.ast()
                        .expression_array(span, self.ast().vec_from_iter(elements)),
                    true,
                    coverage_pragma_span,
                ))
            }
        })
    }

    fn transform_component_expression(&mut self, expression: &JSXExpression<'a>) -> Expression<'a> {
        // JSX inside the value stays raw: Babel builds prop getters around
        // the untransformed expression and its outer traversal lowers the
        // JSX later, hoisting temp vars into the enclosing closure. `this`
        // was already rewritten by the root-level `transformThis` pass.
        jsx_expression_to_expression(expression, self.allocator)
    }

    fn component_prop_requires_getter(
        &self,
        name: &str,
        container: &oxc_ast::ast::JSXExpressionContainer<'_>,
    ) -> bool {
        if name == "ref" {
            return false;
        }
        // Babel gates component-prop getters on
        // `isDynamic(value, { checkMember: true, checkTags: true })` —
        // marker comments and namespace-import members short-circuit inside
        // the shared predicate.
        container.expression.as_expression().is_some_and(|expr| {
            self.classify()
                .is_dynamic(Some(container.span.start), expr, true)
        })
    }

    fn lower_spread_element(
        &mut self,
        element: &JSXElement<'a>,
        top_level: bool,
    ) -> Result<Expression<'a>> {
        let tag_name = element_name(&element.opening_element.name)?;
        crate::shared::removed::check_removed_attributes(self.source, element, &tag_name)?;
        self.uses_ssr_element = true;
        let do_not_escape = (tag_name == "script" || tag_name == "style")
            && !self.foreign_raw_text_spans.contains(&element.span);
        let (props, tail) = self.spread_props(
            &tag_name,
            &element.opening_element.attributes,
            !element.children.is_empty(),
            element.span,
        )?;
        let children = self.spread_children_expression(&tag_name, element, do_not_escape)?;
        // Plain SSR evaluates a named `ref` expression without calling the
        // ref, as the template path does (`_ref$ = expr`), so a ref factory's
        // owned setup (`ref={tooltip()}`) runs on both sides and the
        // hydration ids after it line up (#4081). The client evaluates it
        // after applying the spread and before the children; `ssrElement`
        // calls the markup thunk at that point. Only an expression that
        // calls something can run setup: `ref={el}` and `ref={props.ref}`
        // stay out of the thunk. Babel: `refs` in `createElement`.
        let refs: std::vec::Vec<Expression<'a>> = element
            .opening_element
            .attributes
            .iter()
            .filter_map(|attr| match attr {
                JSXAttributeItem::Attribute(attr)
                    if matches!(&attr.name, oxc_ast::ast::JSXAttributeName::Identifier(name)
                        if name.name == "ref") =>
                {
                    match &attr.value {
                        Some(JSXAttributeValue::ExpressionContainer(container)) => container
                            .expression
                            .as_expression()
                            .filter(|expression| calls_outside_functions(expression))
                            .map(|expression| expression.clone_in(self.allocator)),
                        _ => None,
                    }
                }
                _ => None,
            })
            .collect();
        let mut args = self.ast().vec_from_array([
            Argument::StringLiteral(self.ast().alloc_string_literal(
                element.span,
                self.ast().str(&tag_name),
                None,
            )),
            expression_to_argument(props),
            expression_to_argument(children),
            Argument::BooleanLiteral(
                self.ast()
                    .alloc_boolean_literal(element.span, top_level && self.hydratable),
            ),
        ]);
        // The tail rides as `ssrElement`'s skip predicate (hoisted, one per
        // key set) and attribute string — a literal when every part is
        // static, else a thunk concatenating the parts in source order. A
        // `false` static bakes to no markup but still skips its key.
        if let Some((skip_keys, tail)) = tail {
            let skip = self.register_skip(&skip_keys);
            args.push(expression_to_argument(
                self.ast()
                    .expression_identifier(element.span, self.ast().ident(&skip)),
            ));
            let markup = self.tail_markup(element.span, tail, refs);
            args.push(expression_to_argument(markup));
        } else if !refs.is_empty() {
            args.push(expression_to_argument(self.ast().expression_identifier(
                element.span,
                self.ast().ident("undefined"),
            )));
            let markup = self.tail_markup(element.span, vec![TailPart::Text(String::new())], refs);
            args.push(expression_to_argument(markup));
        }
        Ok(self.ast().expression_call(
            element.span,
            self.ast()
                .expression_identifier(element.span, self.ast().ident("_$ssrElement")),
            None,
            args,
            false,
        ))
    }

    /// The props argument of an `ssrElement` call, plus — when static
    /// attributes follow the last spread — the keys to skip and the attribute
    /// markup they bake to (Babel's `createElement` props section).
    ///
    /// Static attributes written AFTER the last spread are fixed markup: no
    /// later source can override them, so they are baked into `ssrElement`'s
    /// attribute string as the template path would write them, and their
    /// keys are skipped on every source — the spread's own copy of `class`
    /// is never read or emitted, exactly as if the statics were the winning
    /// last source. What that saves per element is the trailing object
    /// literal, its key list, and the "does a later source own this key"
    /// check on every key of the spread; an element whose only other source
    /// is the spread serializes from ONE plain object. Statics before a
    /// spread stay a source: the spread may override them, and only the
    /// runtime knows its keys.
    #[allow(clippy::type_complexity)]
    fn spread_props(
        &mut self,
        tag_name: &str,
        attributes: &[JSXAttributeItem<'a>],
        has_children: bool,
        element_span: Span,
    ) -> Result<(
        Expression<'a>,
        Option<(std::vec::Vec<String>, std::vec::Vec<TailPart<'a>>)>,
    )> {
        // The DOM transform handles `ref` outside its spread prop sources.
        let mut prop_attributes = attributes.iter().filter(|attr| {
            !matches!(attr, JSXAttributeItem::Attribute(attr)
                if matches!(&attr.name, oxc_ast::ast::JSXAttributeName::Identifier(name)
                    if name.name == "ref"))
        });
        if let (Some(JSXAttributeItem::SpreadAttribute(spread)), None) =
            (prop_attributes.next(), prop_attributes.next())
        {
            // A lone dynamic spread defers behind a thunk too (#4240): see
            // the source loop below. `ssrElement` calls a function props
            // argument after allocating the key.
            let argument = spread.argument.clone_in(self.allocator);
            if self.classify().is_dynamic(None, &argument, false) {
                return Ok((self.inline_call_expression(argument), None));
            }
            return Ok((argument, None));
        }
        let last_spread = attributes
            .iter()
            .rposition(|attr| matches!(attr, JSXAttributeItem::SpreadAttribute(_)))
            .unwrap_or(0);
        let mut skip_keys = std::vec::Vec::new();
        let mut tail: std::vec::Vec<TailPart<'a>> = std::vec::Vec::new();
        let mut prop_objects = std::vec::Vec::new();
        let mut running_props = std::vec::Vec::new();
        for (i, attr) in attributes.iter().enumerate() {
            match attr {
                JSXAttributeItem::SpreadAttribute(spread) => {
                    // A source object with getters is the same shape as a
                    // component's props literal, and a candidate for the same
                    // hoisted constructor (ssr/props.rs): the literal carries
                    // the span the pass finds it by — this spread's for the
                    // object flushed ahead of it, the element's for the tail.
                    self.note_props_site(spread.span);
                    flush_component_props(self, &mut running_props, &mut prop_objects, spread.span);
                    let mut argument = spread.argument.clone_in(self.allocator);
                    // A dynamic spread defers behind a thunk: evaluated in
                    // argument position it would run before `ssrElement`
                    // allocates the element's own hydration id, while the
                    // client claims the element (getNextElement) before
                    // applying the spread — shifting the element's id by one
                    // and leaving it unclaimed. `ssrElement` calls function
                    // sources after allocating the key, matching that order.
                    if self.classify().is_dynamic(None, &argument, false) {
                        argument = self.inline_call_expression(argument);
                    }
                    prop_objects.push(argument);
                }
                JSXAttributeItem::Attribute(attr) => {
                    if let Some(property) = self.spread_prop_property(
                        tag_name,
                        attr,
                        attributes,
                        has_children,
                        i > last_spread,
                    )? {
                        match property {
                            SpreadProp::Source(property) => running_props.push(property),
                            SpreadProp::Tail(key, part) => {
                                skip_keys.push(key);
                                match (part, tail.last_mut()) {
                                    (TailPart::Text(text), Some(TailPart::Text(last))) => {
                                        last.push_str(&text)
                                    }
                                    (part, _) => tail.push(part),
                                }
                            }
                        }
                    }
                }
            }
        }
        // Babel pushes the running object even when empty if no props exist.
        if !running_props.is_empty() || prop_objects.is_empty() {
            self.note_props_site(element_span);
            flush_component_props(self, &mut running_props, &mut prop_objects, element_span);
            if prop_objects.is_empty() {
                prop_objects.push(self.ast().expression_object(element_span, self.ast().vec()));
            }
        }
        // Several sources go as an ARRAY, not a mergeProps() call: ssrElement
        // serializes straight from the sources (later wins per key, only the
        // winner read) with no merged object to build and walk once, and a
        // function source is a plain thunk called after the key — no memo,
        // so no hydration id, matching the client spread() array form. A
        // single source, thunk included, passes through as the props
        // argument itself.
        let props = if prop_objects.len() > 1 {
            let elements = prop_objects.into_iter().map(expression_to_array_element);
            self.ast()
                .expression_array(Span::new(0, 0), self.ast().vec_from_iter(elements))
        } else {
            prop_objects
                .pop()
                .expect("single SSR spread prop object exists")
        };
        let tail = (!skip_keys.is_empty()).then_some((skip_keys, tail));
        Ok((props, tail))
    }

    /// One attribute of a spread element: a property of the running source
    /// object, or — after the last spread (`in_tail`) and static — the key
    /// and markup it bakes to (see `spread_props`).
    fn spread_prop_property(
        &mut self,
        tag_name: &str,
        attr: &oxc_ast::ast::JSXAttribute<'a>,
        attributes: &[JSXAttributeItem<'a>],
        has_children: bool,
        in_tail: bool,
    ) -> Result<Option<SpreadProp<'a>>> {
        let mut name = match &attr.name {
            oxc_ast::ast::JSXAttributeName::Identifier(name) => name.name.to_string(),
            oxc_ast::ast::JSXAttributeName::NamespacedName(name) => {
                format!("{}:{}", name.namespace.name, name.name.name)
            }
        };
        if has_children && name == "children" {
            return Ok(None);
        }
        // `ref`/`onXxx` render nothing on the server.
        if name == "ref" || name.starts_with("prop:") || is_event_name(&name) {
            return Ok(None);
        }
        // Match the template path before the source/tail split: the default
        // owns the initial HTML name, while its explicitly named live binding
        // is client-only, even when the two are on opposite sides of a spread.
        let form_default = match name.as_str() {
            "value" | "defaultValue" => Some(("value", "defaultValue")),
            "checked" | "defaultChecked" => Some(("checked", "defaultChecked")),
            "selected" | "defaultSelected" => Some(("selected", "defaultSelected")),
            "muted" | "defaultMuted" => Some(("muted", "defaultMuted")),
            _ => None,
        };
        if let Some((key, default)) = form_default
            && dom_with_state(tag_name, default) == Some(DomPropertyState::Locked)
        {
            if name == default {
                name = key.to_string();
            } else if attributes.iter().any(|item| {
                matches!(item, JSXAttributeItem::Attribute(attr)
                    if matches!(&attr.name, oxc_ast::ast::JSXAttributeName::Identifier(id)
                        if id.name == default))
            }) {
                return Ok(None);
            }
        }
        // `$key` on an intrinsic element compiles to the `_key` attribute
        // the frame morph matches keyed elements by, in a spread element's
        // sources and tail exactly as in the template path
        // (shared/attr_plan.rs; Babel renames the JSX attribute up front in
        // `renameElementKey`, ahead of both paths).
        let name = if name == "$key" {
            "_key".to_string()
        } else {
            name
        };
        // An anchor's link-relevant attributes stay a source, never baked
        // markup: `ssrElement` collects them from the walk for the render's
        // link handler (solidjs/solid#3878), and a baked tail is invisible
        // to it.
        if in_tail
            && !(tag_name == "a" && is_link_attribute(&name))
            && let Some(part) = self.tail_attribute(tag_name, &name, attr)
        {
            return Ok(Some(SpreadProp::Tail(name, part)));
        }
        match &attr.value {
            None => Ok(Some(SpreadProp::Source(self.object_property(
                attr.span,
                &name,
                self.ast().expression_boolean_literal(attr.span, true),
            )))),
            Some(JSXAttributeValue::StringLiteral(value)) => {
                let value = decode_jsx_attribute_entities(&value.value);
                Ok(Some(SpreadProp::Source(
                    self.object_property(
                        attr.span,
                        &name,
                        self.ast().expression_string_literal(
                            attr.span,
                            self.ast().str(&value),
                            None,
                        ),
                    ),
                )))
            }
            Some(JSXAttributeValue::ExpressionContainer(container)) => {
                let Some(expression) = container.expression.as_expression() else {
                    return Ok(None);
                };
                let value = expression.clone_in(self.allocator);
                // Dynamic values become getters (Babel's objectMethod) unless
                // marked static.
                if self
                    .classify()
                    .is_dynamic(Some(container.span.start), expression, true)
                {
                    Ok(Some(SpreadProp::Source(
                        self.object_getter_property(attr.span, &name, value),
                    )))
                } else {
                    Ok(Some(SpreadProp::Source(
                        self.object_property(attr.span, &name, value),
                    )))
                }
            }
            Some(JSXAttributeValue::Element(_) | JSXAttributeValue::Fragment(_)) => Err(
                Error::from_reason("SSR JSX attribute values are not implemented yet"),
            ),
        }
    }

    /// Babel's `createElement` children reduce: spread elements collect their
    /// children into an array (thunked when hydratable), with static text
    /// inlined as strings and dynamic holes escaped/scoped/marker-boxed.
    fn spread_children_expression(
        &mut self,
        tag_name: &str,
        element: &JSXElement<'a>,
        do_not_escape: bool,
    ) -> Result<Expression<'a>> {
        let children = &element.children;
        let significant = significant_children(children);
        let markers = self.hydratable && significant > 1;
        let mut nodes: std::vec::Vec<Expression<'a>> = std::vec::Vec::new();
        for child in children {
            match child {
                JSXChild::Text(text) => {
                    let span = text.span;
                    let text = decode_html_entities(&trim_jsx_text(&text.value));
                    if !text.is_empty() {
                        let text = if do_not_escape {
                            text
                        } else {
                            escape_html_text_expression(&text)
                        };
                        nodes.push(self.ast().expression_string_literal(
                            span,
                            self.ast().str(&text),
                            None,
                        ));
                    }
                }
                JSXChild::Fragment(_) => {
                    return Err(Error::from_reason(format!(
                        "Fragments can only be used top level in JSX. Not used under a <{tag_name}>."
                    )));
                }
                JSXChild::Element(child_element)
                    if is_component_name(&child_element.opening_element.name) =>
                {
                    let value = self.lower_component(child_element)?;
                    let value = if do_not_escape {
                        value
                    } else {
                        self.escape_expression_recursive(value, false, false)
                    };
                    if markers {
                        nodes.push(self.marker_string(child_element.span, "<!--$-->"));
                        nodes.push(value);
                        nodes.push(self.marker_string(child_element.span, "<!--/-->"));
                    } else {
                        nodes.push(value);
                    }
                }
                JSXChild::Element(child_element) => {
                    // Nested natives render their own template/ssrElement —
                    // no escaping or markers (Babel: `child.exprs` is empty
                    // for templates, `spreadElement` skips both).
                    if crate::shared::utils::raw_text_close(tag_name).is_some() {
                        self.raw_text_spans.push(child_element.span);
                    }
                    nodes.push(self.lower_element_impl(child_element, false)?);
                }
                JSXChild::ExpressionContainer(container) => {
                    if matches!(container.expression, JSXExpression::EmptyExpression(_)) {
                        continue;
                    }
                    if let Some(value) = self.static_jsx_expression_value(&container.expression) {
                        // Static text results register as single-string
                        // templates rendered via `_$ssr(_tmpl$)`.
                        let text = if do_not_escape {
                            value
                        } else {
                            escape_html_text_expression(&value)
                        };
                        if text.is_empty() {
                            continue;
                        }
                        let local = if crate::shared::utils::raw_text_close(tag_name).is_some() {
                            self.register_raw_template(std::slice::from_ref(&text))
                        } else {
                            self.register_template(std::slice::from_ref(&text))
                        };
                        self.uses_ssr = true;
                        nodes.push(self.ssr_call(container.span, &local, 1, std::vec::Vec::new()));
                        continue;
                    }
                    let expression =
                        jsx_expression_to_expression(&container.expression, self.allocator);
                    let dynamic =
                        self.classify()
                            .is_dynamic(Some(container.span.start), &expression, false);
                    let allocates = self.hydratable && child_slot_allocates_ids(child);
                    // Function children never classify as dynamic (the literal
                    // reads nothing at template time), but they are deferred
                    // holes all the same — without a scope their owner ids
                    // drift across async retry passes.
                    let function_hole = expression_is_function_shaped(&expression);
                    let value = self.dynamic_child_value(container.span, expression, dynamic);
                    let value = if do_not_escape {
                        value
                    } else {
                        self.escape_expression_recursive(value, false, false)
                    };
                    let value = if allocates && (dynamic || function_hole) {
                        self.scope_expression(container.span, value)
                    } else {
                        value
                    };
                    if markers {
                        nodes.push(self.marker_string(container.span, "<!--$-->"));
                        nodes.push(value);
                        nodes.push(self.marker_string(container.span, "<!--/-->"));
                    } else {
                        nodes.push(value);
                    }
                }
                JSXChild::Spread(spread) => {
                    let expression = spread.expression.clone_in(self.allocator);
                    let dynamic = self.classify().is_dynamic(None, &expression, false);
                    let allocates = self.hydratable && child_slot_allocates_ids(child);
                    let value = if dynamic {
                        self.arrow_return_expression(spread.span, expression)
                    } else {
                        expression
                    };
                    let value = if do_not_escape {
                        value
                    } else {
                        self.escape_expression_recursive(value, false, false)
                    };
                    let value = if allocates && dynamic {
                        self.scope_expression(spread.span, value)
                    } else {
                        value
                    };
                    if markers {
                        nodes.push(self.marker_string(spread.span, "<!--$-->"));
                        nodes.push(value);
                        nodes.push(self.marker_string(spread.span, "<!--/-->"));
                    } else {
                        nodes.push(value);
                    }
                }
            }
        }
        Ok(match nodes.len() {
            0 => self
                .ast()
                .expression_identifier(Span::new(0, 0), self.ast().ident("undefined")),
            _ => {
                let value = if nodes.len() == 1 {
                    nodes.pop().expect("length checked")
                } else {
                    self.ast().expression_array(
                        element.span,
                        self.ast().vec_from_iter(
                            nodes
                                .into_iter()
                                .map(crate::shared::array::expression_to_array_element),
                        ),
                    )
                };
                // A spread select's children render under its bound value's
                // owner (`ssrElement` reads the value first), so they wait
                // behind a thunk.
                if self.hydratable || tag_name == "select" {
                    self.arrow_return_expression(element.span, value)
                } else {
                    value
                }
            }
        })
    }

    fn marker_string(&self, span: Span, marker: &str) -> Expression<'a> {
        self.ast()
            .expression_string_literal(span, self.ast().str(marker), None)
    }

    pub(crate) fn lower_fragment(&mut self, fragment: &JSXFragment<'a>) -> Result<Expression<'a>> {
        crate::shared::fragment::lower_fragment(self, fragment)
    }

    /// Babel's `createTemplate` wrap for dynamic fragment children:
    /// `_$memo(<escape-wrapped accessor>)` (the accessor body is escaped so
    /// hostile strings can't concatenate raw into the SSR output). Nested JSX
    /// stays raw — the deferred pass lowers it inside the generated accessor
    /// and hoists its temp vars there, matching Babel's re-traversal order.
    /// Fragment / mixed component children are VALUES: the hole that
    /// eventually inserts them escapes everything reachable from the value,
    /// including what this memo yields when the resolver calls it. No
    /// `_$escape` here — it would double-escape through
    /// `<Comp>{props.children}</Comp>`. The memo is for hydration-id
    /// alignment with the client (Babel's `createTemplate`, `wrap === true`).
    fn memo_wrap_fragment_child(&mut self, span: Span, value: Expression<'a>) -> Expression<'a> {
        if self.memo_wrapper.is_none() {
            return value;
        }
        self.uses_memo = true;
        let local = self.memo_wrapper_local();
        self.helper_call(span, &local, vec![value])
    }

    fn ssr_template(
        &mut self,
        element: &JSXElement<'a>,
        top_level: bool,
    ) -> Result<SsrTemplate<'a>> {
        let tag_name = element_name(&element.opening_element.name)?;
        crate::shared::removed::check_removed_attributes(self.source, element, &tag_name)?;
        // A bound `<select value>` (#3013, #4891): the value is read once,
        // ahead of the children, into `ssrSelect`'s state on a transparent
        // owner; the select writes no value attribute (HTML has none) and
        // each option below asks `ssrOption` whether it is selected. Babel's
        // `info.select` / `transformElement`.
        let inherited = self.select_state.take();
        let mut select = inherited.clone();
        let mut select_decl: Option<(String, Expression<'a>)> = None;
        let mut kept_attributes: Option<std::vec::Vec<JSXAttributeItem<'a>>> = None;
        if tag_name == "select" {
            select = Some(None);
            let attributes = &element.opening_element.attributes;
            if let Some(index) = attributes.iter().position(|a| {
                matches!(a, JSXAttributeItem::Attribute(attr)
                    if matches!(&attr.name, oxc_ast::ast::JSXAttributeName::Identifier(id) if id.name == "value"))
            }) {
                let JSXAttributeItem::Attribute(attr) = &attributes[index] else {
                    unreachable!("matched an attribute")
                };
                let value = match &attr.value {
                    None => Some(self.ast().expression_string_literal(SPAN, "", None)),
                    Some(JSXAttributeValue::StringLiteral(literal)) => {
                        let value = decode_jsx_attribute_entities(&literal.value);
                        Some(self.ast().expression_string_literal(
                            literal.span,
                            self.ast().str(&value),
                            None,
                        ))
                    }
                    Some(JSXAttributeValue::ExpressionContainer(container)) => {
                        if matches!(container.expression, JSXExpression::EmptyExpression(_)) {
                            None
                        } else {
                            // Babel's `evaluateAndInline` ran on it first.
                            let mut value =
                                jsx_expression_to_expression(&container.expression, self.allocator);
                            self.attr_planner().fold_confident(&mut value);
                            Some(value)
                        }
                    }
                    _ => None,
                };
                kept_attributes = Some(
                    attributes
                        .iter()
                        .enumerate()
                        .filter(|(i, _)| *i != index)
                        .map(|(_, a)| a.clone_in(self.allocator))
                        .collect(),
                );
                if let Some(value) = value {
                    let name = crate::shared::utils::next_unique_local(
                        "_s",
                        &mut self.select_index,
                        &self.bindings,
                    );
                    self.uses_ssr_select = true;
                    let call = self.helper_call(element.span, "_$ssrSelect", vec![value]);
                    select_decl = Some((name.clone(), call));
                    select = Some(Some(name));
                }
            }
        }
        // Babel: HTML-namespace `<script>`/`<style>` contents render raw
        // (`path.doNotEscape`); under `<svg>`/`<math>` they escape.
        let mut child_do_not_escape = (tag_name == "script" || tag_name == "style")
            && !self.foreign_raw_text_spans.contains(&element.span);
        let mut template = SsrTemplate::new(format!("<{tag_name}"));
        if top_level && self.hydratable {
            let key_call = self.ssr_hydration_key_call(element.span);
            let hole = self.hoist_expression(&mut template, element.span, key_call, false, false);
            template.push_expr(hole);
        }
        if let Some(decl) = select_decl {
            template.declarations.push(Some(decl));
        }
        let option = if tag_name == "option" && !matches!(inherited, Some(None)) {
            self.option_hole(element, inherited.as_ref().and_then(|s| s.as_deref()))
        } else {
            None
        };
        let outcome = self.attr_planner().plan_attributes(
            kept_attributes
                .as_deref()
                .unwrap_or(&element.opening_element.attributes),
            &tag_name,
        )?;
        let has_children = !element.children.is_empty() || outcome.children_replacement.is_some();
        let mut attr_children: Option<AttrChildren<'a>> = None;
        // Link claims (solidjs/solid#3878, Babel's `linkEntries`): a candidate
        // anchor gets one hole after its attributes — `ssrLinkClaim(attrs)` —
        // where a render's link handler writes the anchor's link state into
        // the server HTML, and `""` otherwise. `attrs` is the anchor's
        // link-relevant attributes: a static anchor's are a hoisted object,
        // so the hole is one eager call with no allocation per render; a
        // dynamic one's join the element's attribute group and reuse the
        // values its attribute holes evaluated. The hole never takes a
        // hydration id.
        let mut link_entries: Option<std::vec::Vec<(String, LinkValue)>> =
            (tag_name == "a" && is_link_claim_candidate(&outcome.plans)).then(std::vec::Vec::new);
        for plan in outcome.plans {
            self.append_planned_attribute(
                &tag_name,
                plan,
                &mut template,
                has_children,
                &mut attr_children,
                &mut child_do_not_escape,
                &mut link_entries,
            )?;
        }
        if let Some(entries) = link_entries {
            let hole = self.ssr_link_claim_hole(element.span, entries, &mut template);
            template.push_expr(hole);
        }
        if let Some((hole, dynamic)) = option {
            let hole = if dynamic {
                let arrow = self.arrow_return_expression(element.span, hole);
                self.hoist_expression(&mut template, element.span, arrow, true, false)
            } else {
                hole
            };
            template.push_expr(hole);
        }
        template.current_mut().push('>');
        if !is_void_element(&tag_name) {
            self.append_children(
                &tag_name,
                element,
                outcome.children_replacement.as_ref(),
                attr_children,
                &mut template,
                child_do_not_escape,
                select.as_ref(),
            )?;
            template.current_mut().push_str(&format!("</{tag_name}>"));
        }
        Ok(template)
    }

    /// One planned attribute, following Babel's SSR `transformAttributes`:
    /// refs hoist `_ref$N` declarations, `prop:`/`onXxx` drop, child properties
    /// redirect into children, class/style get their SSR serializers, and
    /// everything else routes through `setAttr` or an inline quoted hole.
    #[allow(clippy::too_many_arguments)]
    fn append_planned_attribute(
        &mut self,
        tag_name: &str,
        plan: AttrPlan<'a>,
        template: &mut SsrTemplate<'a>,
        has_children: bool,
        attr_children: &mut Option<AttrChildren<'a>>,
        child_do_not_escape: &mut bool,
        link_entries: &mut Option<std::vec::Vec<(String, LinkValue)>>,
    ) -> Result<()> {
        let key = plan.key;
        let span = plan.span;
        let reserved = key
            .split_once(':')
            .is_some_and(|(prefix, _)| reserved_namespace(prefix));
        // A candidate anchor's link attribute is recorded for its hole: a
        // static one as the string the attribute carries (a bare attribute's
        // is `""`), a dynamic one as the temp its hole assigns.
        let link = link_entries.is_some() && is_link_attribute(&key);

        // Babel wraps reserved/child-property literal values into expression
        // containers so they take the dynamic branch; a missing value becomes
        // an empty container that drops out entirely.
        let expression = match plan.value {
            PlanValue::None => {
                if reserved || child_properties(&key) {
                    return Ok(());
                }
                if key == "$ServerOnly" {
                    return Ok(());
                }
                template.current_mut().push_str(&format!(" {key}"));
                if link {
                    record_link_static(link_entries, &key, String::new());
                }
                return Ok(());
            }
            PlanValue::Literal(text) => {
                if reserved || child_properties(&key) {
                    self.ast()
                        .expression_string_literal(span, self.ast().str(&text), None)
                } else {
                    if key == "$ServerOnly" {
                        return Ok(());
                    }
                    if link {
                        record_link_static(link_entries, &key, text.clone());
                    }
                    let text = normalize_static_attribute_value(&key, &text);
                    append_ssr_static_attribute(template.current_mut(), &key, &text);
                    return Ok(());
                }
            }
            PlanValue::Expr(expression) => expression,
        };

        let is_literal_container = matches!(
            expression,
            Expression::StringLiteral(_)
                | Expression::NumericLiteral(_)
                | Expression::BooleanLiteral(_)
        );

        if !reserved && !child_properties(&key) && is_literal_container {
            // Babel's static branch for literal expression containers.
            if key == "$ServerOnly" {
                return Ok(());
            }
            match expression {
                // `attr={true}` serializes bare, `attr={false}` is omitted.
                Expression::BooleanLiteral(literal) => {
                    if literal.value {
                        template.current_mut().push_str(&format!(" {key}"));
                        if link {
                            record_link_static(link_entries, &key, String::new());
                        }
                    }
                }
                Expression::StringLiteral(literal) => {
                    if link {
                        record_link_static(link_entries, &key, literal.value.to_string());
                    }
                    let text = normalize_static_attribute_value(&key, &literal.value);
                    append_ssr_static_attribute(template.current_mut(), &key, &text);
                }
                Expression::NumericLiteral(literal) => {
                    let text = format_number(literal.value);
                    if link {
                        record_link_static(link_entries, &key, text.clone());
                    }
                    append_ssr_static_attribute(template.current_mut(), &key, &text);
                }
                _ => unreachable!("static branch only sees literals"),
            }
            return Ok(());
        }

        // Babel's dynamic branch.
        if key == "ref" {
            // `var _ref$N = <expr>;` keeps the evaluation without emitting
            // anything into the HTML. JSX inside stays raw for the deferred
            // pass.
            let value = expression;
            let name = self.next_ref_id();
            template.declarations.push(Some((name, value)));
            return Ok(());
        }
        if key.starts_with("prop:") {
            return Ok(());
        }
        if is_event_name(&key) {
            return Ok(());
        }
        if child_properties(&key) {
            if key == "children" && is_void_element(tag_name) {
                return Ok(());
            }
            if key == "innerHTML" {
                *child_do_not_escape = true;
            }
            let children = self.attr_children_value(&key, span, expression, plan.marker_static);
            // Babel only redirects when the element has no real children.
            if !has_children {
                *attr_children = children;
            }
            return Ok(());
        }

        let is_dynamic_value =
            !plan.marker_static && self.classify().is_dynamic(None, &expression, true);
        // A candidate anchor's dynamic link attribute (Babel's `linkTemplate`
        // block): the hole evaluates the raw value ONCE into a function-local
        // temp (`_$escape(_lv$ = expr, true)`) that the link hole reads after
        // it — the handler sees the value as written, not attribute-escaped.
        // A template literal keeps its inline-quoted slot: the whole value is
        // escaped at runtime instead of its parts, the same bytes (escaping
        // is per character), and a template literal is never nullish.
        let mut link_template = false;
        let expression = if link {
            link_template = matches!(expression, Expression::TemplateLiteral(_));
            let temp = self.next_link_value_id();
            self.push_scope_var(temp.clone());
            let target = oxc_ast::ast::AssignmentTarget::AssignmentTargetIdentifier(
                self.ast()
                    .alloc_identifier_reference(span, self.ast().ident(&temp)),
            );
            link_entries
                .as_mut()
                .expect("link entries exist for a link attribute")
                .push((key.clone(), LinkValue::Temp(temp, is_dynamic_value)));
            self.ast().expression_assignment(
                span,
                oxc_ast::ast::AssignmentOperator::Assign,
                target,
                expression,
            )
        } else {
            expression
        };
        if (key == "class" || key == "style")
            && !matches!(expression, Expression::ObjectExpression(_))
        {
            // Omit the whole nullish attribute.
            let attr = self.ssr_nullable_attribute(span, &key, expression);
            let hole = if is_dynamic_value {
                let arrow = self.arrow_return_expression(span, attr);
                self.hoist_expression(template, span, arrow, true, false)
            } else {
                attr
            };
            template.push_expr(hole);
            return Ok(());
        }
        let is_boolean = matches!(expression, Expression::BooleanLiteral(_));
        let mut do_escape = !is_boolean;
        let mut value = expression;
        if key == "style" {
            match &value {
                Expression::ObjectExpression(object)
                    if !object
                        .properties
                        .iter()
                        .any(|p| matches!(p, ObjectPropertyKind::SpreadProperty(_))) =>
                {
                    if object.properties.is_empty() {
                        return Ok(());
                    }
                    value = self.ssr_style_property_chain(span, value);
                }
                _ => {
                    self.uses_ssr_style = true;
                    value = self.helper_call(span, "_$ssrStyle", vec![value]);
                }
            }
            do_escape = false;
        }
        if key == "class" {
            value = self.ssr_class_value(span, value);
            do_escape = false;
        }
        if do_escape {
            value = self.escape_expression_recursive(value, true, false);
        }

        if !(do_escape || is_boolean) || is_literal_expression(&value) || link_template {
            if is_boolean {
                if matches!(&value, Expression::BooleanLiteral(literal) if literal.value) {
                    template.current_mut().push_str(&format!(" {key}"));
                }
                return Ok(());
            }
            template.current_mut().push_str(&format!(" {key}=\""));
            let hole = if is_dynamic_value {
                let thunk = self.inline_call_expression(value);
                self.hoist_expression(template, span, thunk, true, false)
            } else {
                value
            };
            template.push_expr(hole);
            template.current_mut().push('"');
            return Ok(());
        }
        self.set_attr(tag_name, span, template, &key, value, is_dynamic_value);
        Ok(())
    }

    /// Capture a nullable class/style once, guarding the complete attribute
    /// rather than only the serialized value inside static template quotes.
    fn ssr_nullable_attribute(
        &mut self,
        span: Span,
        key: &str,
        value: Expression<'a>,
    ) -> Expression<'a> {
        let name = self.next_value_id();
        let ast = self.ast();
        let id = || ast.expression_identifier(span, ast.ident(&name));
        self.uses_ssr_attribute = true;
        let serializer = if key == "class" {
            self.uses_ssr_class_name = true;
            "_$ssrClassName"
        } else {
            self.uses_ssr_style = true;
            "_$ssrStyle"
        };
        let serialized = self.helper_call(span, serializer, vec![id()]);
        let key = ast.expression_string_literal(span, ast.str(key), None);
        let attr = self.helper_call(span, "_$ssrAttribute", vec![key, serialized]);
        let test = ast.expression_binary(
            span,
            id(),
            oxc_ast::ast::BinaryOperator::Equality,
            ast.expression_null_literal(span),
        );
        let body = ast.expression_conditional(
            span,
            test,
            ast.expression_string_literal(span, ast.str(""), None),
            attr,
        );
        let param = ast.formal_parameter(
            span,
            ast.vec(),
            ast.binding_pattern_binding_identifier(span, ast.ident(&name)),
            None,
            None,
            false,
            None,
            false,
            false,
        );
        let params = ast.formal_parameters(
            span,
            oxc_ast::ast::FormalParameterKind::ArrowFormalParameters,
            ast.vec1(param),
            None,
        );
        let body = ast.function_body(
            span,
            ast.vec(),
            ast.vec1(ast.statement_expression(span, body)),
        );
        let arrow = ast.expression_arrow_function(span, true, false, None, params, None, body);
        ast.expression_call(
            span,
            arrow,
            None,
            ast.vec1(expression_to_argument(value)),
            false,
        )
    }

    /// Babel's SSR `setAttr`: `_$ssrAttribute(name, value)`, hoisted behind an
    /// arrow (and groupable) when dynamic, with stateful DOM properties routed
    /// to the post bucket so they evaluate after everything else.
    fn set_attr(
        &mut self,
        tag_name: &str,
        span: Span,
        template: &mut SsrTemplate<'a>,
        key: &str,
        value: Expression<'a>,
        is_dynamic: bool,
    ) {
        let name = match key.split_once(':') {
            Some((prefix, rest)) if !rest.is_empty() && reserved_namespace(prefix) => rest,
            _ => key,
        };
        self.uses_ssr_attribute = true;
        let name_literal = self
            .ast()
            .expression_string_literal(span, self.ast().str(name), None);
        let attr = self.helper_call(span, "_$ssrAttribute", vec![name_literal, value]);
        if is_dynamic {
            let arrow = self.arrow_return_expression(span, attr);
            let post = matches!(
                dom_with_state(tag_name, name),
                Some(DomPropertyState::Stateful)
            );
            let hole = self.hoist_expression(template, span, arrow, true, post);
            template.push_expr(hole);
        } else {
            template.push_expr(attr);
        }
    }

    /// Babel's SSR style-object serialization: a spread-free object compiles
    /// to `_$ssrStyleProperty(name, value)` for one entry and to
    /// `_$ssrStyleProperties(name, value, ...)` for several, which writes the
    /// `;` only between the entries it writes (computed keys wrap in
    /// `_$escape(key, true)`), values escape as attribute literals.
    fn ssr_style_property_chain(&mut self, span: Span, value: Expression<'a>) -> Expression<'a> {
        let Expression::ObjectExpression(object) = value else {
            unreachable!("style chain only sees spread-free objects");
        };
        let object = object.unbox();
        let mut args: std::vec::Vec<Expression<'a>> = std::vec::Vec::new();
        for property in object.properties {
            let ObjectPropertyKind::ObjectProperty(property) = property else {
                continue;
            };
            let property = property.unbox();
            if property.method || property.kind != oxc_ast::ast::PropertyKind::Init {
                continue;
            }
            let value_escaped = self.escape_expression_recursive(property.value, true, true);
            let name = if property.computed {
                // Computed keys are user-controlled at runtime; wrap with
                // `_$escape(..., true)` so the style helpers can stay pure
                // string concat (the literal-key path is already safe).
                let key = property
                    .key
                    .as_expression()
                    .expect("computed keys are expressions")
                    .clone_in(self.allocator);
                self.uses_escape = true;
                let escaped_key = self.helper_call(
                    span,
                    "_$escape",
                    vec![key, self.ast().expression_boolean_literal(span, true)],
                );
                self.ast().expression_binary(
                    span,
                    escaped_key,
                    oxc_ast::ast::BinaryOperator::Addition,
                    self.ast()
                        .expression_string_literal(span, self.ast().str(":"), None),
                )
            } else {
                let key =
                    crate::shared::attr_plan::static_style_key(&property.key).unwrap_or_default();
                let name = format!("{}:", escape_html_attribute(&key));
                self.ast()
                    .expression_string_literal(span, self.ast().str(&name), None)
            };
            args.push(name);
            args.push(value_escaped);
        }
        if args.len() == 2 {
            self.uses_ssr_style_property = true;
            return self.helper_call(span, "_$ssrStyleProperty", args);
        }
        self.uses_ssr_style_properties = true;
        self.helper_call(span, "_$ssrStyleProperties", args)
    }

    /// Babel's SSR class handling: spread-free objects fold through
    /// `transformClasslistObject` into a literal / single value / template
    /// literal; anything else wraps in `_$ssrClassName(...)`.
    fn ssr_class_value(&mut self, span: Span, value: Expression<'a>) -> Expression<'a> {
        let is_plain_object = matches!(
            &value,
            Expression::ObjectExpression(object)
                if !object
                    .properties
                    .iter()
                    .any(|p| matches!(p, ObjectPropertyKind::SpreadProperty(_)))
        );
        if is_plain_object {
            let Expression::ObjectExpression(object) = &value else {
                unreachable!()
            };
            let mut values = std::vec::Vec::new();
            let mut quasis = vec![String::new()];
            self.transform_classlist_object(object, &mut values, &mut quasis);
            if values.is_empty() {
                return self.ast().expression_string_literal(
                    span,
                    self.ast().str(&quasis[0]),
                    None,
                );
            }
            if values.len() == 1 && quasis[0].is_empty() && quasis[1].is_empty() {
                return values.pop().expect("length checked");
            }
            return self.template_literal_from_parts(span, quasis, values);
        }
        self.uses_ssr_class_name = true;
        self.helper_call(span, "_$ssrClassName", vec![value])
    }

    /// Port of Babel's `transformClasslistObject`: static truthy keys join the
    /// quasis, computed keys escape at runtime, everything else becomes a
    /// `cond ? "key" : ""` value slot.
    fn transform_classlist_object(
        &mut self,
        object: &oxc_ast::ast::ObjectExpression<'a>,
        values: &mut std::vec::Vec<Expression<'a>>,
        quasis: &mut std::vec::Vec<String>,
    ) {
        let total = object.properties.len();
        for (index, property) in object.properties.iter().enumerate() {
            let ObjectPropertyKind::ObjectProperty(property) = property else {
                continue;
            };
            if property.method || property.kind != oxc_ast::ast::PropertyKind::Init {
                continue;
            }
            let is_last = index == total - 1;
            let span = property.span;
            let static_key = if property.computed {
                None
            } else {
                match &property.key {
                    oxc_ast::ast::PropertyKey::StaticIdentifier(identifier) => {
                        Some(identifier.name.to_string())
                    }
                    oxc_ast::ast::PropertyKey::StringLiteral(value) => {
                        Some(escape_html_attribute(&value.value))
                    }
                    oxc_ast::ast::PropertyKey::NumericLiteral(value) => {
                        Some(format_number(value.value))
                    }
                    _ => continue,
                }
            };
            if let Expression::BooleanLiteral(literal) = &property.value {
                if !literal.value {
                    continue;
                }
                match static_key {
                    Some(key) => {
                        let last = quasis.last_mut().expect("quasis is non-empty");
                        if index > 0 {
                            last.push(' ');
                        }
                        last.push_str(&key);
                        if !is_last {
                            last.push(' ');
                        }
                    }
                    None => {
                        values.push(self.escaped_classlist_key(span, property));
                        quasis.push(if is_last {
                            String::new()
                        } else {
                            " ".to_string()
                        });
                    }
                }
                continue;
            }
            let key_expression = match static_key {
                Some(key) => self
                    .ast()
                    .expression_string_literal(span, self.ast().str(&key), None),
                None => self.escaped_classlist_key(span, property),
            };
            values.push(
                self.ast().expression_conditional(
                    span,
                    property.value.clone_in(self.allocator),
                    key_expression,
                    self.ast()
                        .expression_string_literal(span, self.ast().str(""), None),
                ),
            );
            quasis.push(if is_last {
                String::new()
            } else {
                " ".to_string()
            });
        }
    }

    fn escaped_classlist_key(
        &mut self,
        span: Span,
        property: &oxc_ast::ast::ObjectProperty<'a>,
    ) -> Expression<'a> {
        self.uses_escape = true;
        let key = property
            .key
            .as_expression()
            .expect("computed keys are expressions")
            .clone_in(self.allocator);
        self.helper_call(
            span,
            "_$escape",
            vec![key, self.ast().expression_boolean_literal(span, true)],
        )
    }

    fn template_literal_from_parts(
        &self,
        span: Span,
        quasis: std::vec::Vec<String>,
        values: std::vec::Vec<Expression<'a>>,
    ) -> Expression<'a> {
        let quasi_count = quasis.len();
        let elements =
            self.ast()
                .vec_from_iter(quasis.into_iter().enumerate().map(|(index, cooked)| {
                    let raw = cooked
                        .replace('\\', "\\\\")
                        .replace('`', "\\`")
                        .replace("${", "\\${");
                    self.ast().template_element_with_lone_surrogates(
                        SPAN,
                        oxc_ast::ast::TemplateElementValue {
                            raw: self.ast().str(&raw),
                            cooked: Some(self.ast().str(&cooked)),
                        },
                        index == quasi_count - 1,
                        true,
                    )
                }));
        let expressions = self.ast().vec_from_iter(values);
        self.ast()
            .expression_template_literal(span, elements, expressions)
    }

    /// Builds the redirected child value for `textContent`/`innerHTML`
    /// (Babel: `children = value`, with a text node placeholder for empty
    /// hydratable `textContent`).
    fn attr_children_value(
        &mut self,
        key: &str,
        span: Span,
        value: Expression<'a>,
        marker_static: bool,
    ) -> Option<AttrChildren<'a>> {
        let mut value = if self.hydratable && key == "textContent" {
            use oxc_ast::ast::LogicalOperator;

            let ast = self.ast();
            let value = ast.expression_logical(
                span,
                value,
                LogicalOperator::Coalesce,
                ast.expression_string_literal(span, ast.str(""), None),
            );
            let text = self.template_literal_from_parts(span, vec![String::new(); 2], vec![value]);
            ast.expression_logical(
                span,
                text,
                LogicalOperator::Or,
                ast.expression_string_literal(span, ast.str(" "), None),
            )
        } else {
            value
        };
        // Babel re-evaluates the (possibly guarded) child statically during
        // `transformChildren`; the fold keeps literal text inline.
        self.attr_planner().fold_confident(&mut value);
        Some(AttrChildren {
            span,
            value,
            do_not_escape: key == "innerHTML",
            groupable: key == "textContent",
            marker_static,
            can_allocate_ids: key == "children",
        })
    }

    /// Babel's `transformChildren` for template elements: static text inlines,
    /// nested native elements merge their templates, and everything else
    /// becomes a hoisted `_v$N` hole, boxed by `<!--$-->`/`<!--/-->` markers
    /// when hydratable with multiple significant children.
    #[allow(clippy::too_many_arguments)]
    fn append_children(
        &mut self,
        tag_name: &str,
        element: &JSXElement<'a>,
        children_replacement: Option<&JSXChild<'a>>,
        attr_children: Option<AttrChildren<'a>>,
        template: &mut SsrTemplate<'a>,
        do_not_escape: bool,
        select: Option<&Option<String>>,
    ) -> Result<()> {
        // A bound select's holes render under its owner, so an option a
        // component or a later async pass produces finds the select's state.
        let select_name = select.and_then(|s| s.clone());
        let children: &[JSXChild<'a>] = if let Some(replacement) = children_replacement {
            std::slice::from_ref(replacement)
        } else {
            &element.children
        };
        let pseudo_child = if children.is_empty() {
            attr_children
        } else {
            None
        };
        let significant = significant_children(children) + usize::from(pseudo_child.is_some());
        let markers = self.hydratable && significant > 1;

        for child in children {
            match child {
                JSXChild::Fragment(_) => {
                    return Err(Error::from_reason(format!(
                        "Fragments can only be used top level in JSX. Not used under a <{tag_name}>."
                    )));
                }
                JSXChild::Text(text) => {
                    // Babel inlines `trimWhitespace(raw)` without escaping —
                    // source entities pass through as written.
                    let text = trim_jsx_text(&text.value);
                    if !text.is_empty() {
                        template.current_mut().push_str(&text);
                    }
                }
                JSXChild::Element(child_element)
                    if is_component_name(&child_element.opening_element.name) =>
                {
                    let value = self.lower_component(child_element)?;
                    let value = if do_not_escape {
                        value
                    } else {
                        self.escape_expression_recursive(value, false, false)
                    };
                    let value =
                        self.select_scoped(child_element.span, select_name.as_deref(), value);
                    self.append_child_hole(template, child_element.span, value, markers, false);
                }
                JSXChild::Element(child_element) => {
                    if child_element
                        .opening_element
                        .attributes
                        .iter()
                        .any(|attr| matches!(attr, JSXAttributeItem::SpreadAttribute(_)))
                    {
                        // Spread elements render through `ssrElement`; the
                        // hole hoists but never escapes or marker-boxes.
                        let value = self.lower_spread_element(child_element, false)?;
                        let value =
                            self.select_scoped(child_element.span, select_name.as_deref(), value);
                        let hole = self.hoist_expression(
                            template,
                            child_element.span,
                            value,
                            false,
                            false,
                        );
                        template.push_expr(hole);
                    } else {
                        self.select_state = select.cloned();
                        let child_template = self.ssr_template(child_element, false)?;
                        template.append_template(child_template);
                    }
                }
                JSXChild::ExpressionContainer(container) => {
                    if matches!(container.expression, JSXExpression::EmptyExpression(_)) {
                        continue;
                    }
                    if let Some(value) = self.static_jsx_expression_value(&container.expression) {
                        if do_not_escape {
                            template.current_mut().push_str(&value);
                        } else {
                            template
                                .current_mut()
                                .push_str(&escape_html_text_expression(&value));
                        }
                        continue;
                    }
                    let expression =
                        jsx_expression_to_expression(&container.expression, self.allocator);
                    let dynamic =
                        self.classify()
                            .is_dynamic(Some(container.span.start), &expression, false);
                    // A `children_replacement` is the textarea `value` /
                    // `defaultValue` fold: text content on the server, but a
                    // plain `value` property effect on the client that never
                    // allocates a hydration id. Like the innerHTML/textContent
                    // redirects (#3015) it must not take the `_$scope` id
                    // reservation, or every keyed sibling after the textarea
                    // hydrates one id off (#3691).
                    let allocates = self.hydratable
                        && children_replacement.is_none()
                        && child_slot_allocates_ids(child);
                    // Function children are scope-eligible like dynamic ones —
                    // see the template-children path above.
                    let function_hole = expression_is_function_shaped(&expression);
                    let value = self.dynamic_child_value(container.span, expression, dynamic);
                    let value = if do_not_escape {
                        value
                    } else {
                        self.escape_expression_recursive(value, false, false)
                    };
                    let value = self.select_scoped(container.span, select_name.as_deref(), value);
                    let value = if allocates && (dynamic || function_hole) {
                        self.scope_expression(container.span, value)
                    } else {
                        value
                    };
                    self.append_child_hole(template, container.span, value, markers, false);
                }
                JSXChild::Spread(spread) => {
                    let expression = spread.expression.clone_in(self.allocator);
                    let dynamic = self.classify().is_dynamic(None, &expression, false);
                    let allocates = self.hydratable && child_slot_allocates_ids(child);
                    let value = if dynamic {
                        self.arrow_return_expression(spread.span, expression)
                    } else {
                        expression
                    };
                    let value = if do_not_escape {
                        value
                    } else {
                        self.escape_expression_recursive(value, false, false)
                    };
                    let value = self.select_scoped(spread.span, select_name.as_deref(), value);
                    let value = if allocates && dynamic {
                        self.scope_expression(spread.span, value)
                    } else {
                        value
                    };
                    self.append_child_hole(template, spread.span, value, markers, false);
                }
            }
        }

        if let Some(children) = pseudo_child {
            self.append_pseudo_child(
                children,
                template,
                markers,
                do_not_escape,
                select_name.as_deref(),
            )?;
        }
        Ok(())
    }

    /// The `textContent`/`innerHTML` redirect travels through the same child
    /// pipeline as a synthesized expression container (Babel pushes it into
    /// `path.node.children`).
    fn append_pseudo_child(
        &mut self,
        children: AttrChildren<'a>,
        template: &mut SsrTemplate<'a>,
        markers: bool,
        element_do_not_escape: bool,
        select: Option<&str>,
    ) -> Result<()> {
        let AttrChildren {
            span,
            value,
            do_not_escape,
            groupable,
            marker_static,
            can_allocate_ids,
        } = children;
        let inner_html = do_not_escape;
        let do_not_escape = do_not_escape || element_do_not_escape;
        // Literal after folding — Babel's `getStaticExpression` text path.
        match &value {
            Expression::StringLiteral(literal) => {
                if inner_html {
                    template.push_opaque(&literal.value);
                } else if do_not_escape {
                    let text = literal.value.to_string();
                    template.current_mut().push_str(&text);
                } else {
                    template
                        .current_mut()
                        .push_str(&escape_html_text_expression(&literal.value));
                }
                return Ok(());
            }
            Expression::NumericLiteral(literal) => {
                template
                    .current_mut()
                    .push_str(&format_number(literal.value));
                return Ok(());
            }
            _ => {}
        }
        let dynamic = !marker_static && self.classify().is_dynamic(None, &value, false);
        // Only the `children` attribute redirect may take the `_$scope` id
        // reservation — it is a real insert on the client and scopes there
        // too. innerHTML/textContent/innerText values are opaque content (an
        // HTML/text string) the client applies as plain prop effects with no
        // owner; a scope here would reserve a hydration child id the client
        // never allocates, shifting every keyed sibling after it (#3015).
        let allocates =
            self.hydratable && can_allocate_ids && expression_can_return_hydratable_child(&value);
        // `children={fn}` is a deferred function hole like its child-position
        // twin; scope it so retry passes can't drift its owner ids.
        let function_hole = expression_is_function_shaped(&value);
        let value = self.dynamic_child_value(span, value, dynamic);
        let value = if do_not_escape {
            value
        } else {
            self.escape_expression_recursive(value, false, false)
        };
        let value = self.select_scoped(span, select, value);
        let value = if allocates && (dynamic || function_hole) {
            self.scope_expression(span, value)
        } else {
            value
        };
        self.append_child_hole(template, span, value, markers, groupable);
        Ok(())
    }

    /// Babel's dynamic-child wrap: conditionals route through
    /// `transformCondition` (hoisted memos become an IIFE), everything else
    /// gets a plain thunk. Non-dynamic values pass through untouched.
    fn dynamic_child_value(
        &mut self,
        span: Span,
        expression: Expression<'a>,
        dynamic: bool,
    ) -> Expression<'a> {
        if !dynamic {
            return expression;
        }
        if self.wrap_conditionals && is_condition_shape(&expression) {
            let transformed = transform_condition(self, span, expression, false);
            return transformed.into_expression(self.allocator, span);
        }
        self.arrow_return_expression(span, expression)
    }

    /// Hoists a child expression into a `_v$N` hole, boxing it with
    /// hydration markers when requested.
    fn append_child_hole(
        &mut self,
        template: &mut SsrTemplate<'a>,
        span: Span,
        value: Expression<'a>,
        markers: bool,
        group: bool,
    ) {
        let hole = self.hoist_expression(template, span, value, group, false);
        if markers {
            template.current_mut().push_str("<!--$-->");
            template.push_expr(hole);
            template.current_mut().push_str("<!--/-->");
        } else {
            template.push_expr(hole);
        }
    }

    fn ast(&self) -> AstBuilder<'a> {
        AstBuilder::new(self.allocator)
    }

    /// `_$ssr(_tmpl$N, ...values)` — values only attach for multi-part
    /// templates (Babel's `createTemplate` for SSR).
    fn ssr_call(
        &self,
        span: Span,
        template_local: &str,
        part_count: usize,
        values: std::vec::Vec<Expression<'a>>,
    ) -> Expression<'a> {
        let template_arg = Argument::Identifier(
            self.ast()
                .alloc_identifier_reference(span, self.ast().ident(template_local)),
        );
        let args = if part_count > 1 {
            self.ast().vec_from_iter(
                std::iter::once(template_arg).chain(values.into_iter().map(expression_to_argument)),
            )
        } else {
            self.ast().vec1(template_arg)
        };
        self.ast().expression_call(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident("_$ssr")),
            None,
            args,
            false,
        )
    }

    /// A candidate anchor's `ssrLinkClaim` hole (Babel's `linkEntries`
    /// emission): every attribute static → `_$ssrLinkClaim(_lk$N)` over the
    /// hoisted object, evaluated in argument position like a hydration key;
    /// else `_$ssrLinkClaim({ href: _lv$, rel: "noopener" })` built per
    /// render — a groupable thunk when any captured attribute hole is one (it
    /// must run after them), an eager call otherwise.
    fn ssr_link_claim_hole(
        &mut self,
        span: Span,
        entries: std::vec::Vec<(String, LinkValue)>,
        template: &mut SsrTemplate<'a>,
    ) -> Expression<'a> {
        self.uses_ssr_link_claim = true;
        if entries
            .iter()
            .all(|(_, value)| matches!(value, LinkValue::Static(_)))
        {
            let statics: std::vec::Vec<(String, String)> = entries
                .into_iter()
                .map(|(key, value)| match value {
                    LinkValue::Static(text) => (key, text),
                    LinkValue::Temp(..) => unreachable!("all entries are static"),
                })
                .collect();
            let name = self.register_link_attrs(&statics);
            let object = self
                .ast()
                .expression_identifier(span, self.ast().ident(&name));
            return self.helper_call(span, "_$ssrLinkClaim", vec![object]);
        }
        let mut dynamic = false;
        let mut properties = self.ast().vec();
        for (key, value) in entries {
            let value = match value {
                LinkValue::Static(text) => {
                    self.ast()
                        .expression_string_literal(span, self.ast().str(&text), None)
                }
                LinkValue::Temp(name, is_dynamic) => {
                    dynamic |= is_dynamic;
                    self.ast()
                        .expression_identifier(span, self.ast().ident(&name))
                }
            };
            properties.push(self.object_property(span, &key, value));
        }
        let object = self.ast().expression_object(span, properties);
        let call = self.helper_call(span, "_$ssrLinkClaim", vec![object]);
        if dynamic {
            template.grouped_claim = true;
            let arrow = self.arrow_return_expression(span, call);
            self.hoist_expression(template, span, arrow, true, false)
        } else {
            call
        }
    }

    /// `ssrIn(select, () => E)`, or for a thunk hole `() => ssrIn(select,
    /// () => B)`: a thunk runs later, inside `ssr()`, so its body takes the
    /// owner. Babel's `selectScoped`.
    fn select_scoped(
        &mut self,
        span: Span,
        select: Option<&str>,
        value: Expression<'a>,
    ) -> Expression<'a> {
        let Some(select) = select else {
            return value;
        };
        self.uses_ssr_in = true;
        // A zero-arg arrow whose body is one expression (or one `return`).
        let thunk_body = matches!(&value, Expression::ArrowFunctionExpression(arrow)
            if arrow.params.items.is_empty()
                && arrow.params.rest.is_none()
                && (arrow.is_expression()
                    || arrow.get_function_body().is_some_and(|body| matches!(
                        body.statements.as_slice(),
                        [Statement::ReturnStatement(ret)] if ret.argument.is_some()))));
        let wrap = |this: &Self, body: Expression<'a>| {
            let state = this
                .ast()
                .expression_identifier(span, this.ast().ident(select));
            let body = this.arrow_return_expression(span, body);
            this.helper_call(span, "_$ssrIn", vec![state, body])
        };
        if thunk_body {
            let body = self.unwrap_expression_arrow(value);
            let call = wrap(self, body);
            self.arrow_return_expression(span, call)
        } else {
            wrap(self, value)
        }
    }

    /// A compiled `<option>`'s select-value hole (Babel's `optionHole`):
    /// `ssrOption(value, select, own)` writes ` selected` when the option
    /// matches its select's bound value. `select` is the same-template
    /// select's state; without one the runtime reads the option's owner. The
    /// value is the `value` attribute, else the text content (whitespace
    /// collapsed); an option whose text is markup has no hole. `own` marks an
    /// option carrying `selected` itself. Returns the call and whether it
    /// reads anything dynamic (then it becomes a grouped thunk).
    fn option_hole(
        &mut self,
        element: &JSXElement<'a>,
        select: Option<&str>,
    ) -> Option<(Expression<'a>, bool)> {
        let span = element.span;
        let mut value: Option<Expression<'a>> = None;
        let mut own: Option<Expression<'a>> = None;
        let mut dynamic = false;
        let mut has_value = false;
        let one = |this: &Self| {
            this.ast().expression_numeric_literal(
                span,
                1.0,
                None,
                oxc_ast::ast::NumberBase::Decimal,
            )
        };
        for attr in &element.opening_element.attributes {
            let JSXAttributeItem::Attribute(attr) = attr else {
                continue;
            };
            let oxc_ast::ast::JSXAttributeName::Identifier(name) = &attr.name else {
                continue;
            };
            let name = name.name.as_str();
            if name != "value" && name != "selected" {
                continue;
            }
            if let Some(JSXAttributeValue::ExpressionContainer(container)) = &attr.value
                && matches!(container.expression, JSXExpression::EmptyExpression(_))
            {
                continue;
            }
            if name == "selected" {
                own = match &attr.value {
                    Some(JSXAttributeValue::ExpressionContainer(container)) => {
                        match &container.expression {
                            JSXExpression::BooleanLiteral(literal) => {
                                literal.value.then(|| one(self))
                            }
                            expression => {
                                dynamic = true;
                                Some(jsx_expression_to_expression(expression, self.allocator))
                            }
                        }
                    }
                    _ => Some(one(self)),
                };
                continue;
            }
            has_value = true;
            let text = match &attr.value {
                None => Some(String::new()),
                Some(JSXAttributeValue::StringLiteral(literal)) => {
                    Some(decode_jsx_attribute_entities(&literal.value))
                }
                Some(JSXAttributeValue::ExpressionContainer(container)) => {
                    self.static_jsx_expression_value(&container.expression)
                }
                _ => None,
            };
            value = Some(match text {
                Some(text) => {
                    self.ast()
                        .expression_string_literal(span, self.ast().str(&text), None)
                }
                None => {
                    let Some(JSXAttributeValue::ExpressionContainer(container)) = &attr.value
                    else {
                        return None;
                    };
                    dynamic = true;
                    jsx_expression_to_expression(&container.expression, self.allocator)
                }
            });
        }
        if !has_value {
            let mut text = String::new();
            let children = &element.children;
            for child in children {
                match child {
                    JSXChild::Text(t) => text.push_str(&decode_html_entities(&t.value)),
                    JSXChild::ExpressionContainer(container) => {
                        if matches!(container.expression, JSXExpression::EmptyExpression(_)) {
                            continue;
                        }
                        if let Some(lit) = self.static_jsx_expression_value(&container.expression) {
                            text.push_str(&lit);
                        } else if children.len() == 1 {
                            value = Some(jsx_expression_to_expression(
                                &container.expression,
                                self.allocator,
                            ));
                            dynamic = true;
                        } else {
                            return None;
                        }
                    }
                    _ => return None,
                }
            }
            if value.is_none() {
                let collapsed = text
                    .split_ascii_whitespace()
                    .collect::<std::vec::Vec<_>>()
                    .join(" ");
                value = Some(self.ast().expression_string_literal(
                    span,
                    self.ast().str(&collapsed),
                    None,
                ));
            }
        }
        self.uses_ssr_option = true;
        let mut args = vec![value.expect("set above")];
        if select.is_some() || own.is_some() {
            args.push(
                self.ast()
                    .expression_identifier(span, self.ast().ident(select.unwrap_or("undefined"))),
            );
        }
        if let Some(own) = own {
            args.push(own);
        }
        Some((self.helper_call(span, "_$ssrOption", args), dynamic))
    }

    fn ssr_hydration_key_call(&mut self, span: Span) -> Expression<'a> {
        self.uses_ssr_hydration_key = true;
        self.ast().expression_call(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident("_$ssrHydrationKey")),
            None,
            self.ast().vec(),
            false,
        )
    }

    fn scope_expression(&mut self, span: Span, value: Expression<'a>) -> Expression<'a> {
        self.uses_scope = true;
        self.ast().expression_call(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident("_$scope")),
            None,
            self.ast().vec1(expression_to_argument(value)),
            false,
        )
    }

    fn escape_expression(&mut self, span: Span, value: Expression<'a>) -> Expression<'a> {
        self.uses_escape = true;
        self.ast().expression_call(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident("_$escape")),
            None,
            self.ast().vec1(expression_to_argument(value)),
            false,
        )
    }

    fn escape_attribute_expression(&mut self, span: Span, value: Expression<'a>) -> Expression<'a> {
        self.uses_escape = true;
        self.ast().expression_call(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident("_$escape")),
            None,
            self.ast().vec_from_array([
                expression_to_argument(value),
                Argument::BooleanLiteral(self.ast().alloc_boolean_literal(span, true)),
            ]),
            false,
        )
    }

    /// Recursive port of Babel's SSR `escapeExpression`: literals pass (or
    /// escape statically with `escape_literals`), functions/templates/
    /// conditionals recurse into their result positions, native JSX marks
    /// pass-through (`wontEscape`), everything else wraps in `_$escape(...)`.
    fn escape_expression_recursive(
        &mut self,
        mut value: Expression<'a>,
        attr: bool,
        escape_literals: bool,
    ) -> Expression<'a> {
        let literals = if escape_literals {
            Literals::Escape
        } else {
            Literals::Top
        };
        self.escape_expression_in_place(&mut value, attr, literals);
        value
    }

    fn escape_expression_in_place(
        &mut self,
        value: &mut Expression<'a>,
        attr: bool,
        literals: Literals,
    ) {
        let escape_static = |text: &str| -> String {
            if attr {
                escape_html_attribute(text)
            } else {
                escape_html_text_expression(text)
            }
        };
        // A literal in a branch is the hole's value, which `_$ssr` and
        // `_$ssrAttribute` write as is, so branches escape literals.
        let branch = literals.branch();
        // A function's returns escape like branches, except for a function
        // value in an attribute: `_$ssrAttribute` stringifies its source, so
        // its literals stay as written at every depth.
        let returns = match literals {
            Literals::Top if attr => Literals::Keep,
            _ => branch,
        };
        let escape_literals = literals == Literals::Escape;
        match value {
            Expression::StringLiteral(literal) => {
                if escape_literals {
                    let escaped = escape_static(&literal.value);
                    *value = self.ast().expression_string_literal(
                        literal.span,
                        self.ast().str(&escaped),
                        None,
                    );
                }
            }
            Expression::NumericLiteral(_) => {}
            Expression::TemplateLiteral(template) if template.expressions.is_empty() => {
                if escape_literals {
                    let quasi = &template.quasis[0].value;
                    let text = quasi.cooked.as_deref().unwrap_or(quasi.raw.as_str());
                    let escaped = escape_static(text);
                    *value = self.ast().expression_string_literal(
                        template.span,
                        self.ast().str(&escaped),
                        None,
                    );
                }
            }
            Expression::ArrowFunctionExpression(arrow) => {
                if let Some(expression) = arrow.get_expression_mut() {
                    self.escape_expression_in_place(expression, attr, returns);
                } else if let Some(body) = arrow.get_function_body_mut() {
                    self.escape_body_returns(&mut body.statements, attr, returns);
                }
            }
            Expression::FunctionExpression(function) => {
                if let Some(body) = function.body.as_mut() {
                    self.escape_body_returns(&mut body.statements, attr, returns);
                }
            }
            Expression::TemplateLiteral(template) => {
                // Interpolations are escaped recursively. The static quasis
                // are not — `url("${x}")` would otherwise leave a raw `"`
                // inside style="..." / attr="...". Escape those parts at
                // compile time when this expression is landing in an attribute.
                if attr {
                    self.escape_template_quasis_for_attr(template);
                }
                for expression in template.expressions.iter_mut() {
                    self.escape_expression_in_place(expression, attr, literals);
                }
            }
            Expression::UnaryExpression(_) => {}
            // Only `+` writes its operands. No other operator gives a string.
            Expression::BinaryExpression(binary) => {
                if binary.operator == oxc_ast::ast::BinaryOperator::Addition {
                    self.escape_expression_in_place(&mut binary.left, attr, literals);
                    self.escape_expression_in_place(&mut binary.right, attr, literals);
                }
            }
            Expression::ConditionalExpression(conditional) => {
                self.escape_expression_in_place(&mut conditional.consequent, attr, branch);
                self.escape_expression_in_place(&mut conditional.alternate, attr, branch);
            }
            // `&&` keeps the cheaper short-circuit path; `||`/`??` escape the
            // selected result as a whole (default wrap below).
            Expression::LogicalExpression(logical)
                if logical.operator == oxc_ast::ast::LogicalOperator::And =>
            {
                self.escape_expression_in_place(&mut logical.right, attr, branch);
            }
            Expression::CallExpression(call)
                if matches!(
                    call.callee,
                    Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
                ) =>
            {
                // The call's result is the hole's value, so its returns
                // escape like branches.
                match &mut call.callee {
                    Expression::ArrowFunctionExpression(arrow) => {
                        if let Some(expression) = arrow.get_expression_mut() {
                            self.escape_expression_in_place(expression, attr, branch);
                        } else if let Some(body) = arrow.get_function_body_mut() {
                            self.escape_body_returns(&mut body.statements, attr, branch);
                        }
                    }
                    Expression::FunctionExpression(function) => {
                        if let Some(body) = function.body.as_mut() {
                            self.escape_body_returns(&mut body.statements, attr, branch);
                        }
                    }
                    _ => unreachable!("guarded by matches!"),
                }
            }
            Expression::JSXElement(element)
                if !is_component_name(&element.opening_element.name) =>
            {
                // The element compiles to a safe SSR node; the wrap would be
                // a runtime no-op (Babel's `wontEscape`).
                self.wont_escape_elements
                    .push(&**element as *const JSXElement<'a>);
            }
            Expression::JSXFragment(fragment) if fragment_will_self_escape(fragment) => {}
            _ => {
                let span = value.span();
                let placeholder = self.ast().expression_null_literal(span);
                let inner = std::mem::replace(value, placeholder);
                *value = if attr {
                    self.escape_attribute_expression(span, inner)
                } else {
                    self.escape_expression(span, inner)
                };
            }
        }
    }

    /// Escape static template-literal quasis in attribute position so
    /// `url("${x}")` cannot leave a raw `"` inside style="..." / attr="...".
    fn escape_template_quasis_for_attr(&self, template: &mut oxc_ast::ast::TemplateLiteral<'a>) {
        let specs: std::vec::Vec<Option<(String, String)>> = template
            .quasis
            .iter()
            .map(|quasi| {
                let src = quasi
                    .value
                    .cooked
                    .as_deref()
                    .unwrap_or(quasi.value.raw.as_str());
                let escaped = escape_html_attribute(src);
                if escaped == src {
                    None
                } else {
                    let raw = escaped
                        .replace('\\', "\\\\")
                        .replace('`', "\\`")
                        .replace("${", "\\${");
                    Some((escaped, raw))
                }
            })
            .collect();
        for (quasi, spec) in template.quasis.iter_mut().zip(specs) {
            let Some((cooked, raw)) = spec else {
                continue;
            };
            let cooked_atom = self.ast().str(&cooked);
            let raw_atom = self.ast().str(&raw);
            quasi.value.cooked = Some(cooked_atom);
            quasi.value.raw = raw_atom;
        }
    }

    /// Escapes the `return` arguments of a function body at any depth,
    /// without entering nested functions or classes.
    fn escape_body_returns(
        &mut self,
        statements: &mut ArenaVec<'a, Statement<'a>>,
        attr: bool,
        literals: Literals,
    ) {
        for statement in statements.iter_mut() {
            self.escape_statement_returns(statement, attr, literals);
        }
    }

    fn escape_statement_returns(
        &mut self,
        statement: &mut Statement<'a>,
        attr: bool,
        literals: Literals,
    ) {
        match statement {
            Statement::ReturnStatement(ret) => {
                if let Some(argument) = ret.argument.as_mut() {
                    self.escape_expression_in_place(argument, attr, literals);
                }
            }
            Statement::BlockStatement(block) => {
                self.escape_body_returns(&mut block.body, attr, literals);
            }
            Statement::IfStatement(statement) => {
                self.escape_statement_returns(&mut statement.consequent, attr, literals);
                if let Some(alternate) = statement.alternate.as_mut() {
                    self.escape_statement_returns(alternate, attr, literals);
                }
            }
            Statement::SwitchStatement(statement) => {
                for case in statement.cases.iter_mut() {
                    self.escape_body_returns(&mut case.consequent, attr, literals);
                }
            }
            Statement::TryStatement(statement) => {
                self.escape_body_returns(&mut statement.block.body, attr, literals);
                if let Some(handler) = statement.handler.as_mut() {
                    self.escape_body_returns(&mut handler.body.body, attr, literals);
                }
                if let Some(finalizer) = statement.finalizer.as_mut() {
                    self.escape_body_returns(&mut finalizer.body, attr, literals);
                }
            }
            Statement::ForStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            Statement::ForInStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            Statement::ForOfStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            Statement::WhileStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            Statement::DoWhileStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            Statement::LabeledStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            Statement::WithStatement(statement) => {
                self.escape_statement_returns(&mut statement.body, attr, literals);
            }
            _ => {}
        }
    }

    /// Babel's `inlineCallExpression`: zero-arg calls with simple callees
    /// unwrap to the callee, everything else wraps in a fresh thunk.
    fn inline_call_expression(&self, value: Expression<'a>) -> Expression<'a> {
        if let Some(thunk) = zero_arg_call_thunk(&value, self.allocator) {
            return thunk;
        }
        let span = value.span();
        self.arrow_return_expression(span, value)
    }

    /// An arrow with a single-return (or expression) body exposes that body
    /// expression; anything else stays whole. Used for `ssrGroup` bodies and
    /// the fragment escape wrap.
    fn unwrap_expression_arrow(&self, init: Expression<'a>) -> Expression<'a> {
        let Expression::ArrowFunctionExpression(arrow) = init else {
            return init;
        };
        let mut arrow = arrow.unbox();
        if arrow.params.items.is_empty() {
            if arrow.is_expression() {
                return arrow.body.into_expression();
            }
            let body = arrow
                .get_function_body_mut()
                .expect("block arrow has a function body");
            if body.statements.len() == 1 {
                let statement = body.statements.pop().expect("length checked");
                match statement {
                    Statement::ReturnStatement(ret) if ret.argument.is_some() => {
                        return ret.unbox().argument.expect("checked in guard");
                    }
                    other => body.statements.push(other),
                }
            }
        }
        Expression::ArrowFunctionExpression(self.ast().alloc(arrow))
    }

    fn helper_call(
        &self,
        span: Span,
        name: &str,
        args: std::vec::Vec<Expression<'a>>,
    ) -> Expression<'a> {
        self.call_expression(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident(name)),
            args,
        )
    }

    fn call_expression(
        &self,
        span: Span,
        callee: Expression<'a>,
        args: std::vec::Vec<Expression<'a>>,
    ) -> Expression<'a> {
        self.ast().expression_call(
            span,
            callee,
            None,
            self.ast()
                .vec_from_iter(args.into_iter().map(expression_to_argument)),
            false,
        )
    }

    fn object_property(
        &self,
        span: Span,
        name: &str,
        value: Expression<'a>,
    ) -> ObjectPropertyKind<'a> {
        object_property(self.allocator, span, name, value)
    }

    fn object_getter_property(
        &self,
        span: Span,
        name: &str,
        value: Expression<'a>,
    ) -> ObjectPropertyKind<'a> {
        object_getter_property(self.allocator, span, name, value)
    }

    pub(crate) fn capture_this_expression(&mut self, span: Span) -> Expression<'a> {
        let name = if let Some(name) = &self.pending_this_capture {
            let name = name.clone();
            self.current_this_capture = Some(name.clone());
            name
        } else {
            let name = crate::shared::utils::next_unique_local(
                "_self",
                &mut self.this_index,
                &self.bindings,
            );
            self.pending_this_capture = Some(name.clone());
            self.current_this_capture = Some(name.clone());
            name
        };
        self.ast()
            .expression_identifier(span, self.ast().ident(&name))
    }

    pub(crate) fn take_this_capture_statement(&mut self, span: Span) -> Option<Statement<'a>> {
        let name = self.pending_this_capture.take()?;
        Some(self.const_statement(span, &name, self.ast().expression_this(span)))
    }

    pub(crate) fn clear_this_capture_context(&mut self) {
        self.current_this_capture = None;
    }

    fn const_statement(&self, span: Span, name: &str, init: Expression<'a>) -> Statement<'a> {
        variable_statement(
            self.allocator,
            span,
            oxc_ast::ast::VariableDeclarationKind::Const,
            name,
            init,
        )
    }

    fn import_named(&self, imported: &str, local: &str) -> Statement<'a> {
        import_named(self.allocator, self.module_name, imported, local)
    }
}

/// Babel's getter-body extraction for dynamic component children:
/// `memo(fn)`-style calls unwrap to `fn`'s body, plain functions to their
/// body, anything else becomes `return value;`.
fn component_children_getter_statements<'a>(
    allocator: &'a Allocator,
    span: Span,
    value: Expression<'a>,
) -> ArenaVec<'a, Statement<'a>> {
    let ast = AstBuilder::new(allocator);
    match value {
        Expression::CallExpression(call)
            if matches!(
                call.arguments.first(),
                Some(Argument::ArrowFunctionExpression(_) | Argument::FunctionExpression(_))
            ) =>
        {
            let first = call
                .unbox()
                .arguments
                .into_iter()
                .next()
                .expect("first argument checked above");
            match first {
                Argument::ArrowFunctionExpression(arrow) => {
                    let arrow = arrow.unbox();
                    crate::shared::ast::arrow_body_statements(allocator, span, arrow.body)
                }
                Argument::FunctionExpression(function) => match function.unbox().body {
                    Some(body) => function_body_statements(allocator, span, false, body),
                    None => ast.vec(),
                },
                _ => unreachable!("argument shape checked above"),
            }
        }
        Expression::ArrowFunctionExpression(arrow) => {
            let arrow = arrow.unbox();
            crate::shared::ast::arrow_body_statements(allocator, span, arrow.body)
        }
        Expression::FunctionExpression(function) => match function.unbox().body {
            Some(body) => function_body_statements(allocator, span, false, body),
            None => ast.vec(),
        },
        other => ast.vec1(ast.statement_return(span, Some(other))),
    }
}

impl<'a> crate::shared::refs::RefPropertyContext<'a> for AstSsrTransform<'a, '_> {
    fn allocator(&self) -> &'a Allocator {
        self.allocator
    }

    fn is_const_ref_binding(&self, name: &str) -> bool {
        self.bindings.is_const(name)
    }

    fn next_ref_id(&mut self) -> String {
        AstSsrTransform::next_ref_id(self)
    }

    fn mark_uses_apply_ref(&mut self) {
        self.uses_apply_ref = true;
    }
}

impl<'a> ComponentPropContext<'a> for AstSsrTransform<'a, '_> {
    fn allocator(&self) -> &'a Allocator {
        self.allocator
    }

    fn ast(&self) -> AstBuilder<'a> {
        self.ast()
    }

    fn mark_merge_props(&mut self) {
        self.uses_merge_props = true;
    }

    fn call_identifier(
        &self,
        span: Span,
        callee: &str,
        args: std::vec::Vec<Expression<'a>>,
    ) -> Expression<'a> {
        self.call_expression(
            span,
            self.ast()
                .expression_identifier(span, self.ast().ident(callee)),
            args,
        )
    }

    fn arrow_return_expression(&self, span: Span, value: Expression<'a>) -> Expression<'a> {
        arrow_return_expression(self.allocator, span, value)
    }

    fn object_property(
        &self,
        span: Span,
        name: &str,
        value: Expression<'a>,
    ) -> ObjectPropertyKind<'a> {
        self.object_property(span, name, value)
    }

    fn object_getter_property(
        &self,
        span: Span,
        name: &str,
        value: Expression<'a>,
    ) -> ObjectPropertyKind<'a> {
        self.object_getter_property(span, name, value)
    }
}

impl<'a> ComponentCalleeContext<'a> for AstSsrTransform<'a, '_> {
    fn ast(&self) -> AstBuilder<'a> {
        self.ast()
    }

    fn is_built_in(&self, name: &str) -> bool {
        self.built_ins.iter().any(|built_in| built_in == name)
    }

    fn register_built_in(&mut self, name: &str) {
        if !self
            .built_in_imports
            .iter()
            .any(|built_in| built_in == name)
        {
            self.built_in_imports.push(name.to_string());
        }
    }

    fn is_builtin_shadowed(&self, span: Span) -> bool {
        self.bindings.is_builtin_shadowed(span)
    }

    fn capture_this_callee(&mut self, span: Span) -> Result<Expression<'a>> {
        Ok(self.capture_this_expression(span))
    }
}

impl<'a> AstSsrTransform<'a, '_> {
    pub(crate) fn process_statements(&mut self, statements: &mut ArenaVec<'a, Statement<'a>>) {
        self.statement_depth += 1;
        self.bindings
            .enter_scope(crate::shared::bindings::BindingScopeKind::Block);
        let mut body = ArenaVec::new_in(&self.allocator);
        for mut statement in statements.drain(..) {
            if self.error.is_some() {
                body.push(statement);
                continue;
            }
            self.bindings.collect(&statement);
            // JSX roots sitting directly in `return <jsx/>` / `var x = <jsx/>`
            // emit their hoisted declarations as `var` statements before the
            // parent statement (Babel's `isReturnArg || isVarInit`).
            let recorded = record_statement_jsx_spans(&statement, &mut self.statement_jsx_spans);
            let declarator_jsx_spans = statement_variable_declaration(&mut statement)
                .map(|(declaration, _)| {
                    declaration
                        .declarations
                        .iter()
                        .map(|declarator| declarator.init.as_ref().and_then(statement_jsx_span))
                        .collect::<std::vec::Vec<_>>()
                })
                .unwrap_or_default();
            self.visit_statement(&mut statement);
            self.statement_jsx_spans
                .truncate(self.statement_jsx_spans.len() - recorded);
            // Babel replaces a JSX root in place and immediately re-enters the
            // replacement, so raw JSX left inside the statement itself (spread
            // getters on an `ssrElement` call) lowers now; JSX deferred into
            // the hoisted closures below waits for the container-end pass.
            if self.jsx_root_span.is_none() {
                let was_deferring = self.deferring;
                self.deferring = true;
                crate::shared::transform::lower_deferred_jsx_statements(
                    self,
                    std::slice::from_mut(&mut statement),
                );
                self.deferring = was_deferring;
            }
            // While a JSX root is mid-lowering, function bodies visited inside
            // it recurse here; the capture belongs to the statement containing
            // the root (Babel's `getStatementParent().insertBefore`), so leave
            // it pending for the outer level. The same applies while the
            // deferred pass re-enters getter bodies.
            if self.jsx_root_span.is_none()
                && !self.deferring
                && matches!(
                    self.function_parent_stack.last(),
                    Some(crate::shared::transform::FunctionParentKind::ClassMethod)
                )
                && let Some(capture) = self.take_this_capture_statement(statement.span())
            {
                body.push(capture);
                self.clear_this_capture_context();
            }
            let pending = std::mem::take(&mut self.pending_statements);
            let pending_spans = std::mem::take(&mut self.pending_jsx_spans);
            let mut split = 0;
            for (pending, span) in pending.into_iter().zip(pending_spans) {
                // Setup for JSX in a later declarator reads the declarators
                // before it (`const a = 1, b = <p>{a}</p>`): they split into
                // their own statement ahead of it.
                let position = declarator_jsx_spans.iter().position(|s| *s == Some(span));
                if let Some(position) = position
                    && position > split
                    && let Some((declaration, exported)) =
                        statement_variable_declaration(&mut statement)
                {
                    let before = self
                        .ast()
                        .vec_from_iter(declaration.declarations.drain(..position - split));
                    body.push(self.ast().split_declaration_statement(
                        declaration.span,
                        declaration.kind,
                        before,
                        exported,
                    ));
                    split = position;
                }
                body.push(pending);
            }
            body.push(statement);
        }
        // Hoisted closures joined Babel's container-level queue when they were
        // inserted, so JSX deferred into them lowers only after every
        // statement in this body has processed its own roots.
        if self.jsx_root_span.is_none() {
            let was_deferring = self.deferring;
            self.deferring = true;
            crate::shared::transform::lower_deferred_jsx_statements(self, &mut body);
            self.deferring = was_deferring;
        }
        self.bindings.exit_scope();
        *statements = body;
        self.statement_depth -= 1;
    }

    pub(crate) fn lower_class_field_value(
        &mut self,
        span: Span,
        value: Expression<'a>,
    ) -> Expression<'a> {
        if let Expression::ArrowFunctionExpression(mut arrow) = value {
            if arrow.is_expression() {
                let placeholder = self.ast().expression_null_literal(span);
                let mut expression = std::mem::replace(
                    arrow
                        .get_expression_mut()
                        .expect("expression arrow has an expression body"),
                    placeholder,
                );
                // The arrow is the JSX root's function parent — keep it on
                // the stack so the root-completion wrap doesn't fire and
                // the capture lands at the top of the arrow body instead.
                // Its var scope collects the expression-position `_v$`
                // hoists (Babel's `scope.push` targets the arrow).
                self.function_parent_stack
                    .push(crate::shared::transform::FunctionParentKind::Arrow);
                self.bindings
                    .enter_scope(crate::shared::bindings::BindingScopeKind::Function);
                self.bindings.declare_function_params(&arrow.params);
                self.push_var_scope(VarScopeKind::Collector);
                self.visit_expression(&mut expression);
                let vars = self.pop_var_scope();
                self.bindings.exit_scope();
                self.function_parent_stack.pop();
                let mut statements = self.ast().vec();
                if let Some(capture) = self.take_this_capture_statement(span) {
                    statements.push(capture);
                    self.clear_this_capture_context();
                }
                statements.extend(self.bare_var_declaration(&vars));
                statements.push(self.ast().statement_return(span, Some(expression)));
                arrow.body = self
                    .ast()
                    .arrow_function_body_block(self.ast().function_body(
                        span,
                        self.ast().vec(),
                        statements,
                    ));
                return Expression::ArrowFunctionExpression(arrow);
            }
            return Expression::ArrowFunctionExpression(arrow);
        }

        let mut value = value;
        // A root inside the initializer wraps in a capture IIFE here as at
        // module level, but Babel emits that IIFE too (no statement to insert
        // the capture before), so it is a real function parent for the props
        // pass — don't record it as transparent.
        let was_in_class_field = std::mem::replace(&mut self.in_class_field, true);
        self.visit_expression(&mut value);
        self.in_class_field = was_in_class_field;
        if let Some(capture) = self.take_this_capture_statement(span) {
            let mut statements = self.ast().vec();
            statements.push(capture);
            statements.push(self.ast().statement_return(span, Some(value)));
            let arrow = self.arrow_iife(span, statements);
            self.clear_this_capture_context();
            self.call_expression(span, arrow, std::vec::Vec::new())
        } else {
            value
        }
    }

    fn arrow_iife(&self, span: Span, statements: ArenaVec<'a, Statement<'a>>) -> Expression<'a> {
        arrow_iife(self.allocator, span, statements)
    }
}

impl<'a> ConditionBuilder<'a> for AstSsrTransform<'a, '_> {
    fn condition_allocator(&self) -> &'a Allocator {
        self.allocator
    }

    fn memo_wrapper_enabled(&self) -> bool {
        self.memo_wrapper.is_some()
    }

    fn register_memo(&mut self) -> String {
        self.uses_memo = true;
        self.memo_wrapper_local()
    }

    fn next_condition_id(&mut self) -> String {
        crate::shared::utils::next_unique_local("_c", &mut self.condition_index, &self.bindings)
    }

    fn classify(&self) -> Classify<'_> {
        AstSsrTransform::classify(self)
    }
}

impl<'a> crate::shared::mode_lower::ModeLower<'a> for AstSsrTransform<'a, '_> {
    fn source(&self) -> &str {
        self.source
    }

    fn wrap_conditionals_enabled(&self) -> bool {
        self.wrap_conditionals
    }

    /// Fragment children are top-level roots: native elements get hydration
    /// keys and their own attribute grouping.
    fn lower_child_element(&mut self, element: &JSXElement<'a>) -> Result<Expression<'a>> {
        self.lower_element_impl(element, true)
    }

    fn memo_wrap_dynamic_child(&mut self, span: Span, thunk: Expression<'a>) -> Expression<'a> {
        self.memo_wrap_fragment_child(span, thunk)
    }
}

/// How `escape_expression_in_place` treats a string literal it reaches.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Literals {
    /// The hole itself: the caller escapes a literal when it inlines it
    /// into the template, so it stays as written here.
    Top,
    /// A position whose value the runtime writes as is: escape it.
    Escape,
    /// Inside a function value in an attribute: `_$ssrAttribute`
    /// stringifies the function's source, so literals stay as written.
    Keep,
}

impl Literals {
    /// The mode for a branch of a conditional or the right side of `&&`.
    fn branch(self) -> Literals {
        match self {
            Literals::Keep => Literals::Keep,
            _ => Literals::Escape,
        }
    }
}

/// One attribute of a spread element, as `spread_prop_property` classifies
/// it.
enum SpreadProp<'a> {
    /// A property of the running source object.
    Source(ObjectPropertyKind<'a>),
    /// An attribute after the last spread: its key (skipped on every source)
    /// and what it contributes to the attribute string.
    Tail(String, TailPart<'a>),
}

/// A piece of a spread element's attribute string (Babel's `tail` array).
enum TailPart<'a> {
    /// Fixed markup (`""` for a `false` static).
    Text(String),
    /// `ssrElementAttribute("key", expr)`, evaluated when `ssrElement` calls
    /// the thunk.
    Dynamic(Expression<'a>),
}

impl<'a> AstSsrTransform<'a, '_> {
    /// What an attribute after an element's last spread contributes to
    /// `ssrElement`'s attribute string. A static is written as the template
    /// path writes the same attribute (`append_planned_attribute`'s static
    /// branches): a bare or `true` attribute as ` key`, a string or number as
    /// ` key="value"` with the value attribute-escaped and class/style
    /// whitespace normalized, `false` as nothing. An expression is
    /// `ssrElementAttribute("key", expr)` — the spread walk's rules for one
    /// key, evaluated when `ssrElement` calls the thunk. `None` when the
    /// attribute is content rather than markup and must stay a source: a
    /// child property (`innerHTML`, `textContent`, `children`), a textarea's
    /// value (its text content on the server), a reserved namespace, or a JSX
    /// value. Babel: `tailAttribute`.
    fn tail_attribute(
        &mut self,
        tag_name: &str,
        key: &str,
        attr: &oxc_ast::ast::JSXAttribute<'a>,
    ) -> Option<TailPart<'a>> {
        if child_properties(key)
            || key == "$ServerOnly"
            || (tag_name == "textarea" && (key == "value" || key == "defaultValue"))
            || matches!(&attr.name, oxc_ast::ast::JSXAttributeName::NamespacedName(name)
                if reserved_namespace(&name.namespace.name))
        {
            return None;
        }
        let mut markup = String::new();
        match &attr.value {
            None => markup.push_str(&format!(" {key}")),
            Some(JSXAttributeValue::StringLiteral(value)) => {
                let text = normalize_static_attribute_value(
                    key,
                    &decode_jsx_attribute_entities(&value.value),
                );
                append_ssr_static_attribute(&mut markup, key, &text);
            }
            Some(JSXAttributeValue::ExpressionContainer(container)) => {
                match &container.expression {
                    JSXExpression::BooleanLiteral(literal) => {
                        if literal.value {
                            markup.push_str(&format!(" {key}"));
                        }
                    }
                    JSXExpression::StringLiteral(literal) => {
                        let text = normalize_static_attribute_value(key, &literal.value);
                        append_ssr_static_attribute(&mut markup, key, &text);
                    }
                    JSXExpression::NumericLiteral(literal) => {
                        let text =
                            normalize_static_attribute_value(key, &format_number(literal.value));
                        append_ssr_static_attribute(&mut markup, key, &text);
                    }
                    JSXExpression::EmptyExpression(_)
                    | JSXExpression::JSXElement(_)
                    | JSXExpression::JSXFragment(_) => return None,
                    expression => {
                        let expression = expression
                            .as_expression()
                            .expect("non-empty JSX expression")
                            .clone_in(self.allocator);
                        self.uses_ssr_element_attribute = true;
                        let span = attr.span;
                        let callee = self
                            .ast()
                            .expression_identifier(span, self.ast().ident("_$ssrElementAttribute"));
                        let args = self.ast().vec_from_array([
                            expression_to_argument(self.ast().expression_string_literal(
                                span,
                                self.ast().str(key),
                                None,
                            )),
                            expression_to_argument(expression),
                        ]);
                        return Some(TailPart::Dynamic(
                            self.ast().expression_call(span, callee, None, args, false),
                        ));
                    }
                }
            }
            Some(JSXAttributeValue::Element(_) | JSXAttributeValue::Fragment(_)) => return None,
        }
        Some(TailPart::Text(
            crate::shared::utils::ascii_attribute_markup(markup),
        ))
    }

    /// The attribute-string argument for a tail: a string literal when every
    /// part is fixed, else `() => "…" + ssrElementAttribute(…) + …`.
    /// `refs` (a spread element's ref expressions, #4081) run after the
    /// tail's markup: `() => (ref, "markup")` for static markup, `() =>
    /// markup + (ref, "")` for a dynamic one.
    fn tail_markup(
        &self,
        span: Span,
        tail: std::vec::Vec<TailPart<'a>>,
        refs: std::vec::Vec<Expression<'a>>,
    ) -> Expression<'a> {
        let ast = self.ast();
        if tail.iter().all(|part| matches!(part, TailPart::Text(_))) {
            let text: String = tail
                .into_iter()
                .map(|part| match part {
                    TailPart::Text(text) => text,
                    TailPart::Dynamic(_) => unreachable!("all parts are text"),
                })
                .collect();
            let text = ast.expression_string_literal(span, ast.str(&text), None);
            if refs.is_empty() {
                return text;
            }
            let mut sequence = ast.vec_from_iter(refs);
            sequence.push(text);
            return crate::shared::ast::concise_arrow_thunk(
                self.allocator,
                span,
                ast.expression_sequence(span, sequence),
            );
        }
        let mut concat: Option<Expression<'a>> = None;
        for part in tail {
            let expression = match part {
                TailPart::Text(text) => ast.expression_string_literal(span, ast.str(&text), None),
                TailPart::Dynamic(expression) => expression,
            };
            concat = Some(match concat {
                Some(left) => ast.expression_binary(
                    span,
                    left,
                    oxc_ast::ast::BinaryOperator::Addition,
                    expression,
                ),
                None => expression,
            });
        }
        let mut concat = concat.expect("a tail has at least one part");
        if !refs.is_empty() {
            let mut sequence = ast.vec_from_iter(refs);
            sequence.push(ast.expression_string_literal(span, ast.str(""), None));
            concat = ast.expression_binary(
                span,
                concat,
                oxc_ast::ast::BinaryOperator::Addition,
                ast.expression_sequence(span, sequence),
            );
        }
        crate::shared::ast::concise_arrow_thunk(self.allocator, span, concat)
    }
}

/// Does evaluating `expression` call anything? A function's body does not
/// run. Babel: `callsOutsideFunctions`.
fn calls_outside_functions(expression: &Expression<'_>) -> bool {
    use oxc_ast_visit::Visit;

    struct CallFinder {
        found: bool,
    }
    impl<'b> Visit<'b> for CallFinder {
        fn visit_call_expression(&mut self, _it: &oxc_ast::ast::CallExpression<'b>) {
            self.found = true;
        }
        fn visit_import_expression(&mut self, _it: &oxc_ast::ast::ImportExpression<'b>) {
            self.found = true;
        }
        fn visit_new_expression(&mut self, _it: &oxc_ast::ast::NewExpression<'b>) {
            self.found = true;
        }
        fn visit_tagged_template_expression(
            &mut self,
            _it: &oxc_ast::ast::TaggedTemplateExpression<'b>,
        ) {
            self.found = true;
        }
        fn visit_function(
            &mut self,
            _it: &oxc_ast::ast::Function<'b>,
            _flags: oxc_syntax::scope::ScopeFlags,
        ) {
        }
        fn visit_arrow_function_expression(
            &mut self,
            _it: &oxc_ast::ast::ArrowFunctionExpression<'b>,
        ) {
        }
    }
    let mut finder = CallFinder { found: false };
    finder.visit_expression(expression);
    finder.found
}

/// The first argument of a call to the runtime helper `name` (`Some(None)`
/// without arguments); `None` for any other expression.
fn helper_call_argument<'s, 'a>(
    init: &'s Expression<'a>,
    name: &str,
) -> Option<Option<&'s Expression<'a>>> {
    let Expression::CallExpression(call) = init else {
        return None;
    };
    matches!(&call.callee, Expression::Identifier(callee) if callee.name == name)
        .then(|| call.arguments.first().and_then(Argument::as_expression))
}

/// A `() => value` that `unwrap_expression_arrow` reduces to `value`.
fn is_return_thunk(init: &Expression<'_>) -> bool {
    let Expression::ArrowFunctionExpression(arrow) = init else {
        return false;
    };
    if arrow.r#async || !arrow.params.items.is_empty() || arrow.params.rest.is_some() {
        return false;
    }
    arrow.is_expression()
        || arrow.get_function_body().is_some_and(|body| {
            body.directives.is_empty()
                && matches!(
                    body.statements.as_slice(),
                    [Statement::ReturnStatement(ret)] if ret.argument.is_some()
                )
        })
}

/// Serializes a static SSR attribute value: empty values become bare
/// attributes; everything else is quoted with attribute-position escaping,
/// mirroring the Babel plugin's SSR serializer.
fn append_ssr_static_attribute(template: &mut String, name: &str, value: &str) {
    if value.is_empty() {
        template.push_str(&format!(" {name}"));
    } else {
        template.push_str(&format!(" {}=\"{}\"", name, escape_html_attribute(value)));
    }
}

/// Records a candidate anchor's static link attribute for its hole.
fn record_link_static(
    link_entries: &mut Option<std::vec::Vec<(String, LinkValue)>>,
    key: &str,
    value: String,
) {
    link_entries
        .as_mut()
        .expect("link entries exist for a link attribute")
        .push((key.to_string(), LinkValue::Static(value)));
}

/// The compile-time value of a planned link attribute, as Babel's
/// `staticAttributeValue` sees it: `Some(None)` for a bare attribute (or
/// `={true}`), `Some(Some(text))` for a literal, `None` when dynamic. A
/// `={false}` omits the attribute and reports as absent (`Some(None)` with
/// `omitted`).
enum LinkStatic {
    Bare,
    Text(String),
    Omitted,
}

fn link_static_value(value: &PlanValue<'_>) -> Option<LinkStatic> {
    match value {
        PlanValue::None => Some(LinkStatic::Bare),
        PlanValue::Literal(text) => Some(LinkStatic::Text(text.clone())),
        PlanValue::Expr(Expression::StringLiteral(literal)) => {
            Some(LinkStatic::Text(literal.value.to_string()))
        }
        PlanValue::Expr(Expression::NumericLiteral(literal)) => {
            Some(LinkStatic::Text(format_number(literal.value)))
        }
        PlanValue::Expr(Expression::BooleanLiteral(literal)) => Some(if literal.value {
            LinkStatic::Bare
        } else {
            LinkStatic::Omitted
        }),
        PlanValue::Expr(_) => None,
    }
}

/// Whether an anchor (the template path's, no spread) gets the
/// `ssrLinkClaim` hole (Babel's `isLinkClaimCandidate`, solidjs/solid#3878):
/// it has an `href`, and nothing the compiler can see rules it out as the
/// current page — the anchors a link handler would answer `""` for however
/// the request looks. A static non-empty `target`, a `download`, a `rel`
/// naming `external`, an author-written `aria-current` (hers to keep), an
/// empty href or one with a non-HTTP scheme (`mailto:`, `tel:`,
/// `javascript:` …) get no hole and no per-render call; a dynamic value in
/// any of these positions is the handler's to judge at runtime. `http:` /
/// `https:` (and a protocol-relative `//host`) may still be this origin —
/// only the handler, which knows the request, can say.
fn is_link_claim_candidate(plans: &[AttrPlan<'_>]) -> bool {
    let mut href = false;
    for plan in plans {
        let key = plan.key.as_str();
        if !is_link_attribute(key) {
            continue;
        }
        let value = link_static_value(&plan.value);
        if key == "href" {
            if matches!(value, Some(LinkStatic::Omitted)) {
                continue;
            }
            href = true;
            match value {
                None => continue,
                // bare `href`, `href=""`, `href={true}`: an empty href is no link
                Some(LinkStatic::Bare) => return false,
                Some(LinkStatic::Text(text)) => {
                    if text.is_empty() {
                        return false;
                    }
                    if let Some(scheme) = href_scheme(&text) {
                        let scheme = scheme.to_ascii_lowercase();
                        if scheme != "http" && scheme != "https" {
                            return false;
                        }
                    }
                }
                Some(LinkStatic::Omitted) => unreachable!("handled above"),
            }
            continue;
        }
        // A dynamic value is the handler's to judge; `={false}` omits the
        // attribute.
        let value = match value {
            None | Some(LinkStatic::Omitted) => continue,
            Some(value) => value,
        };
        match key {
            // A bare `target`, `target=""` or `target={true}` is the empty
            // target — still a link.
            "target" => {
                if let LinkStatic::Text(text) = &value
                    && !text.is_empty()
                {
                    return false;
                }
            }
            "rel" => {
                if let LinkStatic::Text(text) = &value
                    && text.split_whitespace().any(|token| token == "external")
                {
                    return false;
                }
            }
            // Present in any form: a download, or the author's own current
            // marker.
            "download" | "aria-current" => return false,
            // `link`: the explicit-links opt-in marker — the handler reads it.
            _ => {}
        }
    }
    href
}

/// The URL scheme at the start of an href (`^[a-zA-Z][a-zA-Z0-9+.-]*:`),
/// without the colon.
fn href_scheme(href: &str) -> Option<&str> {
    let bytes = href.as_bytes();
    if bytes.is_empty() || !bytes[0].is_ascii_alphabetic() {
        return None;
    }
    let end = bytes
        .iter()
        .position(|b| !(b.is_ascii_alphanumeric() || matches!(b, b'+' | b'.' | b'-')))?;
    (bytes[end] == b':').then(|| &href[..end])
}

/// Babel `t.isLiteral` over the shapes the SSR attribute inline branch can
/// see after escaping/serialization.
fn is_literal_expression(value: &Expression<'_>) -> bool {
    matches!(
        value,
        Expression::StringLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::BooleanLiteral(_)
            | Expression::NullLiteral(_)
            | Expression::BigIntLiteral(_)
            | Expression::RegExpLiteral(_)
            | Expression::TemplateLiteral(_)
    )
}

/// Port of Babel's `fragmentWillSelfEscape`: predicts whether a fragment
/// compiles to a single runtime value for which an outer `_$escape(...)`
/// wrap is a guaranteed no-op. The one such shape is `<><native /></>`,
/// which compiles to an `_$ssr` node. A single expression child compiles
/// to a memo the runtime's `escape` defers into, so its hole keeps the wrap.
fn fragment_will_self_escape(fragment: &JSXFragment<'_>) -> bool {
    let mut only: Option<&JSXElement<'_>> = None;
    for child in &fragment.children {
        match child {
            JSXChild::Text(text) => {
                if trim_jsx_text(&text.value).is_empty() {
                    continue;
                }
                return false;
            }
            JSXChild::ExpressionContainer(container)
                if matches!(container.expression, JSXExpression::EmptyExpression(_)) =>
            {
                continue;
            }
            JSXChild::Element(element) => {
                if only.is_some() {
                    return false;
                }
                only = Some(element);
            }
            _ => return false,
        }
    }
    only.is_some_and(|element| !is_component_name(&element.opening_element.name))
}

fn statement_jsx_span(expression: &Expression<'_>) -> Option<Span> {
    match expression {
        Expression::ParenthesizedExpression(inner) => statement_jsx_span(&inner.expression),
        Expression::JSXElement(element) => Some(element.span),
        _ => None,
    }
}

/// The variable declaration a statement is, directly or under `export`.
fn statement_variable_declaration<'s, 'a>(
    statement: &'s mut Statement<'a>,
) -> Option<(&'s mut oxc_ast::ast::VariableDeclaration<'a>, bool)> {
    match statement {
        Statement::VariableDeclaration(declaration) => Some((declaration, false)),
        Statement::ExportDeclaration(export) => match &mut export.declaration {
            oxc_ast::ast::Declaration::VariableDeclaration(declaration) => {
                Some((declaration, true))
            }
            _ => None,
        },
        _ => None,
    }
}

/// Records the spans of JSX elements in statement position — direct `return`
/// arguments and variable-declarator inits, unwrapping parentheses.
fn record_statement_jsx_spans(statement: &Statement<'_>, spans: &mut std::vec::Vec<Span>) -> usize {
    let jsx_span = statement_jsx_span;
    let mut count = 0;
    match statement {
        Statement::ReturnStatement(ret) => {
            if let Some(span) = ret.argument.as_ref().and_then(jsx_span) {
                spans.push(span);
                count += 1;
            }
        }
        Statement::VariableDeclaration(declaration) => {
            for declarator in &declaration.declarations {
                if let Some(span) = declarator.init.as_ref().and_then(jsx_span) {
                    spans.push(span);
                    count += 1;
                }
            }
        }
        Statement::ExportDeclaration(export) => {
            if let oxc_ast::ast::Declaration::VariableDeclaration(declaration) = &export.declaration
            {
                for declarator in &declaration.declarations {
                    if let Some(span) = declarator.init.as_ref().and_then(jsx_span) {
                        spans.push(span);
                        count += 1;
                    }
                }
            }
        }
        _ => {}
    }
    count
}
