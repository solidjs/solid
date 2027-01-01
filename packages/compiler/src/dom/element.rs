use crate::error::Result;
use oxc_allocator::{Allocator, CloneIn};
use oxc_ast::ast::{
    AssignmentOperator, AssignmentTarget, Expression, JSXElement, JSXExpression, Statement,
};

use crate::dom::attrs::CloseTagContext;
use crate::dom::template::DomTemplateState;
use crate::shared::ast_builder::AstBuilder;
use crate::shared::bindings::BindingTable;
use crate::shared::component::lower_component_with_setup;
use crate::shared::utils::{
    StaticValue, element_name, is_component_name, is_void_element, static_jsx_expression,
};

pub(crate) struct AstDomTransform<'a, 'source> {
    pub(crate) allocator: &'a Allocator,
    pub(crate) source: &'source str,
    pub(crate) module_name: &'source str,
    pub(crate) hydratable: bool,
    pub(crate) dev: bool,
    /// See `DomTransformConfig::stateful_property_checks`.
    pub(crate) stateful_property_checks: bool,
    pub(crate) component_names: bool,
    /// Babel's `sourceNames.bindings` on DOM output: compiled binding
    /// effects carry the target they write as a trailing options argument.
    pub(crate) binding_names: bool,
    /// Babel's `sourceNames.locations`: the root-relative path every
    /// location string of this module starts with; `None` when the kind is
    /// off or the module has no filename, and then no location is emitted.
    pub(crate) location_base: Option<String>,
    pub(crate) context_to_custom_elements: bool,
    pub(crate) delegate_events: bool,
    pub(crate) delegated_events: std::vec::Vec<String>,
    pub(crate) omit_quotes: bool,
    pub(crate) omit_attribute_spacing: bool,
    pub(crate) inline_styles: bool,
    /// The reactive wrapper import name (`effect` by default); `None`
    /// disables effect wrapping (Babel's falsy `effectWrapper`).
    pub(crate) effect_wrapper: Option<String>,
    pub(crate) wrap_conditionals: bool,
    /// The memo wrapper import name (`memo` by default); `None` disables
    /// memo wrapping (Babel's falsy `memoWrapper`).
    pub(crate) memo_wrapper: Option<String>,
    pub(crate) static_marker: String,
    pub(crate) omit_nested_closing_tags: bool,
    pub(crate) omit_last_closing_tag: bool,
    /// Babel's `validate` (default on): warn when a template's markup would
    /// be restructured by the browser's HTML parser.
    pub(crate) validate: bool,
    pub(crate) built_ins: std::vec::Vec<String>,
    /// Where the reactive wrapper helpers (`memo`, `effect`) import from.
    /// Babel resolves them against the top-level module — in dynamic
    /// (universal + dom renderer) mode that's the base universal module, not
    /// the dom renderer's module.
    pub(crate) wrapper_module_name: Option<String>,
    /// Dynamic mode: the tags this renderer owns. Native elements outside the
    /// list are left as raw JSX for the driving universal transform to lower
    /// (Babel dispatches per element through `transformElement`). `None`
    /// (plain dom mode) claims every native tag.
    pub(crate) renderer_elements: Option<std::vec::Vec<String>>,
    pub(crate) template_state: DomTemplateState,
    pub(crate) error: Option<String>,
    pub(crate) bindings: BindingTable,
    pub(crate) pending_this_capture: Option<String>,
    pub(crate) current_this_capture: Option<String>,
    pub(crate) function_parent_stack: std::vec::Vec<crate::shared::transform::FunctionParentKind>,
    pub(crate) next_function_class_method: bool,
    pub(crate) lowered_function_bodies: std::collections::HashSet<usize>,
    pub(crate) statement_depth: usize,
    pub(crate) skip_xmlns_attribute: bool,
    /// After a hydration `getNextMarker` destructure, positional child walks
    /// in the same parent chain from the marker's end node — the SSR'd DOM
    /// holds arbitrary content between `<!$>` and `<!/>`, so root-relative
    /// `firstChild.nextSibling…` paths would land inside the marker region.
    /// `(end node identifier, template index of the end node)`.
    pub(crate) hydration_walk_anchor: Option<(String, usize)>,
    /// Hydratable `<head>` element ids: their child walks start after the
    /// server's head marker (`getHeadStart`), past nodes placed ahead of the
    /// shell's children (the head prelude, browser extensions).
    pub(crate) head_ids: std::collections::HashSet<String>,
    /// Babel's `tempPath`: the last declared positional walk variable of the
    /// current parent and its template index. Dev-mode validated walks
    /// (`getFirstChild`/`getNextSibling`) chain from it by name — the plain
    /// member walks re-derive from the root instead (equalized by traversal).
    pub(crate) last_child_walk: Option<(String, usize)>,
    /// A positional walk name pre-allocated by a dynamic slot's marker for
    /// the immediately following template child (Babel rides
    /// `childNodes[index + 1].id` / `nextChild`, which the sibling's own
    /// transform declares). The next retained child's lowering must consume
    /// this instead of allocating a fresh id.
    pub(crate) pending_child_walk: Option<String>,
    pub(crate) dropped_leading_children: usize,
    pub(crate) child_facts: crate::dom::children::ChildFacts,
    /// Whether the current template root saw a delegated event handler or a
    /// spread (which may carry one); consumed at the root to emit a single
    /// `runHydrationEvents()` after setup.
    pub(crate) has_hydratable_event: bool,
    pub(crate) element_index: usize,
    pub(crate) this_index: usize,
    pub(crate) ref_index: usize,
    pub(crate) condition_index: usize,
    pub(crate) owner_index: usize,
    /// Span of the JSX root currently being lowered via the visitor entry.
    /// Babel keeps a raw `this` in the tag callee of the root element of each
    /// `transformJSX` call; only descendants use the `_self$` capture.
    pub(crate) jsx_root_span: Option<oxc_span::Span>,
}

pub(crate) struct DomTransformConfig {
    pub(crate) hydratable: bool,
    pub(crate) dev: bool,
    /// Dev DOM output (`dev` with `generate: "dom"`): stateful property
    /// writes go through `setStatefulProperty` instead of an inline
    /// assignment (Babel's `config.dev && config.generate === "dom"` in
    /// `setAttr`). Off for the dynamic renderer's DOM subtrees.
    pub(crate) stateful_property_checks: bool,
    pub(crate) component_names: bool,
    pub(crate) binding_names: bool,
    pub(crate) location_base: Option<String>,
    pub(crate) context_to_custom_elements: bool,
    pub(crate) delegate_events: bool,
    pub(crate) delegated_events: std::vec::Vec<String>,
    pub(crate) omit_quotes: bool,
    pub(crate) omit_attribute_spacing: bool,
    pub(crate) inline_styles: bool,
    pub(crate) effect_wrapper: Option<String>,
    pub(crate) wrap_conditionals: bool,
    pub(crate) memo_wrapper: Option<String>,
    pub(crate) static_marker: String,
    pub(crate) omit_nested_closing_tags: bool,
    pub(crate) omit_last_closing_tag: bool,
    pub(crate) validate: bool,
    pub(crate) built_ins: std::vec::Vec<String>,
    pub(crate) wrapper_module_name: Option<String>,
    pub(crate) renderer_elements: Option<std::vec::Vec<String>>,
}

impl<'a, 'source> AstDomTransform<'a, 'source> {
    /// The `sourceNames.locations` string for the source position `offset`
    /// (`src/App.tsx:12:5`), or `None` when the kind is off or the module
    /// has no filename.
    pub(crate) fn source_location(&self, offset: u32) -> Option<String> {
        self.location_base
            .as_deref()
            .map(|base| crate::shared::location::source_location(base, self.source, offset))
    }

    /// Local for the configured effect wrapper (Babel's `_$${name}` hint).
    pub(crate) fn effect_wrapper_local(&self) -> String {
        format!("_${}", self.effect_wrapper.as_deref().unwrap_or("effect"))
    }

    /// Local for the configured memo wrapper.
    pub(crate) fn memo_wrapper_local(&self) -> String {
        format!("_${}", self.memo_wrapper.as_deref().unwrap_or("memo"))
    }

    pub(crate) fn new(
        allocator: &'a Allocator,
        source: &'source str,
        module_name: &'source str,
        config: DomTransformConfig,
    ) -> Self {
        Self {
            allocator,
            source,
            module_name,
            hydratable: config.hydratable,
            dev: config.dev,
            stateful_property_checks: config.stateful_property_checks,
            component_names: config.component_names,
            binding_names: config.binding_names,
            location_base: config.location_base,
            context_to_custom_elements: config.context_to_custom_elements,
            delegate_events: config.delegate_events,
            delegated_events: config.delegated_events,
            omit_quotes: config.omit_quotes,
            omit_attribute_spacing: config.omit_attribute_spacing,
            inline_styles: config.inline_styles,
            effect_wrapper: config.effect_wrapper,
            wrap_conditionals: config.wrap_conditionals,
            memo_wrapper: config.memo_wrapper,
            static_marker: config.static_marker,
            omit_nested_closing_tags: config.omit_nested_closing_tags,
            omit_last_closing_tag: config.omit_last_closing_tag,
            validate: config.validate,
            built_ins: config.built_ins,
            wrapper_module_name: config.wrapper_module_name,
            renderer_elements: config.renderer_elements,
            template_state: DomTemplateState::new(),
            error: None,
            bindings: BindingTable::default(),
            pending_this_capture: None,
            current_this_capture: None,
            function_parent_stack: std::vec::Vec::new(),
            next_function_class_method: false,
            lowered_function_bodies: std::collections::HashSet::new(),
            statement_depth: 0,
            skip_xmlns_attribute: false,
            hydration_walk_anchor: None,
            head_ids: std::collections::HashSet::new(),
            last_child_walk: None,
            pending_child_walk: None,
            dropped_leading_children: 0,
            child_facts: Default::default(),
            has_hydratable_event: false,
            element_index: 0,
            this_index: 0,
            ref_index: 0,
            condition_index: 0,
            owner_index: 0,
            jsx_root_span: None,
        }
    }

    /// Whether a native element belongs to a different renderer in dynamic
    /// mode: the dom transform leaves it as raw JSX for the universal
    /// transform to lower.
    pub(crate) fn is_foreign_element(&self, element: &JSXElement<'a>) -> bool {
        let Some(elements) = &self.renderer_elements else {
            return false;
        };
        if is_component_name(&element.opening_element.name) {
            return false;
        }
        match element_name(&element.opening_element.name) {
            Ok(tag_name) => !elements.iter().any(|name| name == &tag_name),
            Err(_) => false,
        }
    }

    /// Errors at the first removed 1.x attribute form (#4187) on `element` or
    /// a native descendant, in document order. Components and other
    /// renderers' elements are not descended into: their subtrees are
    /// lowered (and checked) separately.
    fn check_removed_attributes_in_subtree(
        &self,
        element: &JSXElement<'a>,
        tag_name: &str,
    ) -> Result<()> {
        crate::shared::removed::check_removed_attributes(self.source, element, tag_name)?;
        for child in &element.children {
            let oxc_ast::ast::JSXChild::Element(child) = child else {
                continue;
            };
            if is_component_name(&child.opening_element.name) || self.is_foreign_element(child) {
                continue;
            }
            let child_tag = element_name(&child.opening_element.name)?;
            self.check_removed_attributes_in_subtree(child, &child_tag)?;
        }
        Ok(())
    }

    pub(crate) fn lower_element(&mut self, element: &JSXElement<'a>) -> Result<Expression<'a>> {
        let (result, setup) = self.lower_element_with_setup(element)?;
        if setup.is_empty() {
            return Ok(result);
        }

        let mut statements = self.ast().vec();
        statements.extend(setup);
        statements.push(self.ast().statement_return(element.span, Some(result)));
        let arrow = self.arrow_iife(element.span, statements);
        Ok(self.call_expression(element.span, arrow, std::vec::Vec::new()))
    }

    pub(crate) fn lower_element_with_setup(
        &mut self,
        element: &JSXElement<'a>,
    ) -> Result<(Expression<'a>, std::vec::Vec<Statement<'a>>)> {
        // Dynamic mode: another renderer's element stays raw JSX; the driving
        // universal transform lowers it after this subtree returns.
        if self.is_foreign_element(element) {
            return Ok((
                Expression::JSXElement(oxc_allocator::Box::new_in(
                    oxc_allocator::CloneIn::clone_in(element, self.allocator),
                    &self.allocator,
                )),
                std::vec::Vec::new(),
            ));
        }
        if is_component_name(&element.opening_element.name) {
            return lower_component_with_setup(self, element);
        }

        let tag_name = element_name(&element.opening_element.name)?;
        // Nested native children lower through the static-template and
        // dynamic-child paths, not back through here, so the template root
        // checks its whole native subtree for removed 1.x attribute forms.
        self.check_removed_attributes_in_subtree(element, &tag_name)?;

        // Each native template root replays hydratable events independently
        // (Babel transforms component children with `topLevel: true`).
        let saved_hydratable_event = self.has_hydratable_event;
        self.has_hydratable_event = false;

        // Without spreads, a native `children` attribute participates in
        // child insertion rather than attribute handling: when the element
        // has no real children, the value becomes its child expression
        // (statics then template-inline; dynamics `insert()`). Existing JSX
        // children win and the attribute is dropped. With a spread, Babel
        // leaves `children` in the merged props so source-order precedence
        // is preserved by `spread()`.
        let has_spread = element
            .opening_element
            .attributes
            .iter()
            .any(|attr| matches!(attr, oxc_ast::ast::JSXAttributeItem::SpreadAttribute(_)));
        let element: &JSXElement<'a> =
            if !is_void_element(&tag_name) && !has_spread && element.children.is_empty() {
                if let Some(child) = children_attribute_child(self, element) {
                    let mut clone = element.clone_in(self.allocator);
                    clone.children.push(child);
                    self.allocator.alloc(clone)
                } else {
                    element
                }
            } else {
                element
            };

        // XML partial handling (Babel parity): template-root SVG/MathML
        // elements other than <svg>/<math> themselves get wrapped in their
        // owner tag and flagged, and the `xmlns` attribute (only needed to
        // detect the namespace) is dropped from the template.
        let wrapper_tag = self.xml_wrapper_tag(element, &tag_name);
        let skip_xmlns = wrapper_tag.is_some() || tag_name == "svg" || tag_name == "math";

        let mut template = crate::dom::template::TemplateHtml::open_tag(&tag_name);
        let mut declarations = std::vec::Vec::new();
        let mut operations = std::vec::Vec::new();
        let mut dynamics = crate::dom::dynamics::DynamicsBatch::default();
        let element_id = self.next_element_id();

        let saved_skip_xmlns = self.skip_xmlns_attribute;
        self.skip_xmlns_attribute = skip_xmlns;
        // Attributes only land in the emitted markup — Babel leaves
        // `templateWithClosingTags` attribute-free (solidjs/solid#2338).
        let attribute_result = self.lower_template_attributes(
            &element.opening_element.attributes,
            &tag_name,
            &element_id,
            !element.children.is_empty(),
            &mut template.html,
            &mut declarations,
            &mut operations,
            &mut dynamics,
        );
        self.skip_xmlns_attribute = saved_skip_xmlns;
        let attrs_lowering = attribute_result?;
        let needs_text_placeholder = attrs_lowering.needs_text_placeholder;

        // Babel's textarea `value` fold replaces the element's children
        // (`path.node.children = [child]`).
        let element: &JSXElement<'a> = match attrs_lowering.children_replacement {
            Some(child) => {
                let mut clone = element.clone_in(self.allocator);
                clone.children.clear();
                clone.children.push(child);
                self.allocator.alloc(clone)
            }
            None => element,
        };

        // Babel pushes the custom-element owner-context assignment right
        // after the attribute expressions, before child inserts.
        let needs_custom_element_context =
            self.should_capture_custom_element_context(element, &tag_name);
        if needs_custom_element_context {
            let statement = self.custom_element_context_statement(element.span, &element_id);
            operations.push(statement);
        }

        template.push_both(">");
        if !is_void_element(&tag_name) {
            if needs_text_placeholder && element.children.is_empty() {
                // Dynamic `textContent` adds a single space text node the effect
                // writes into — but only when the element has no children of its
                // own (Babel's `!hasChildren` gate; with children the `firstChild`
                // declaration still emits and the children compile normally).
                // Attribute-driven, so like attributes it stays out of `closed`.
                template.html.push(' ');
            } else if tag_name != "noscript" {
                self.lower_dom_children(
                    element,
                    &tag_name,
                    &element_id,
                    CloseTagContext::root(),
                    &mut template,
                    &mut declarations,
                    &mut operations,
                    &mut dynamics,
                )?;
            }
        }
        // All dynamic attribute bindings collected across this template root
        // batch into one effect, appended after the other expressions. Claim
        // targets among the bound elements are claimed at its tail, under the
        // owner captured here, at creation (Babel's `createTemplate`).
        let owner_id = (!dynamics.claims.is_empty()).then(|| {
            let owner_id = self.next_owner_id();
            declarations.push(self.owner_capture_statement(&owner_id));
            owner_id
        });
        if let Some(statement) = self.wrap_dynamics_statement(dynamics, owner_id.as_deref()) {
            operations.push(statement);
        }
        if self.should_close_tag(&tag_name, CloseTagContext::root()) {
            template.html.push_str(&format!("</{tag_name}>"));
        }
        if !crate::shared::utils::is_void_element(&tag_name) {
            template.closed.push_str(&format!("</{tag_name}>"));
        }
        if let Some(wrapper) = wrapper_tag {
            template.html = format!("<{wrapper}>{}</{wrapper}>", template.html);
            template.closed = format!("<{wrapper}>{}</{wrapper}>", template.closed);
        }

        let template_flag = if wrapper_tag.is_some() {
            Some(2)
        } else if self.template_subtree_is_import_node(element) {
            Some(1)
        } else {
            None
        };
        // Babel's `skipTemplate`: `$ServerOnly` elements and document shells
        // (`html`/`head`/`body`) never render client-side markup — the element
        // is only recovered from the hydration walk.
        let skip_template = self.hydratable
            && (has_attribute_named(element, "$ServerOnly")
                || matches!(tag_name.as_str(), "html" | "head" | "body"));
        let template_id = if skip_template {
            None
        } else {
            Some(self.template_id_with_options(template, template_flag, element.span))
        };
        let has_hydratable_event = self.has_hydratable_event;
        self.has_hydratable_event = saved_hydratable_event;
        let declarations = prune_unused_walks(declarations, &operations);
        if !self.head_ids.is_empty() && reads_head_start(&declarations) {
            self.template_state.uses_get_head_start = true;
        }

        if declarations.is_empty() && operations.is_empty() && !has_hydratable_event {
            Ok((
                self.template_call(element.span, template_id.as_deref()),
                std::vec::Vec::new(),
            ))
        } else {
            let init = self.template_call(element.span, template_id.as_deref());
            let mut setup = std::vec::Vec::new();
            setup.push(self.variable_statement(element.span, &element_id, init));
            // Babel hoists all positional walk declarations ahead of the
            // effectful statements (attribute setters, inserts), so walks are
            // resolved before inserts mutate sibling positions.
            setup.extend(declarations);
            setup.extend(operations);
            if has_hydratable_event {
                self.template_state.uses_run_hydration_events = true;
                setup.push(self.ast().statement_expression(
                    element.span,
                    self.call_identifier(
                        element.span,
                        "_$runHydrationEvents",
                        std::vec::Vec::new(),
                    ),
                ));
            }
            Ok((self.identifier_expression(element.span, &element_id), setup))
        }
    }

    fn template_call(&mut self, span: oxc_span::Span, template_id: Option<&str>) -> Expression<'a> {
        if self.hydratable {
            self.template_state.uses_get_next_element = true;
            let args = match template_id {
                Some(template_id) => vec![self.identifier_expression(span, template_id)],
                None => std::vec::Vec::new(),
            };
            self.call_identifier(span, "_$getNextElement", args)
        } else {
            let template_id = template_id.expect("non-hydratable templates are always registered");
            self.call_identifier(span, template_id, std::vec::Vec::new())
        }
    }

    pub(crate) fn should_capture_custom_element_context(
        &self,
        element: &JSXElement<'a>,
        tag_name: &str,
    ) -> bool {
        self.context_to_custom_elements
            && (tag_name == "slot" || self.has_custom_element_marker(element, tag_name))
    }

    fn has_custom_element_marker(&self, element: &JSXElement<'a>, tag_name: &str) -> bool {
        tag_name.contains('-') || has_attribute_named(element, "is")
    }

    /// Owner tag (`svg` / `math`) for a template-root XML partial, detected
    /// by element name or an explicit `xmlns` attribute, mirroring the Babel
    /// plugin's top-level XML handling.
    fn xml_wrapper_tag(&self, element: &JSXElement<'a>, tag_name: &str) -> Option<&'static str> {
        xml_wrapper_tag(element, tag_name)
    }

    /// Whether any native element in the template's subtree requires
    /// `importNode` cloning (custom elements, `is` attributes, or lazy-loading
    /// img/iframe). Component subtrees produce their own templates and are
    /// not descended into.
    fn template_subtree_is_import_node(&self, element: &JSXElement<'a>) -> bool {
        if is_component_name(&element.opening_element.name) {
            return false;
        }
        let Ok(tag_name) = element_name(&element.opening_element.name) else {
            return false;
        };
        if self.has_custom_element_marker(element, &tag_name)
            || ((tag_name == "img" || tag_name == "iframe")
                && has_attribute_named(element, "loading"))
        {
            return true;
        }
        element.children.iter().any(|child| {
            matches!(
                child,
                oxc_ast::ast::JSXChild::Element(child)
                    if self.template_subtree_is_import_node(child)
            )
        })
    }

    pub(crate) fn custom_element_context_statement(
        &mut self,
        span: oxc_span::Span,
        element_id: &str,
    ) -> Statement<'a> {
        self.template_state.uses_get_owner = true;
        let target = AssignmentTarget::StaticMemberExpression(
            self.ast().alloc_static_member_expression(
                span,
                self.identifier_expression(span, element_id),
                self.ast()
                    .identifier_name(span, self.ast().ident("_$owner")),
                false,
            ),
        );
        let value = self.call_identifier(span, "_$getOwner", std::vec::Vec::new());
        self.ast().statement_expression(
            span,
            self.ast()
                .expression_assignment(span, AssignmentOperator::Assign, target, value),
        )
    }
}

/// Whether an element participates in the element-claim contract:
/// `a[href]` and `form[action]` (attribute present in any form, or a spread
/// that may carry it). Compiled output claims these at creation via
/// `claimElement` so consumers (e.g. a router's link-state layer) can track
/// them without per-element components or observers. Dormant at runtime
/// until a consumer registers.
pub(crate) fn is_claim_target(
    tag_name: &str,
    attributes: &[oxc_ast::ast::JSXAttributeItem<'_>],
) -> bool {
    let attribute_name = match tag_name {
        "a" => "href",
        "form" => "action",
        _ => return false,
    };
    attributes.iter().any(|attr| match attr {
        oxc_ast::ast::JSXAttributeItem::SpreadAttribute(_) => true,
        oxc_ast::ast::JSXAttributeItem::Attribute(attribute) => matches!(
            &attribute.name,
            oxc_ast::ast::JSXAttributeName::Identifier(name) if name.name == attribute_name
        ),
    })
}

/// `is_claim_target` for a whole element node.
pub(crate) fn element_is_claim_target(element: &JSXElement<'_>) -> bool {
    let Ok(tag_name) = element_name(&element.opening_element.name) else {
        return false;
    };
    is_claim_target(&tag_name, &element.opening_element.attributes)
}

pub(crate) fn has_attribute_named(element: &JSXElement<'_>, attribute_name: &str) -> bool {
    element.opening_element.attributes.iter().any(|attr| {
        matches!(
            attr,
            oxc_ast::ast::JSXAttributeItem::Attribute(attribute)
                if matches!(
                    &attribute.name,
                    oxc_ast::ast::JSXAttributeName::Identifier(name)
                        if name.name == attribute_name
                )
        )
    })
}

/// The owner tag (`svg`/`math`) a template-root SVG or MathML element is
/// parsed under, if any — shared with the SSR `validate` pass.
pub(crate) fn xml_wrapper_tag(element: &JSXElement<'_>, tag_name: &str) -> Option<&'static str> {
    if tag_name == "svg" || tag_name == "math" {
        return None;
    }
    let xmlns = xmlns_attribute_value(element);
    if crate::shared::constants::svg_elements(tag_name)
        || xmlns.as_deref() == Some("http://www.w3.org/2000/svg")
    {
        return Some("svg");
    }
    if crate::shared::constants::mathml_elements(tag_name)
        || xmlns.as_deref() == Some("http://www.w3.org/1998/Math/MathML")
    {
        return Some("math");
    }
    None
}

/// Static string value of an element's `xmlns` attribute, if present.
fn xmlns_attribute_value(element: &JSXElement<'_>) -> Option<String> {
    element.opening_element.attributes.iter().find_map(|attr| {
        let oxc_ast::ast::JSXAttributeItem::Attribute(attr) = attr else {
            return None;
        };
        let oxc_ast::ast::JSXAttributeName::Identifier(name) = &attr.name else {
            return None;
        };
        if name.name != "xmlns" {
            return None;
        }
        match &attr.value {
            Some(oxc_ast::ast::JSXAttributeValue::StringLiteral(value)) => {
                Some(value.value.to_string())
            }
            Some(oxc_ast::ast::JSXAttributeValue::ExpressionContainer(container)) => {
                match &container.expression {
                    JSXExpression::StringLiteral(value) => Some(value.value.to_string()),
                    _ => None,
                }
            }
            _ => None,
        }
    })
}

/// Matches the Babel plugin's `children`-attribute capture: the last
/// `children` attribute becomes element children (template-inline or
/// insert), never a property write. String attributes are wrapped as
/// expression containers so the child pass can fold them like `{ "hello" }`.
pub(crate) fn children_attribute_child<'a>(
    ctx: &AstDomTransform<'a, '_>,
    element: &JSXElement<'a>,
) -> Option<oxc_ast::ast::JSXChild<'a>> {
    let mut child = None;
    for attr in &element.opening_element.attributes {
        if let Some(next) = children_attribute_child_from_item(ctx.allocator, attr) {
            child = Some(next);
            continue;
        }
        let oxc_ast::ast::JSXAttributeItem::Attribute(attr) = attr else {
            continue;
        };
        let oxc_ast::ast::JSXAttributeName::Identifier(name) = &attr.name else {
            continue;
        };
        if name.name == "textContent" {
            // Without source children, content directives use source order.
            // A later textContent supersedes an earlier `children` attribute;
            // a later `children` attribute will populate this slot again.
            child = None;
        }
    }
    child
}

pub(crate) fn children_attribute_child_from_item<'a>(
    allocator: &'a Allocator,
    attr: &oxc_ast::ast::JSXAttributeItem<'a>,
) -> Option<oxc_ast::ast::JSXChild<'a>> {
    let oxc_ast::ast::JSXAttributeItem::Attribute(attr) = attr else {
        return None;
    };
    let oxc_ast::ast::JSXAttributeName::Identifier(name) = &attr.name else {
        return None;
    };
    if name.name != "children" {
        return None;
    }
    let ast = AstBuilder::new(allocator);
    match &attr.value {
        Some(oxc_ast::ast::JSXAttributeValue::ExpressionContainer(container)) => {
            if matches!(container.expression, JSXExpression::EmptyExpression(_)) {
                return None;
            }
            Some(ast.jsx_child_expression_container(
                container.span,
                container.expression.clone_in(allocator),
            ))
        }
        Some(oxc_ast::ast::JSXAttributeValue::StringLiteral(value)) => {
            Some(ast.jsx_child_expression_container(
                value.span,
                JSXExpression::from(ast.expression_string_literal(
                    value.span,
                    ast.str(&value.value),
                    None,
                )),
            ))
        }
        _ => None,
    }
}

/// Drops `var _el$N = _el$M.firstChild` / `.nextSibling` walks whose node is
/// never read. Positional ids are handed out before it is known whether a
/// child's insert needs a marker, so a text node ahead of an appended
/// expression keeps a walk nothing reads. A minifier keeps the property read
/// (it could be a getter), so it would ship as `_el$M.firstChild;`.
///
/// Runs from the last declaration back, so a walk that only feeds a dropped
/// walk is dropped too. Other declarations always stay.
fn prune_unused_walks<'a>(
    declarations: std::vec::Vec<Statement<'a>>,
    operations: &[Statement<'a>],
) -> std::vec::Vec<Statement<'a>> {
    use oxc_ast_visit::Visit;

    struct Reads<'n> {
        names: &'n mut std::collections::HashSet<String>,
    }
    impl<'b> Visit<'b> for Reads<'_> {
        fn visit_identifier_reference(&mut self, it: &oxc_ast::ast::IdentifierReference<'b>) {
            self.names.insert(it.name.to_string());
        }
    }

    // Names read by the statements that run after the walks
    let mut read = std::collections::HashSet::new();
    for statement in operations {
        Reads { names: &mut read }.visit_statement(statement);
    }

    // Keep a walk only when something kept after it reads its node
    let mut kept = std::vec::Vec::with_capacity(declarations.len());
    for statement in declarations.into_iter().rev() {
        if let Some(name) = walk_target(&statement)
            && !read.contains(name)
        {
            continue;
        }
        Reads { names: &mut read }.visit_statement(&statement);
        kept.push(statement);
    }
    kept.reverse();
    kept
}

/// Whether a kept walk starts a `<head>` walk with `_$getHeadStart`.
fn reads_head_start(declarations: &[Statement<'_>]) -> bool {
    use oxc_ast_visit::Visit;
    struct Find(bool);
    impl<'b> Visit<'b> for Find {
        fn visit_identifier_reference(&mut self, it: &oxc_ast::ast::IdentifierReference<'b>) {
            self.0 |= it.name == "_$getHeadStart";
        }
    }
    let mut find = Find(false);
    for statement in declarations {
        find.visit_statement(statement);
    }
    find.0
}

/// The declared name of a plain `var x = y.firstChild` / `y.nextSibling`
/// (or `_$getHeadStart(y)`, the head's first-child walk).
fn walk_target<'s>(statement: &'s Statement<'_>) -> Option<&'s str> {
    let Statement::VariableDeclaration(declaration) = statement else {
        return None;
    };
    let [declarator] = declaration.declarations.as_slice() else {
        return None;
    };
    let oxc_ast::ast::BindingPattern::BindingIdentifier(id) = &declarator.id else {
        return None;
    };
    if let Some(Expression::CallExpression(call)) = &declarator.init {
        let is_walk = matches!(&call.callee, Expression::Identifier(callee) if callee.name == "_$getHeadStart")
            && matches!(call.arguments.as_slice(), [arg] if matches!(arg.as_expression(), Some(Expression::Identifier(_))));
        return is_walk.then(|| id.name.as_str());
    }
    let Some(Expression::StaticMemberExpression(member)) = &declarator.init else {
        return None;
    };
    let is_walk = matches!(member.object, Expression::Identifier(_))
        && matches!(member.property.name.as_str(), "firstChild" | "nextSibling");
    is_walk.then(|| id.name.as_str())
}

pub(crate) fn jsx_expression_to_expression<'a>(
    expression: &JSXExpression<'a>,
    allocator: &'a Allocator,
) -> Expression<'a> {
    expression.clone_in(allocator).into_expression()
}

impl<'a> AstDomTransform<'a, '_> {
    /// Clones an attribute's expression value and lowers any JSX nested
    /// inside it (`innerHTML={cond ? <Comp/> : <Other/>}`) — Babel's generic
    /// traversal transforms nested JSX everywhere, so ours must too.
    pub(crate) fn attribute_value_expression(
        &mut self,
        container: &oxc_ast::ast::JSXExpressionContainer<'a>,
    ) -> Expression<'a> {
        // JSX inside stays raw for the deferred pass (Babel's outer
        // traversal lowers it after the root completes).
        jsx_expression_to_expression(&container.expression, self.allocator)
    }
}

impl AstDomTransform<'_, '_> {
    pub(crate) fn static_jsx_expression_value(
        &self,
        expression: &JSXExpression<'_>,
    ) -> Option<String> {
        static_jsx_expression(expression, Some(&self.bindings))
            .map(StaticValue::into_template_value)
    }

    /// The shared classification authority over this transform's bindings,
    /// source, and configured static marker.
    pub(crate) fn classify(&self) -> crate::shared::classify::Classify<'_> {
        crate::shared::classify::Classify::new(&self.bindings, self.source, &self.static_marker)
    }
}
