//! What the secondary passes (`transform_directives`, `transform_lazy`,
//! `transform_plain_stores`, `transform_refresh`, `transform_source_names`)
//! share, independent of the host they run in.

#[cfg(feature = "node")]
use napi_derive::napi;
use oxc_span::SourceType;

#[cfg_attr(feature = "node", napi(object))]
pub struct TransformResult {
    pub code: String,
    pub map: Option<String>,
    /// Extracted TSRX stylesheet output. Absent for ordinary JSX transforms.
    pub css: Option<String>,
    /// Space-separated TSRX scope hashes. Absent when no stylesheet was emitted.
    pub css_hash: Option<String>,
}

/// The dialect a secondary pass (`transformDirectives`, `transformLazy`,
/// `transformPlainStores`, `transformRefresh`, `transformSourceNames`) parses
/// its input in. Those passes run on what a JSX transform — this crate's, or
/// another front end's — already produced, and keep the authored filename only
/// for path-derived metadata (server-function ids hash it). So a filename Oxc
/// knows picks its dialect, and any other (`.tsrx`, another front end's `.rx`)
/// is ordinary code, parsed as TSX.
pub(crate) fn secondary_source_type(filename: Option<&str>) -> SourceType {
    filename
        .and_then(|filename| SourceType::from_path(filename).ok())
        .unwrap_or_else(SourceType::tsx)
}
