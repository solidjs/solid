//! `"use server"` directive transform — the second, independent pass of the
//! compiler (alongside the JSX pass). Ported from the Babel implementation
//! living in vite-plugin-solid `src/server-functions/` (hoisted from
//! solid-start); the parity suite in `__tests__/` checks the two produce the
//! same output for shared fixtures.
//!
//! The runtime ABI is frozen: `registerServerReference(id, fn)` on the
//! server, `createServerReference(id)` proxies on the client, and the
//! `<name>-<xxhash32(relative path)>` ID format shared by both builds. The
//! name is the function's dotted binding path, so ids are keyed on identity
//! rather than position (solidjs/solid#3109).

mod broadcast;
mod dce;
mod transform;
mod validate;
pub(crate) mod xxhash;

#[cfg(feature = "node")]
use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_codegen::{Codegen, CodegenOptions};
use oxc_parser::{ParseOptions, Parser};
use oxc_semantic::SemanticBuilder;

use crate::error::{Error, Result};
use crate::pass::secondary_source_type;
use transform::{DirectivesTransform, Env, ImportDef, ImportKind, Mode, UnsupportedExport};

const DEFAULT_RUNTIME: &str = "@solidjs/web/server-functions";

/// A runtime import override, mirroring the Babel plugin's
/// `ImportDefinition` (`kind: "named" | "default"`).
#[cfg_attr(feature = "node", napi(object))]
#[derive(Default)]
pub struct DirectiveImportOption {
    pub kind: Option<String>,
    pub name: Option<String>,
    pub source: String,
}

#[cfg_attr(feature = "node", napi(object))]
#[derive(Default)]
pub struct TransformDirectivesOptions {
    pub filename: Option<String>,
    /// Project root; function IDs hash the root-relative path so client and
    /// server builds of the same checkout agree on every ID without baking
    /// machine-specific absolute paths into the output.
    pub root: Option<String>,
    /// `"server"` keeps the module and registers extracted functions;
    /// `"client"` replaces them with reference proxies.
    pub mode: Option<String>,
    /// `"development"` passes the function name to the runtime for
    /// devtools; ids themselves are identical across envs.
    pub env: Option<String>,
    /// The directive text. Default `"use server"`.
    pub directive: Option<String>,
    pub source_map: Option<bool>,
    /// Runtime import for `registerServerReference` (server output).
    pub register: Option<DirectiveImportOption>,
    /// Runtime import for `createServerReference` (both outputs).
    pub create: Option<DirectiveImportOption>,
}

/// One extracted server function, for the bundler plugin's manifest.
#[cfg_attr(feature = "node", napi(object))]
pub struct ServerFunctionMeta {
    /// The wire ID (`<name>-<hash>[-<ordinal>]`).
    pub id: String,
    /// The dotted binding path that names the function, such as
    /// `handlers.save`. `anonymous` when no enclosing binding applies.
    pub name: String,
    /// Export names bound to this function (module-level directives only;
    /// empty for function-level extractions).
    pub exports: Vec<String>,
}

#[cfg_attr(feature = "node", napi(object))]
pub struct TransformDirectivesResult {
    pub code: String,
    pub map: Option<String>,
    /// Whether the pass transformed anything — mirrors the Babel
    /// implementation's `valid` flag; callers should keep the original
    /// module when false.
    pub valid: bool,
    pub functions: Vec<ServerFunctionMeta>,
}

pub fn transform_directives(
    code: String,
    options: Option<TransformDirectivesOptions>,
) -> Result<TransformDirectivesResult> {
    let options = options.unwrap_or_default();

    let mode = match options.mode.as_deref() {
        Some("server") => Mode::Server,
        Some("client") => Mode::Client,
        _ => {
            return Err(Error::from_reason(
                "transformDirectives requires a `mode` option of \"server\" or \"client\"",
            ));
        }
    };
    let env = match options.env.as_deref() {
        None | Some("production") => Env::Production,
        Some("development") => Env::Development,
        _ => {
            return Err(Error::from_reason(
                "transformDirectives `env` option must be \"production\" or \"development\"",
            ));
        }
    };
    let Some(filename) = options.filename.as_deref() else {
        return Err(Error::from_reason(
            "transformDirectives requires a `filename` option (function IDs hash the file path)",
        ));
    };
    let directive = options
        .directive
        .clone()
        .unwrap_or_else(|| "use server".to_string());

    let source_type = secondary_source_type(Some(filename));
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

    let hash = xxhash::xxhash32_hex(&relative_id(options.root.as_deref(), filename));

    let mut program = parsed.program;

    // Closure-capture validation for function-level directives. Module-level
    // directives are unaffected: the whole module runs on the server, so its
    // closures survive intact.
    let is_module_level = program
        .directives
        .iter()
        .any(|entry| entry.expression.value == directive);
    let needs_capture_validation = !is_module_level && code.contains(&directive);
    // A broadcast render is shared by every caller, so it must not read the
    // per-caller outer body; this holds for module-level directives too.
    // Only the runtime's own `broadcast` counts: the default entry, or the
    // module an integration points the register/create imports at.
    let runtime_sources: Vec<&str> = std::iter::once(DEFAULT_RUNTIME)
        .chain(options.register.iter().map(|option| option.source.as_str()))
        .chain(options.create.iter().map(|option| option.source.as_str()))
        .collect();
    let needs_broadcast_validation =
        broadcast::has_broadcast_import(&program, &code, &runtime_sources);

    if needs_capture_validation || needs_broadcast_validation {
        let semantic = SemanticBuilder::new()
            .with_build_nodes(needs_broadcast_validation)
            .build(&program)
            .semantic;
        if needs_capture_validation {
            validate::validate_captures(&program, semantic.scoping(), &code, filename, &directive)
                .map_err(Error::from_reason)?;
        }
        if needs_broadcast_validation {
            broadcast::validate_broadcast_captures(
                &program,
                &semantic,
                &code,
                filename,
                &runtime_sources,
            )
            .map_err(Error::from_reason)?;
        }
    }

    let mut pass = DirectivesTransform::new(
        &allocator,
        mode,
        env,
        directive.clone(),
        hash,
        import_def(options.register.as_ref(), "registerServerReference"),
        import_def(options.create.as_ref(), "createServerReference"),
    );
    if let Err(unsupported) = pass.run(&mut program) {
        return Err(Error::from_reason(format_unsupported_export(
            unsupported,
            &code,
            filename,
            &directive,
        )));
    }

    let valid = pass.valid;
    let functions = pass
        .functions
        .iter()
        .map(|function| ServerFunctionMeta {
            id: function.id.clone(),
            name: function.name.clone(),
            exports: function.exports.clone(),
        })
        .collect();
    let needs_dce = pass.needs_dce();
    let orphans = std::mem::take(&mut pass.orphans);
    drop(pass);

    if needs_dce {
        dce::remove_unused_variables(
            &mut program,
            &allocator,
            orphans,
            env == Env::Development,
            code.contains("eval") || code.contains('\\'),
        );
    }
    let build = Codegen::new()
        .with_options(CodegenOptions {
            source_map_path: options.source_map.unwrap_or(false).then(|| filename.into()),
            ..CodegenOptions::default()
        })
        .build(&program);
    let code = build.code;
    let map = build.map.map(|map| map.to_json_string());

    Ok(TransformDirectivesResult {
        code,
        map,
        valid,
        functions,
    })
}

/// The message for an export a module-level directive cannot register. The
/// client build of such a module is rebuilt from its server-function exports
/// alone, so an export the pass cannot trace would be missing from the
/// browser bundle while the server build still has it. That used to compile
/// and fail later as a missing-export error with nothing pointing back here.
fn format_unsupported_export(
    unsupported: UnsupportedExport,
    code: &str,
    filename: &str,
    directive: &str,
) -> String {
    let (line, column) = validate::line_column(code, unsupported.span.start);
    format!(
        "{filename}:{line}:{column}: a \"{directive}\" module can only export server \
         functions: `{name}` {clause}. The client build of this module is rebuilt from \
         its server-function exports alone, so this export would be missing from it. {hint}",
        name = unsupported.name,
        clause = unsupported.reason.clause(),
        hint = unsupported.reason.hint(),
    )
}

fn import_def(option: Option<&DirectiveImportOption>, default_name: &str) -> ImportDef {
    match option {
        Some(option) => ImportDef {
            kind: if option.kind.as_deref() == Some("default") {
                ImportKind::Default
            } else {
                ImportKind::Named
            },
            name: option
                .name
                .clone()
                .unwrap_or_else(|| default_name.to_string()),
            source: option.source.clone(),
        },
        None => ImportDef {
            kind: ImportKind::Named,
            name: default_name.to_string(),
            source: DEFAULT_RUNTIME.to_string(),
        },
    }
}

pub(crate) use crate::shared::location::relative_id;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dce_preserves_bindings_when_direct_eval_is_unicode_escaped() {
        let input = r#"import { secret } from "./server-only";
ev\u0061l("secret");
export async function load() {
  "use server";
  return secret;
}
"#;
        let out = transform_directives(
            input.to_string(),
            Some(TransformDirectivesOptions {
                filename: Some("/proj/src/api.ts".into()),
                root: Some("/proj".into()),
                mode: Some("client".into()),
                ..Default::default()
            }),
        )
        .unwrap();
        assert!(
            out.code.contains("server-only"),
            "escaped direct eval must inhibit DCE: {}",
            out.code
        );
    }
}
