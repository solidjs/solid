//! Solid's Oxc JSX compiler.
//!
//! The crate exposes two surfaces: the Node/N-API `transform()` interface
//! (behind the default `node` feature) that `@solidjs/compiler`
//! ships, and a host-independent Rust [`compile`] API for embedding the
//! compiler directly. Frontends that build an Oxc AST themselves instead of
//! source text hand it to [`compile_program`], which runs the same back ends.
//! The secondary passes the Node package exports ([`transform_directives`],
//! [`transform_lazy`], [`transform_plain_stores`], [`transform_refresh`],
//! [`transform_source_names`]) are available to Rust hosts too.
//!
//! # Stability
//!
//! The Rust API (`compile`, `compile_program`, [`style`], [`CompileOptions`],
//! [`CompileOutput`], [`CompileError`]) is **unstable**. The compiler is pre-1.0 and under
//! active development; this surface carries no semver commitment and may
//! change shape in any release while the compiler churns. Pin an exact
//! revision when embedding it. The Node `transform()` interface remains the
//! supported public contract.

mod compiler;
#[cfg(feature = "node")]
mod config;
mod directives;
mod dom;
mod error;
mod lazy;
#[cfg(feature = "node")]
mod node_adapter;
mod pass;
mod plain_stores;
mod refresh;
mod shared;
mod source_names;
mod ssr;
pub mod style;
#[cfg(feature = "tsrx")]
mod tsrx;
mod universal;

pub use compiler::{
    CompileOptions, CompileOutput, Generate, Renderer, SourceNames, Syntax, Wrapper, compile,
    compile_program,
};
pub use directives::{
    DirectiveImportOption, ServerFunctionMeta, TransformDirectivesOptions,
    TransformDirectivesResult, transform_directives,
};
pub use error::{CompileError, CompileErrorKind};
pub use lazy::{LAZY_PLACEHOLDER_PREFIX, TransformLazyOptions, transform_lazy};
pub use pass::TransformResult;
pub use plain_stores::{TransformPlainStoresOptions, transform_plain_stores};
pub use refresh::{TransformRefreshOptions, transform_refresh};
pub use source_names::{TransformSourceNamesOptions, transform_source_names};
#[cfg(feature = "tsrx")]
pub use tsrx::{
    TsrxEmbeddedRegion, TsrxEmbeddedRegionKind, TsrxTypecheckMapping, TsrxTypecheckProjection,
    TsrxTypecheckProjectionOptions, project_tsrx_for_typecheck,
};

#[cfg(feature = "node")]
pub use node_adapter::*;
