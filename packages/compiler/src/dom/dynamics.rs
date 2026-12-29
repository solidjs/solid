use oxc_allocator::CloneIn;
use oxc_ast::ast::{
    ArrayExpressionElement, BinaryOperator, Expression, LogicalOperator, Statement, UnaryOperator,
};
use oxc_span::Span;

use crate::dom::element::AstDomTransform;
use crate::dom::set_attr::SetAttrOptions;
use crate::dom::template::BindingLabel;
use crate::shared::constants::{DomPropertyState, child_properties, dom_with_state};
use crate::shared::utils::get_numbered_id;

/// One deferred dynamic attribute binding, mirroring Babel's
/// `results.dynamics` entries. Collected across a whole template root and
/// wrapped into a single effect by `wrap_dynamics_statement`.
pub(crate) struct DynamicSlot<'a> {
    pub(crate) span: Span,
    /// The start of the attribute as written (see `AttrPlan::source_offset`).
    pub(crate) source_offset: u32,
    pub(crate) elem: String,
    pub(crate) key: String,
    pub(crate) value: Expression<'a>,
    pub(crate) tag_name: String,
    pub(crate) style_property: bool,
    pub(crate) class_property: bool,
    pub(crate) checkable_input: bool,
}

/// Mirrors Babel's `skipsEqualWrite` (dom/template.ts).
fn skips_equal_write(slot: &DynamicSlot<'_>) -> bool {
    slot.class_property
        || !(slot.style_property
            || matches!(
                slot.key.as_str(),
                "class" | "style" | "open" | "hidden" | "multiple"
            )
            || slot.key.starts_with("prop:")
            || child_properties(&slot.key)
            || dom_with_state(&slot.tag_name, &slot.key).is_some())
}

/// What one template root folds into its single binding effect
/// (`wrap_dynamics_statement`): the deferred attribute bindings (Babel's
/// `results.dynamics`) and the claim targets whose mount claim trails them
/// at the effect's tail (Babel's `results.claims`) — `a[href]` /
/// `form[action]` elements with a binding in `slots`, in document order.
#[derive(Default)]
pub(crate) struct DynamicsBatch<'a> {
    pub(crate) slots: std::vec::Vec<DynamicSlot<'a>>,
    pub(crate) claims: std::vec::Vec<String>,
}

impl<'a> AstDomTransform<'a, '_> {
    /// Port of Babel's `wrapReadShallow` (dom/template.ts): a non-inline
    /// object-valued `style` / `class` binding is read in the TRACKED half of
    /// its effect through `_$readShallow(value)` — `style()`/`className()`
    /// enumerate their object in the untracked commit phase, so a proxy value
    /// (a store sub-object, merged props) would be identity-reactive only.
    /// Skipped when the expression is provably a string or a fresh literal.
    fn wrap_read_shallow(
        &mut self,
        span: Span,
        key: &str,
        value: Expression<'a>,
    ) -> Expression<'a> {
        if key != "class" && key != "style" {
            return value;
        }
        let literal = match &value {
            Expression::StringLiteral(_)
            | Expression::TemplateLiteral(_)
            | Expression::BinaryExpression(_)
            | Expression::ObjectExpression(_) => true,
            // a class array of literals cannot hold a proxy either
            Expression::ArrayExpression(array) => array.elements.iter().all(|element| {
                matches!(
                    element,
                    ArrayExpressionElement::StringLiteral(_)
                        | ArrayExpressionElement::TemplateLiteral(_)
                        | ArrayExpressionElement::ObjectExpression(_)
                )
            }),
            _ => false,
        };
        if literal {
            return value;
        }
        self.template_state.uses_read_shallow = true;
        self.call_identifier(span, "_$readShallow", vec![value])
    }

    /// Port of Babel's `wrapDynamics` (dom/template.ts): one dynamic binding
    /// gets its own effect; multiple bindings share a single keyed effect
    /// with a previous-values object. The batch's claim targets are claimed
    /// at the tail of the effect body — the first run claims after it
    /// applied the initial attributes (`claimElement` is once-per-element, so
    /// reruns cost one check) — under `owner`, the owner the template root
    /// captured at creation (the callback runs ownerless when a held mount
    /// lands).
    pub(crate) fn wrap_dynamics_statement(
        &mut self,
        batch: DynamicsBatch<'a>,
        owner: Option<&str>,
    ) -> Option<Statement<'a>> {
        let DynamicsBatch {
            slots: mut dynamics,
            claims,
        } = batch;
        if dynamics.is_empty() {
            return None;
        }
        let claim_statements: std::vec::Vec<Statement<'a>> = claims
            .iter()
            .map(|element_id| self.claim_element_statement(element_id, owner))
            .collect();
        self.template_state.uses_effect = true;
        // `sourceNames.bindings`: the effect is named by what it writes — each
        // binding's `<tag>.<attribute>` as written (undoing the `prop:` the
        // locked DOM property plan added to `value`, `checked`, …), the
        // merged effect listing all of its bindings — as a trailing `{ name }`
        // options argument. Mirrors Babel's `wrapDynamics`. Under
        // `sourceNames.locations` the `loc` is the first binding's attribute
        // start — the merged effect has one location, the first attribute
        // it writes.
        let label = self.binding_names.then(|| BindingLabel {
            name: dynamics
                .iter()
                .map(|slot| {
                    let key = slot
                        .key
                        .strip_prefix("prop:")
                        .filter(|local| dom_with_state(&slot.tag_name, local).is_some());
                    format!("{}.{}", slot.tag_name, key.unwrap_or(&slot.key))
                })
                .collect::<std::vec::Vec<_>>()
                .join(", "),
            loc: self.source_location(dynamics[0].source_offset),
        });

        if dynamics.len() == 1 {
            let slot = dynamics.pop().expect("single dynamic slot exists");
            let span = slot.span;
            let guarded = skips_equal_write(&slot);
            let use_prev = guarded || slot.key == "class" || slot.key == "style";

            let value = if slot.class_property
                && !matches!(
                    slot.value,
                    Expression::BooleanLiteral(_) | Expression::UnaryExpression(_)
                ) {
                self.double_negation(span, slot.value)
            } else {
                slot.value
            };

            let value = self.wrap_read_shallow(span, &slot.key, value);
            let getter = wrap_for_effect(self, span, value);
            let elem = self.identifier_expression(span, &slot.elem);
            let value_ident = self.identifier_expression(span, "_v$");
            let prev_id = use_prev.then(|| self.identifier_expression(span, "_$p"));
            let set_attr = self.set_attr_expression(
                span,
                elem,
                &slot.key,
                value_ident,
                SetAttrOptions {
                    dynamic: true,
                    prev_id,
                    tag_name: slot.tag_name,
                    style_property: slot.style_property,
                    class_property: slot.class_property,
                    checkable_input: slot.checkable_input,
                },
            );
            let write = if guarded {
                let changed = self.ast().expression_binary(
                    span,
                    self.identifier_expression(span, "_v$"),
                    BinaryOperator::StrictInequality,
                    self.identifier_expression(span, "_$p"),
                );
                self.ast()
                    .expression_logical(span, changed, LogicalOperator::And, set_attr)
            } else {
                set_attr
            };
            let statement = self.ast().statement_expression(span, write);
            let params = if use_prev {
                vec!["_v$", "_$p"]
            } else {
                vec!["_v$"]
            };
            let mut body = self.ast().vec1(statement);
            body.extend(claim_statements);
            let setter = self.arrow_with_statements(span, params, body);
            let effect_local = self.effect_wrapper_local();
            let mut args = vec![getter, setter];
            if let Some(label) = label {
                args.push(self.name_options_object(span, &label));
            }
            return Some(
                self.ast()
                    .statement_expression(span, self.call_identifier(span, &effect_local, args)),
            );
        }

        let span = dynamics
            .first()
            .map_or_else(Span::default, |slot| slot.span);
        let mut value_props = self.ast().vec();
        let mut statements = self.ast().vec();
        let mut param_names = std::vec::Vec::new();
        let held_name = get_numbered_id(dynamics.len());
        let mut uses_held = false;

        for (index, slot) in dynamics.into_iter().enumerate() {
            let prop_name = get_numbered_id(index);
            let slot_span = slot.span;

            let value = if slot.class_property
                && !matches!(
                    slot.value,
                    Expression::BooleanLiteral(_) | Expression::UnaryExpression(_)
                ) {
                self.double_negation(slot_span, slot.value)
            } else {
                slot.value
            };
            let value = self.wrap_read_shallow(slot_span, &slot.key, value);
            value_props.push(self.object_property(slot_span, &prop_name, value));

            let elem = self.identifier_expression(slot_span, &slot.elem);
            let prop_ident = self.identifier_expression(slot_span, &prop_name);
            let stateful = dom_with_state(&slot.tag_name, slot.key.trim_start_matches("prop:"))
                == Some(DomPropertyState::Stateful);

            if slot.key == "class" || slot.key == "style" || stateful {
                let prev_member = self.optional_prev_member(slot_span, &prop_name);
                let set_attr = self.set_attr_expression(
                    slot_span,
                    elem,
                    &slot.key,
                    prop_ident.clone_in(self.allocator),
                    SetAttrOptions {
                        dynamic: true,
                        prev_id: Some(prev_member),
                        tag_name: slot.tag_name,
                        style_property: false,
                        class_property: false,
                        checkable_input: slot.checkable_input,
                    },
                );
                let set_attr = if stateful {
                    // #4872: `(<v> !== _p$?.<v> || !<h>) && <write>` — a
                    // stateful prop skips an unchanged write while the effect
                    // is a stale reader of an open hold (`heldRead`, read
                    // after every value). Mirrors Babel's `wrapDynamics`.
                    uses_held = true;
                    let changed = self.ast().expression_binary(
                        slot_span,
                        prop_ident,
                        BinaryOperator::StrictInequality,
                        self.optional_prev_member(slot_span, &prop_name),
                    );
                    let not_held = self.ast().expression_unary(
                        slot_span,
                        UnaryOperator::LogicalNot,
                        self.identifier_expression(slot_span, &held_name),
                    );
                    let guard = self.ast().expression_logical(
                        slot_span,
                        changed,
                        LogicalOperator::Or,
                        not_held,
                    );
                    self.ast()
                        .expression_logical(slot_span, guard, LogicalOperator::And, set_attr)
                } else {
                    set_attr
                };
                statements.push(self.ast().statement_expression(slot_span, set_attr));
            } else {
                let changed = if slot.key == "textContent" {
                    // `!_p$ || <v> !== _p$.<v>`
                    let not_prev = self.ast().expression_unary(
                        slot_span,
                        UnaryOperator::LogicalNot,
                        self.identifier_expression(slot_span, "_p$"),
                    );
                    let member = Expression::StaticMemberExpression(
                        self.ast().alloc_static_member_expression(
                            slot_span,
                            self.identifier_expression(slot_span, "_p$"),
                            self.ast()
                                .identifier_name(slot_span, self.ast().ident(&prop_name)),
                            false,
                        ),
                    );
                    let compare = self.ast().expression_binary(
                        slot_span,
                        prop_ident.clone_in(self.allocator),
                        BinaryOperator::StrictInequality,
                        member,
                    );
                    self.ast()
                        .expression_logical(slot_span, not_prev, LogicalOperator::Or, compare)
                } else {
                    self.ast().expression_binary(
                        slot_span,
                        prop_ident.clone_in(self.allocator),
                        BinaryOperator::StrictInequality,
                        self.optional_prev_member(slot_span, &prop_name),
                    )
                };
                let set_attr = self.set_attr_expression(
                    slot_span,
                    elem,
                    &slot.key,
                    prop_ident,
                    SetAttrOptions {
                        dynamic: true,
                        prev_id: None,
                        tag_name: slot.tag_name,
                        style_property: slot.style_property,
                        class_property: slot.class_property,
                        checkable_input: slot.checkable_input,
                    },
                );
                statements.push(self.ast().statement_expression(
                    slot_span,
                    self.ast().expression_logical(
                        slot_span,
                        changed,
                        LogicalOperator::And,
                        set_attr,
                    ),
                ));
            }
            param_names.push(prop_name);
        }
        if uses_held {
            self.template_state.uses_held_read = true;
            let read = self.call_identifier(span, "_$heldRead", std::vec::Vec::new());
            value_props.push(self.object_property(span, &held_name, read));
            param_names.push(held_name);
        }
        statements.extend(claim_statements);

        let values_object = self.ast().expression_object(span, value_props);
        let getter = self.arrow_with_return(span, std::vec::Vec::new(), values_object);
        let setter = self.arrow_with_destructured_params(span, &param_names, "_p$", statements);
        let effect_local = self.effect_wrapper_local();
        let mut args = vec![getter, setter];
        if let Some(label) = label {
            args.push(self.name_options_object(span, &label));
        }
        Some(
            self.ast()
                .statement_expression(span, self.call_identifier(span, &effect_local, args)),
        )
    }

    /// `{ name: "<label>" }` — the options argument `sourceNames.bindings`
    /// appends to `effect` and `insert` calls — with `loc` after `name`
    /// under `sourceNames.locations`. `name` then `loc`, always: the Babel
    /// plugin prints the same text.
    pub(crate) fn name_options_object(&self, span: Span, label: &BindingLabel) -> Expression<'a> {
        let value = self
            .ast()
            .expression_string_literal(span, self.ast().str(&label.name), None);
        let mut properties = self.ast().vec1(self.object_property(span, "name", value));
        if let Some(loc) = label.loc.as_deref() {
            let value = self
                .ast()
                .expression_string_literal(span, self.ast().str(loc), None);
            properties.push(self.object_property(span, "loc", value));
        }
        self.ast().expression_object(span, properties)
    }

    /// `_p$?.<name>`
    fn optional_prev_member(&self, span: Span, name: &str) -> Expression<'a> {
        let member = self.ast().alloc_static_member_expression(
            span,
            self.identifier_expression(span, "_p$"),
            self.ast().identifier_name(span, self.ast().ident(name)),
            true,
        );
        self.ast().expression_chain(
            span,
            oxc_ast::ast::ChainElement::StaticMemberExpression(member),
        )
    }

    /// `({ a, b }, _p$) => { ... }`
    fn arrow_with_destructured_params(
        &self,
        span: Span,
        names: &[String],
        prev_name: &str,
        statements: oxc_allocator::Vec<'a, Statement<'a>>,
    ) -> Expression<'a> {
        let properties = self.ast().vec_from_iter(names.iter().map(|name| {
            self.ast().binding_property(
                span,
                self.ast()
                    .property_key_static_identifier(span, self.ast().ident(name)),
                self.ast()
                    .binding_pattern_binding_identifier(span, self.ast().ident(name)),
                true,
                false,
            )
        }));
        let object_pattern = self
            .ast()
            .binding_pattern_object_pattern(span, properties, None);
        let first = self.ast().formal_parameter(
            span,
            self.ast().vec(),
            object_pattern,
            None,
            None,
            false,
            None,
            false,
            false,
        );
        let second = self.ast().formal_parameter(
            span,
            self.ast().vec(),
            self.ast()
                .binding_pattern_binding_identifier(span, self.ast().ident(prev_name)),
            None,
            None,
            false,
            None,
            false,
            false,
        );
        let mut params = self.ast().vec();
        params.push(first);
        params.push(second);
        let params = self.ast().formal_parameters(
            span,
            oxc_ast::ast::FormalParameterKind::ArrowFormalParameters,
            params,
            None,
        );
        let body = self.ast().function_body(span, self.ast().vec(), statements);
        self.ast()
            .expression_arrow_function(span, false, false, None, params, None, body)
    }
}

/// Babel's `wrapForEffect`: a zero-argument IIFE unwraps to its callee;
/// anything else becomes `() => value`. The wrapper is a concise arrow —
/// deferred JSX inside stays in expression position, so the outer traversal
/// lowers it to an IIFE instead of inlining statements into the getter.
fn wrap_for_effect<'a>(
    ctx: &AstDomTransform<'a, '_>,
    span: Span,
    value: Expression<'a>,
) -> Expression<'a> {
    match &value {
        Expression::CallExpression(call)
            if call.arguments.is_empty()
                && matches!(
                    call.callee,
                    Expression::ArrowFunctionExpression(_) | Expression::FunctionExpression(_)
                ) =>
        {
            call.callee.clone_in(ctx.allocator)
        }
        _ => crate::shared::ast::concise_arrow_thunk(ctx.allocator, span, value),
    }
}
