//! Port of the Babel plugin's `shared/validate.ts`: detects template HTML
//! that a browser's `innerHTML` parser would restructure (implied end tags,
//! foster parenting, nested `<a>`/`<form>`, …) by re-parsing the markup with
//! a spec HTML parser (html5ever, the Rust counterpart of parse5) and
//! comparing the serialized result against the input.

use std::borrow::Cow;

use html5ever::tendril::TendrilSink;
use html5ever::{
    ParseOpts, QualName, local_name, ns, parse_document, parse_fragment, serialize,
    serialize::{SerializeOpts, TraversalScope},
};
use markup5ever_rcdom::{Handle, NodeData, RcDom, SerializableHandle};

pub(crate) struct InvalidMarkup {
    /// The normalized input (tags + `#text` placeholders).
    pub(crate) html: String,
    /// What the browser's parser produced from evaluating `html`.
    pub(crate) browser: String,
}

/// Returns information about the mismatch when the markup is invalid,
/// mirroring Babel's `isInvalidMarkup`.
pub(crate) fn is_invalid_markup(html: &str) -> Option<InvalidMarkup> {
    // Normalize hydration/insert comment placeholders so their positions are
    // validated too.
    let placeholders = normalize_placeholders(html);

    // Text nodes are problematic ("doesn't" vs "doesn&#39;t"), so they all
    // become `#text` — the browser moving a text node still moves the
    // placeholder. A whitespace-only run between tags becomes one space,
    // which the parser keeps in place wherever it keeps the original.
    let mut html = normalize_text(&placeholders);

    // Fix escaping so it doesn't mess up the validation:
    // `&lt;script>a();&lt;/script>` -> `&lt;script&gt;a();&lt;/script&gt;`
    if html.contains("&lt;") {
        html = fix_lt_escapes(&html);
    }

    // Edge cases: table partials are assumed to be used in the right place.
    if html.starts_with("<td>") || html.starts_with("<th>") {
        html = format!("<table><tbody><tr>{html}</tr></tbody></table>");
    }
    if html.starts_with("<tr>") {
        html = format!("<table><tbody>{html}</tbody></table>");
    }
    if html.starts_with("<col>") {
        html = format!("<table><colgroup>{html}</colgroup></table>");
    }
    if ["<thead>", "<tbody>", "<tfoot>", "<colgroup>", "<caption>"]
        .iter()
        .any(|prefix| html.starts_with(prefix))
    {
        html = format!("<table>{html}</table>");
    }

    // Empty table components round-trip losing the wrapper; skip them.
    match html.as_str() {
        "<table></table>"
        | "<table><thead></thead></table>"
        | "<table><tbody></tbody></table>"
        | "<table><thead></thead><tbody></tbody></table>" => return None,
        _ => {}
    }

    // A document shell (`<html>`/`<head>`/`<body>` root) can never round-trip
    // a body-context fragment parse — the parser strips those wrappers no
    // matter how well-formed the markup is — so it is parsed as a DOCUMENT
    // instead and the shell element serialized back out (#3259). The same
    // "used in the right place" assumption the synthetic `<table>` makes for
    // table partials: a shell template is hydrated against a real document,
    // not client-created. Restructuring inside the shell still mismatches —
    // an implied `<head>`, flow content hoisted out of `<head>`, a `<p>`
    // split in `<body>` — so the #3099 guarantee holds for markup a browser
    // would actually rebuild.
    let shell_tag = if html.starts_with("<html>") {
        Some("html")
    } else if html.starts_with("<head>") {
        Some("head")
    } else if html.starts_with("<body>") {
        Some("body")
    } else {
        None
    };

    if shell_tag.is_none() && is_provably_valid_fragment(&html) {
        return None;
    }

    let browser = match shell_tag {
        Some(tag) => document_shell(&html, tag),
        None => inner_html(&html),
    };

    if !html.eq_ignore_ascii_case(&browser) {
        return Some(InvalidMarkup { html, browser });
    }
    None
}

/// Fast-path bypass before `html5ever::parse_fragment`: returns `true` only
/// when `html` consists purely of well-formed, explicitly closed safe HTML
/// elements, normalized hydration comments, and normalized text placeholders
/// that the HTML5 body-fragment parser is guaranteed not to restructure.
fn is_provably_valid_fragment(html: &str) -> bool {
    const MAX_DEPTH: usize = 32;
    let bytes = html.as_bytes();
    let mut stack = [""; MAX_DEPTH];
    let mut depth = 0usize;
    let mut in_button = false;
    let mut in_heading = false;
    let mut in_p = false;
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'<' {
            let rest = &html[i..];
            if rest.starts_with("<!---->") {
                i += 7;
                continue;
            }
            if rest.starts_with("<!--$-->") || rest.starts_with("<!--/-->") {
                i += 8;
                continue;
            }

            let Some(rel_end) = rest.find('>') else {
                return false;
            };
            let end = i + rel_end;
            if i + 1 < end && bytes[i + 1] == b'/' {
                let tag = &html[i + 2..end];
                if depth == 0 {
                    return false;
                }
                depth -= 1;
                if stack[depth] != tag {
                    return false;
                }
                if tag == "button" {
                    in_button = false;
                } else if is_heading_tag(tag) {
                    in_heading = false;
                } else if tag == "p" {
                    in_p = false;
                }
            } else {
                // Only leaf-only `<p>` (text/comments only, no child elements)
                // is guaranteed not to be auto-closed or split by HTML5.
                if in_p {
                    return false;
                }
                let tag = &html[i + 1..end];
                if tag.is_empty()
                    || !tag
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
                {
                    return false;
                }
                if is_safe_void_tag(tag) {
                    i = end + 1;
                    continue;
                }
                if tag == "p" {
                    in_p = true;
                } else if tag == "button" {
                    if in_button {
                        return false;
                    }
                    in_button = true;
                } else if is_heading_tag(tag) {
                    if in_heading {
                        return false;
                    }
                    in_heading = true;
                } else if tag == "li" {
                    if depth == 0 || !matches!(stack[depth - 1], "ul" | "ol") {
                        return false;
                    }
                } else if !is_safe_container_tag(tag) {
                    return false;
                }
                if depth == MAX_DEPTH {
                    return false;
                }
                stack[depth] = tag;
                depth += 1;
            }
            i = end + 1;
        } else if html[i..].starts_with("#text") {
            i += 5;
        } else if bytes[i] == b' ' {
            i += 1;
        } else {
            return false;
        }
    }

    depth == 0
}

fn is_safe_void_tag(tag: &str) -> bool {
    matches!(tag, "br" | "hr" | "img" | "input" | "wbr")
}

fn is_heading_tag(tag: &str) -> bool {
    matches!(tag, "h1" | "h2" | "h3" | "h4" | "h5" | "h6")
}

fn is_safe_container_tag(tag: &str) -> bool {
    matches!(
        tag,
        "div"
            | "span"
            | "section"
            | "header"
            | "footer"
            | "main"
            | "nav"
            | "article"
            | "aside"
            | "ul"
            | "ol"
            | "strong"
            | "em"
            | "small"
            | "code"
            | "pre"
            | "label"
            | "blockquote"
            | "figure"
            | "figcaption"
            | "hgroup"
            | "address"
            | "details"
            | "summary"
            | "fieldset"
            | "legend"
            | "dialog"
            | "mark"
            | "time"
            | "abbr"
            | "cite"
            | "dfn"
            | "i"
            | "b"
            | "u"
            | "s"
            | "sub"
            | "sup"
            | "var"
            | "samp"
            | "kbd"
            | "q"
            | "bdi"
            | "bdo"
            | "ins"
            | "del"
            | "output"
            | "progress"
            | "meter"
            | "canvas"
            | "video"
            | "audio"
            | "picture"
            | "search"
            | "menu"
            | "data"
    )
}

fn normalize_placeholders(html: &str) -> Cow<'_, str> {
    if !html.contains("<!") {
        return Cow::Borrowed(html);
    }
    let mut output = String::with_capacity(html.len() + 16);
    let mut cursor = 0;
    while let Some(offset) = html[cursor..].find("<!") {
        let pos = cursor + offset;
        output.push_str(&html[cursor..pos]);
        let rest = &html[pos..];
        if rest.starts_with("<!>") {
            output.push_str("<!---->");
            cursor = pos + 3;
        } else if rest.starts_with("<!$>") {
            output.push_str("<!--$-->");
            cursor = pos + 4;
        } else if rest.starts_with("<!/>") {
            output.push_str("<!--/-->");
            cursor = pos + 4;
        } else {
            output.push_str("<!");
            cursor = pos + 2;
        }
    }
    output.push_str(&html[cursor..]);
    Cow::Owned(output)
}

/// Parses `html` as a full document and serializes the shell element (`tag`)
/// back out, wrappers included — the document-context counterpart of
/// `inner_html` for `<html>`/`<head>`/`<body>` roots (#3259).
fn document_shell(html: &str, tag: &str) -> String {
    let dom = parse_document(RcDom::default(), ParseOpts::default()).one(html);

    fn find_element(node: &Handle, tag: &str) -> Option<Handle> {
        node.children.borrow().iter().find_map(|child| {
            if let NodeData::Element { name, .. } = &child.data
                && name.local.as_ref() == tag
            {
                return Some(child.clone());
            }
            None
        })
    }

    let Some(html_element) = find_element(&dom.document, "html") else {
        return String::new();
    };
    let shell = if tag == "html" {
        html_element
    } else {
        let Some(element) = find_element(&html_element, tag) else {
            return String::new();
        };
        element
    };

    serialize_tree(shell, TraversalScope::IncludeNode)
}

/// Parses `html` as if assigned to a `<body>` element's `innerHTML` and
/// serializes the result back to a string.
fn inner_html(html: &str) -> String {
    let dom = parse_fragment(
        RcDom::default(),
        ParseOpts::default(),
        QualName::new(None, ns!(html), local_name!("body")),
        Vec::new(),
        false,
    )
    .one(html);

    // The fragment's parsed children live under a synthetic <html> root.
    let document = dom.document;
    let children = document.children.borrow();
    let Some(root) = children.first() else {
        return String::new();
    };

    serialize_tree(root.clone(), TraversalScope::ChildrenOnly(None))
}

fn serialize_tree(root: Handle, traversal_scope: TraversalScope) -> String {
    let mut nodes = vec![root.clone()];
    while let Some(node) = nodes.pop() {
        if let NodeData::Element {
            template_contents, ..
        } = &node.data
            && let Some(contents) = template_contents.borrow().as_ref()
        {
            node.children
                .borrow_mut()
                .clone_from(&contents.children.borrow());
        }
        nodes.extend(node.children.borrow().iter().cloned());
    }

    let mut output = Vec::new();
    let handle = SerializableHandle::from(root);
    if serialize(
        &mut output,
        &handle,
        SerializeOpts {
            traversal_scope,
            ..SerializeOpts::default()
        },
    )
    .is_err()
    {
        return String::new();
    }
    String::from_utf8_lossy(&output).into_owned()
}

/// Fuses leading text (`^[^<]+` -> `#text`), trailing text (`[^>]+$` -> `#text`),
/// and inner text (`>[^<]+<` -> `>#text<` or `> <` for whitespace-only) into a
/// single pass.
fn normalize_text(html: &str) -> String {
    if html.is_empty() {
        return String::new();
    }
    let Some(last_gt) = html.rfind('>') else {
        return "#text".to_string();
    };
    let prefix = &html[..=last_gt];
    let Some(first_lt) = prefix.find('<') else {
        return "#text".to_string();
    };

    let bytes = prefix.as_bytes();
    let mut output = String::with_capacity(html.len());
    if first_lt > 0 {
        output.push_str("#text");
    }
    let mut cursor = first_lt;
    while let Some(offset) = prefix[cursor..].find('>') {
        let start = cursor + offset + 1;
        output.push_str(&prefix[cursor..start]);
        if start == prefix.len() {
            break;
        }
        match prefix[start..].find('<') {
            Some(0) => cursor = start,
            Some(gap) => {
                let whitespace = bytes[start..start + gap]
                    .iter()
                    .all(|byte| b"\t\n\x0C\r ".contains(byte));
                output.push_str(if whitespace { " " } else { "#text" });
                cursor = start + gap;
            }
            None => cursor = start,
        }
    }
    if last_gt + 1 < html.len() {
        output.push_str("#text");
    }
    output
}

/// `&lt;([^>]+)>` -> `&lt;$1&gt;` (global)
fn fix_lt_escapes(html: &str) -> String {
    let mut output = String::with_capacity(html.len());
    let mut cursor = 0;
    while let Some(offset) = html[cursor..].find("&lt;") {
        let entity_end = cursor + offset + 4;
        output.push_str(&html[cursor..entity_end]);
        match html[entity_end..].find('>') {
            // `[^>]+` needs at least one char between the entity and `>`.
            Some(gap) if gap > 0 => {
                output.push_str(&html[entity_end..entity_end + gap]);
                output.push_str("&gt;");
                cursor = entity_end + gap + 1;
            }
            _ => cursor = entity_end,
        }
    }
    output.push_str(&html[cursor..]);
    output
}

#[cfg(test)]
mod tests {
    use super::is_invalid_markup;

    // Document shells validate in the document context (#3259): a
    // well-formed shell passes, and only markup a browser would actually
    // rebuild still fails — mirroring the Babel plugin's
    // `validate-document-shell.spec.js`.

    #[test]
    fn well_formed_html_shell_passes() {
        assert!(
            is_invalid_markup(
                "<html><head><title>App</title></head><body><div>App</div></body></html>"
            )
            .is_none()
        );
    }

    #[test]
    fn head_and_body_roots_pass() {
        assert!(is_invalid_markup("<head><title>App</title></head>").is_none());
        assert!(is_invalid_markup("<body><div>App</div></body>").is_none());
    }

    #[test]
    fn shell_missing_head_fails() {
        assert!(is_invalid_markup("<html><body><div>App</div></body></html>").is_some());
    }

    #[test]
    fn flow_content_in_head_fails() {
        assert!(
            is_invalid_markup("<html><head><div>oops</div></head><body>App</body></html>")
                .is_some()
        );
    }

    #[test]
    fn p_split_inside_shell_body_fails() {
        assert!(
            is_invalid_markup(
                "<html><head><title>App</title></head><body><p>a<div>b</div></p></body></html>"
            )
            .is_some()
        );
    }

    #[test]
    fn ordinary_markup_still_validates_in_body_context() {
        assert!(is_invalid_markup("<div><span>#text</span></div>").is_none());
        assert!(is_invalid_markup("<p>a<div>b</div></p>").is_some());
    }

    #[test]
    fn fast_path_accepts_well_formed_safe_markup() {
        for html in [
            "<div><span>hello</span></div>",
            "<section><header><h1>Title</h1></header><main><ul><li>Item 1</li><li>Item 2</li></ul></main></section>",
            "<div><label>Name</label><input><br><button><span>Save</span></button></div>",
            "<div><!$><span>hello</span><!/></div>",
            "<div><!><span> </span></div>",
        ] {
            assert!(is_invalid_markup(html).is_none(), "expected valid: {html}");
        }
    }

    #[test]
    fn fast_path_rejects_and_catches_invalid_markup() {
        for html in [
            "<p><div></div></p>",
            "<table><div></div></table>",
            "<button><button></button></button>",
            "<button><div><button></button></div></button>",
            "<a><a></a></a>",
            "<h1><h2></h2></h1>",
            "<ul><li><li></li></li></ul>",
            "<br></br>",
            "<input><div></div></input>",
            "<div><span></div></span>",
            "<div><span></div>",
        ] {
            assert!(
                is_invalid_markup(html).is_some(),
                "expected invalid: {html}"
            );
        }
        // `<li>` outside `<ul>`/`<ol>` is bypassed by the fast path and
        // delegated to html5ever (which accepts a bare `<li></li>` in body).
        assert!(!super::is_provably_valid_fragment("<li></li>"));
        assert!(!super::is_provably_valid_fragment("<br/>"));
    }

    #[test]
    fn fast_path_handles_leaf_only_p_and_rejects_nested_elements_in_p() {
        assert!(super::is_provably_valid_fragment("<p>#text</p>"));
        assert!(super::is_provably_valid_fragment(
            "<div><p>#text</p><p><!--$-->#text<!--/--></p></div>"
        ));
        assert!(is_invalid_markup("<p>hello</p>").is_none());

        assert!(!super::is_provably_valid_fragment("<p><div></div></p>"));
        assert!(!super::is_provably_valid_fragment("<p><p></p></p>"));
        assert!(!super::is_provably_valid_fragment(
            "<p><span>#text</span></p>"
        ));
        assert!(is_invalid_markup("<p><div></div></p>").is_some());
        assert!(is_invalid_markup("<p><p></p></p>").is_some());
    }
}
