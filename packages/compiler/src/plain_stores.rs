//! Plain stores — `createStore(value)` becomes `createPlainStore(value)`
//! where `value` cannot be a function.
//!
//! `createStore` is two APIs behind one name: a value, and a function that
//! derives the store. Only a runtime `typeof` tells them apart, so a bundler
//! keeps the projection engine for every app that has a store.
//! `createPlainStore` (`@internal` in `solid-js` and `@solidjs/signals`) is
//! the value form alone, and an app that calls nothing else sheds the engine.
//!
//! An independent pass, like `transform_lazy`: plain JavaScript in and out,
//! so it applies to `.ts`/`.js` modules as well as component files.
//!
//! Rules:
//! - The callee must resolve to `createStore` from `solid-js` or
//!   `@solidjs/signals`: a named import (aliased or not) or a namespace
//!   member. The new name comes from the same import declaration, so module
//!   order and the specifier stay as written.
//! - The first argument must be proven from the module alone ([`Proof`]). A
//!   parameter, an import, or a property read proves nothing and leaves the
//!   call as it is; the runtime then decides, as before.

use std::collections::HashMap;

#[cfg(feature = "node")]
use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::AstKind;
use oxc_ast::ast::{
    ArrowFunctionExpression, CallExpression, Expression, Function, IdentifierReference,
    ImportDeclaration, ImportDeclarationSpecifier, ImportOrExportKind, Program, ReturnStatement,
    Statement,
};
use oxc_ast_visit::{Visit, VisitMut, walk, walk_mut};
use oxc_codegen::{Codegen, CodegenOptions};
use oxc_parser::{ParseOptions, Parser};
use oxc_semantic::{Semantic, SemanticBuilder, SymbolFlags, SymbolId};
use oxc_span::{GetSpan, Span};
use oxc_syntax::operator::LogicalOperator;
use oxc_syntax::scope::ScopeFlags;

use crate::error::{Error, Result};
use crate::pass::{TransformResult, secondary_source_type};
use crate::shared::ast_builder::AstBuilder;
use crate::source_names::{PRIMITIVE_SOURCES, unwrap_ts};

const CREATE_STORE: &str = "createStore";
const CREATE_PLAIN_STORE: &str = "createPlainStore";

#[cfg_attr(feature = "node", napi(object))]
#[derive(Default)]
pub struct TransformPlainStoresOptions {
    /// Decides the source type (`.ts`, `.tsx`, `.js`, `.jsx`); TSX without
    /// one.
    pub filename: Option<String>,
    pub source_map: Option<bool>,
}

pub fn transform_plain_stores(
    code: String,
    options: Option<TransformPlainStoresOptions>,
) -> Result<TransformResult> {
    let options = options.unwrap_or_default();
    let filename = options.filename.as_deref();
    let untouched = |code: String| TransformResult {
        code,
        map: None,
        css: None,
        css_hash: None,
    };
    // Cheap gate before parsing.
    if !code.contains(CREATE_STORE) || !PRIMITIVE_SOURCES.iter().any(|source| code.contains(source))
    {
        return Ok(untouched(code));
    }

    let source_type = secondary_source_type(filename);
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, &code, source_type)
        .with_options(ParseOptions {
            preserve_parens: false,
            ..ParseOptions::default()
        })
        .parse();
    if let Some(error) = crate::shared::parser::first_parser_error(parsed.diagnostics) {
        return Err(Error::from_reason(error));
    }

    let mut program = parsed.program;
    let targets = collect_targets(&program, &code);
    if targets.calls.is_empty() {
        return Ok(untouched(code));
    }

    let mut rewriter = Rewriter {
        ast: AstBuilder::new(&allocator),
        targets,
    };
    rewriter.visit_program(&mut program);

    let build = Codegen::new()
        .with_options(CodegenOptions {
            source_map_path: options
                .source_map
                .unwrap_or(false)
                .then(|| std::path::PathBuf::from(filename.unwrap_or("input.tsx"))),
            ..CodegenOptions::default()
        })
        .build(&program);

    Ok(TransformResult {
        code: build.code,
        map: build.map.map(|map| map.to_json_string()),
        css: None,
        css_hash: None,
    })
}

/// How a matched call reaches `createStore`.
#[derive(Clone, Copy)]
enum Callee {
    /// A named specifier of the import declaration at this span.
    Named(Span),
    /// A member of a namespace import.
    Member,
}

#[derive(Default)]
struct Targets {
    calls: HashMap<Span, Callee>,
    /// The import declarations that gain a specifier, with its local name.
    locals: HashMap<Span, String>,
}

fn collect_targets(program: &Program<'_>, source: &str) -> Targets {
    // Nodes are needed to find a binding's declaration.
    let semantic = SemanticBuilder::new()
        .with_build_nodes(true)
        .build(program)
        .semantic;
    let mut callees = HashMap::new();
    for statement in &program.body {
        let Statement::ImportDeclaration(import) = statement else {
            continue;
        };
        if !PRIMITIVE_SOURCES.contains(&import.source.value.as_str()) {
            continue;
        }
        for specifier in import.specifiers.iter().flatten() {
            let (local, callee) = match specifier {
                ImportDeclarationSpecifier::ImportSpecifier(specifier)
                    if specifier.imported.name() == CREATE_STORE =>
                {
                    (&specifier.local, Callee::Named(import.span))
                }
                ImportDeclarationSpecifier::ImportNamespaceSpecifier(specifier) => {
                    (&specifier.local, Callee::Member)
                }
                _ => continue,
            };
            if let Some(symbol) = local.symbol_id.get() {
                callees.insert(symbol, callee);
            }
        }
    }
    if callees.is_empty() {
        return Targets::default();
    }

    let mut collector = Collector {
        proof: Proof {
            semantic: &semantic,
            bindings: HashMap::new(),
        },
        callees,
        targets: Targets::default(),
    };
    collector.visit_program(program);
    let mut targets = collector.targets;

    let mut unused = (0..)
        .map(|n| match n {
            0 => format!("_${CREATE_PLAIN_STORE}"),
            n => format!("_${CREATE_PLAIN_STORE}{n}"),
        })
        .filter(|name| !source.contains(name.as_str()));
    let mut imports: Vec<Span> = targets
        .calls
        .values()
        .filter_map(|callee| match callee {
            Callee::Named(import) => Some(*import),
            Callee::Member => None,
        })
        .collect();
    imports.sort_unstable_by_key(|import| import.start);
    imports.dedup();
    targets.locals = imports.into_iter().zip(&mut unused).collect();
    targets
}

struct Collector<'s, 'a> {
    proof: Proof<'s, 'a>,
    callees: HashMap<SymbolId, Callee>,
    targets: Targets,
}

impl Collector<'_, '_> {
    fn callee(&self, callee: &Expression<'_>) -> Option<Callee> {
        let (identifier, member) = match callee {
            Expression::Identifier(identifier) => (identifier, false),
            Expression::StaticMemberExpression(member)
                if !member.optional && member.property.name == CREATE_STORE =>
            {
                let Expression::Identifier(namespace) = &member.object else {
                    return None;
                };
                (namespace, true)
            }
            _ => return None,
        };
        let callee = *self.callees.get(&self.proof.symbol(identifier)?)?;
        (matches!(callee, Callee::Member) == member).then_some(callee)
    }
}

impl<'a> Visit<'a> for Collector<'_, '_> {
    fn visit_call_expression(&mut self, call: &CallExpression<'a>) {
        if !call.optional
            && let Some(callee) = self.callee(&call.callee)
            && let Some(first) = call.arguments.first().and_then(|a| a.as_expression())
            && self.proof.kind(first) != Kind::Unknown
        {
            self.targets.calls.insert(call.span, callee);
        }
        walk::walk_call_expression(self, call);
    }
}

/// What an expression is known to evaluate to, weakest first.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Kind {
    Unknown,
    /// Anything but a function.
    Value,
    /// An array, so its methods are the built-in ones.
    Array,
}

/// Judges expressions from the module alone: literals, the built-ins that
/// return data, `const` bindings, and calls of functions declared here.
struct Proof<'s, 'a> {
    semantic: &'s Semantic<'a>,
    /// Judged bindings, apart for a binding's value and for what calling it
    /// returns. `Unknown` while one is being judged, so a cycle proves nothing.
    bindings: HashMap<(SymbolId, bool), Kind>,
}

impl Proof<'_, '_> {
    fn symbol(&self, identifier: &IdentifierReference<'_>) -> Option<SymbolId> {
        let reference = identifier.reference_id.get()?;
        self.semantic.scoping().get_reference(reference).symbol_id()
    }

    fn kind(&mut self, expression: &Expression<'_>) -> Kind {
        match unwrap_ts(expression) {
            Expression::ObjectExpression(_)
            | Expression::NullLiteral(_)
            | Expression::BooleanLiteral(_)
            | Expression::NumericLiteral(_)
            | Expression::StringLiteral(_)
            | Expression::TemplateLiteral(_) => Kind::Value,
            Expression::ArrayExpression(_) => Kind::Array,
            Expression::ConditionalExpression(conditional) => self
                .kind(&conditional.consequent)
                .min(self.kind(&conditional.alternate)),
            // `a && b` is a falsy `a`, never a function, or `b`.
            Expression::LogicalExpression(logical) if logical.operator == LogicalOperator::And => {
                self.kind(&logical.right).min(Kind::Value)
            }
            Expression::LogicalExpression(logical) => {
                self.kind(&logical.left).min(self.kind(&logical.right))
            }
            Expression::Identifier(identifier) => match self.symbol(identifier) {
                Some(symbol) => self.binding(symbol, false),
                None if identifier.name == "undefined" => Kind::Value,
                None => Kind::Unknown,
            },
            Expression::CallExpression(call) if !call.optional => self.call(call),
            _ => Kind::Unknown,
        }
    }

    fn call(&mut self, call: &CallExpression<'_>) -> Kind {
        match unwrap_ts(&call.callee) {
            Expression::Identifier(callee) => match self.symbol(callee) {
                Some(symbol) => self.binding(symbol, true),
                None if callee.name == "structuredClone" => Kind::Value,
                None => Kind::Unknown,
            },
            Expression::StaticMemberExpression(member) if !member.optional => {
                let method = member.property.name.as_str();
                if let Expression::Identifier(object) = &member.object
                    && self.symbol(object).is_none()
                {
                    return match (object.name.as_str(), method) {
                        ("Array", "from" | "of") => Kind::Array,
                        ("Object", "fromEntries") => Kind::Value,
                        // A reviver may return a function.
                        ("JSON", "parse") if matches!(call.arguments.as_slice(), [text] if !text.is_spread()) => {
                            Kind::Value
                        }
                        ("Object", "assign") => call
                            .arguments
                            .first()
                            .and_then(|target| target.as_expression())
                            .map_or(Kind::Unknown, |target| self.kind(target).min(Kind::Value)),
                        _ => Kind::Unknown,
                    };
                }
                match method {
                    "concat" | "fill" | "filter" | "flat" | "flatMap" | "map" | "reverse"
                    | "slice" | "sort" | "splice" | "toReversed" | "toSorted" | "toSpliced"
                    | "with"
                        if self.kind(&member.object) == Kind::Array =>
                    {
                        Kind::Array
                    }
                    _ => Kind::Unknown,
                }
            }
            callee => self.returns(callee),
        }
    }

    /// A `const`'s value or, `called`, what calling the binding returns.
    fn binding(&mut self, symbol: SymbolId, called: bool) -> Kind {
        if let Some(&kind) = self.bindings.get(&(symbol, called)) {
            return kind;
        }
        let scoping = self.semantic.scoping();
        let constant = scoping
            .symbol_flags(symbol)
            .contains(SymbolFlags::ConstVariable);
        let fixed =
            !scoping.symbol_is_mutated(symbol) && scoping.symbol_redeclarations(symbol).is_empty();
        self.bindings.insert((symbol, called), Kind::Unknown);
        let kind = match self.semantic.symbol_declaration(symbol).kind() {
            AstKind::VariableDeclarator(declarator)
                if constant && declarator.id.is_binding_identifier() =>
            {
                match &declarator.init {
                    Some(init) if called => self.returns(unwrap_ts(init)),
                    Some(init) => self.kind(init),
                    None => Kind::Unknown,
                }
            }
            AstKind::Function(function) if called && fixed => self.function(function),
            _ => Kind::Unknown,
        };
        self.bindings.insert((symbol, called), kind);
        kind
    }

    /// What calling a function expression returns.
    fn returns(&mut self, callee: &Expression<'_>) -> Kind {
        match callee {
            Expression::ArrowFunctionExpression(arrow) if !arrow.r#async => {
                match arrow.get_expression() {
                    Some(value) => self.kind(value),
                    None => arrow.get_function_body().map_or(Kind::Unknown, |body| {
                        let mut returns = Returns::new(self);
                        returns.visit_function_body(body);
                        returns.kind
                    }),
                }
            }
            Expression::FunctionExpression(function) => self.function(function),
            _ => Kind::Unknown,
        }
    }

    fn function(&mut self, function: &Function<'_>) -> Kind {
        match &function.body {
            Some(body) if !function.r#async && !function.generator => {
                let mut returns = Returns::new(self);
                returns.visit_function_body(body);
                returns.kind
            }
            _ => Kind::Unknown,
        }
    }
}

/// The weakest of a function body's own returns. Falling off the end returns
/// `undefined`, which is no function either.
struct Returns<'p, 's, 'a> {
    proof: &'p mut Proof<'s, 'a>,
    kind: Kind,
}

impl<'p, 's, 'a> Returns<'p, 's, 'a> {
    fn new(proof: &'p mut Proof<'s, 'a>) -> Self {
        Self {
            proof,
            kind: Kind::Array,
        }
    }
}

impl<'a> Visit<'a> for Returns<'_, '_, '_> {
    fn visit_return_statement(&mut self, statement: &ReturnStatement<'a>) {
        let kind = match &statement.argument {
            Some(value) => self.proof.kind(value),
            None => Kind::Value,
        };
        self.kind = self.kind.min(kind);
    }
    fn visit_function(&mut self, _: &Function<'a>, _: ScopeFlags) {}
    fn visit_arrow_function_expression(&mut self, _: &ArrowFunctionExpression<'a>) {}
}

struct Rewriter<'a> {
    ast: AstBuilder<'a>,
    targets: Targets,
}

impl<'a> VisitMut<'a> for Rewriter<'a> {
    fn visit_import_declaration(&mut self, import: &mut ImportDeclaration<'a>) {
        if let Some(local) = self.targets.locals.get(&import.span)
            && let Some(specifiers) = &mut import.specifiers
        {
            let span = Span::new(0, 0);
            let ast = &self.ast;
            specifiers.push(ast.import_declaration_specifier_import_specifier(
                span,
                ast.module_export_name_identifier_name(span, ast.ident(CREATE_PLAIN_STORE)),
                ast.binding_identifier(span, ast.ident(local)),
                ImportOrExportKind::Value,
            ));
        }
    }

    fn visit_call_expression(&mut self, call: &mut CallExpression<'a>) {
        match self.targets.calls.get(&call.span) {
            Some(Callee::Named(import)) => {
                let local = self.ast.ident(&self.targets.locals[import]);
                call.callee = self.ast.expression_identifier(call.callee.span(), local);
            }
            Some(Callee::Member) => {
                if let Expression::StaticMemberExpression(member) = &mut call.callee {
                    member.property.name = self.ast.ident(CREATE_PLAIN_STORE);
                }
            }
            None => {}
        }
        walk_mut::walk_call_expression(self, call);
    }
}
