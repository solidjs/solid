// @ts-nocheck
// Shared head-management logic (see docs/head-management-rfc.md).
//
// Environment-agnostic: identity computation, tag classification, and the
// last-committed-group resolution model, imported by both `server.js` and
// `client.js`. Everything with an environment (markup rendering, patch
// emission, DOM apply, ownership) lives in the respective entry.

import { devCheck } from "./diagnostics.js";

export const HEAD_ELIGIBLE_TAGS = new Set(["title", "meta", "link", "style", "script", "base"]);

// Attribute names ride markup, patch payloads, and setAttribute calls
// verbatim; anything a user could sneak markup or invalid names through is
// rejected instead of escaped.
export const HEAD_ATTR_NAME = /^[a-zA-Z_][a-zA-Z0-9_:.-]*$/;

// link rels whose value is earliness rather than "which one wins" — the
// resource class. Identity-deduped by URL + qualifying attributes, emitted
// eagerly, never replaced or retracted (except stylesheets, whose removal is
// visible and follows the owner on the client). Icons are deliberately NOT
// here: an icon's value is which one wins (favicon swapping is a real
// pattern), so they are replaceable.
export const RESOURCE_LINK_RELS = new Set([
  "preload",
  "modulepreload",
  "prefetch",
  "preconnect",
  "dns-prefetch",
  "stylesheet"
]);

// Attributes that qualify a resource identity: the same href preloaded
// `as="image"` and `as="fetch"` are different requests, and crossorigin
// changes cacheability. URL alone is not the identity. Integrity, referrer
// policy, and fetch priority are deliberately first-registration metadata:
// conflicting declarations do not create another resource identity.
export const RESOURCE_QUALIFIERS = [
  "as",
  "crossorigin",
  "type",
  "media",
  "imagesrcset",
  "imagesizes"
];

// Stylesheet attributes that are pure fetch metadata: they change how the
// sheet is fetched, not whether it applies. A stylesheet whose extra
// attributes all come from this set is exactly as render-critical as a plain
// one and participates in boundary reveal gating. Condition-changing
// attributes (media, title/alternate, disabled) exclude a sheet from gating —
// holding a reveal on a sheet that may never apply would block content on a
// low-priority fetch.
export const STYLESHEET_FETCH_META = new Set([
  "crossorigin",
  "integrity",
  "referrerpolicy",
  "fetchpriority"
]);

export function evalHeadValue(v) {
  return typeof v === "function" ? v() : v;
}

// Evaluates a props record: getter values are called once. `presets` carries
// values already evaluated earlier (a link's `rel`, peeked at registration to
// classify), so their getters are not called a second time. `key` is not a
// prop and is handled by the caller; `children` is the text body.
export function evalHeadProps(props, presets) {
  const out = {};
  for (const name in props)
    out[name] = presets && name in presets ? presets[name] : evalHeadValue(props[name]);
  return out;
}

// Classifies a raw (unevaluated) tag descriptor. Only `rel` needs its value
// to classify a link — it is read (and a getter called) at registration
// time; the peeked value is reused so getters still run at most once.
// `style`/`script` classify on prop *presence* (href/src), which never
// forces evaluation.
export function classifyHeadTag(desc) {
  const tag = desc.tag;
  if (tag === "link") {
    const raw = evalHeadValue(desc.props && desc.props.rel);
    // `rel` is a token list whose keywords HTML matches ASCII
    // case-insensitively: `StyleSheet`, ` stylesheet ` and `stylesheet`
    // are the same link to a browser. Normalize once, here — the preset
    // carries the canonical spelling into props, so classification,
    // identity, reveal gating and adoption all see one form instead of
    // forking on the author's capitalization.
    const rel =
      typeof raw === "string"
        ? asciiLowerCase(raw)
            .split(/[\t\n\f\r ]+/)
            .filter(Boolean)
            .join(" ")
        : raw;
    return { resource: RESOURCE_LINK_RELS.has(rel), rel };
  }
  if (tag === "style") return { resource: !!(desc.props && "href" in desc.props) };
  if (tag === "script") return { resource: !!(desc.props && "src" in desc.props) };
  return { resource: false };
}

// Canonical comparison value for one qualifier, or `null` when the attribute
// is not part of the request. Two rules the raw prop value does not express:
//
//   - `false` is ABSENCE, not a value. Both attribute writers drop it, so
//     `crossorigin={cond && "anonymous"}` must not fork an identity whose
//     markup is byte-identical to the unqualified one.
//   - `crossorigin` is a CORS settings attribute: three states, not a string
//     range. Absent is No CORS; `use-credentials` (ASCII case-insensitive) is
//     Use Credentials; every OTHER present value — `""`, a bare attribute, an
//     invalid value — is Anonymous. `crossorigin=""` and `crossorigin="anonymous"`
//     are one request and must be one identity, or the same font ships twice
//     and the client mounts a second link instead of adopting the server's.
//   - `as` is an enumerated attribute, ASCII case-insensitive: registration
//     lowercases it before emitting, so identity and adoption must fold the
//     same way or a client `as="IMAGE"` never adopts the server's `as="image"`.
//   - the responsive pair is filtered at registration: `""` and any
//     non-string value never reach the markup, so they must read as absent
//     here too, or a client `imagesrcset: ""` mounts a second link beside a
//     server link that (correctly) carries none.
// The standalone frame client mirrors this function; keep them in step.
export function qualifierValue(name, value) {
  if (value == null || value === false) return null;
  if (name === "imagesrcset" || name === "imagesizes")
    return typeof value === "string" && value !== "" ? value : null;
  const v = value === true ? "" : String(value);
  if (name === "as") return asciiLowerCase(v);
  if (name !== "crossorigin") return v;
  return v.length === 15 && v.toLowerCase() === "use-credentials" ? v.toLowerCase() : "anonymous";
}

// HTML compares rel/as ASCII case-insensitively; toLowerCase would fold a
// non-ASCII character onto an ASCII one the parser never matches.
export function asciiLowerCase(value) {
  return value.replace(/[A-Z]/g, c => String.fromCharCode(c.charCodeAt(0) + 32));
}

// Script types whose body is JSON: importmap and speculationrules, which
// HTML matches ASCII case-insensitively without stripping whitespace, and
// JSON MIME types as MIME Sniffing defines them (essence `application/json`
// or `text/json`, or a `+json` subtype), parsed with HTTP whitespace only.
// Without the `u` flag, `i` folds ASCII letters only. The type is checked
// as `String` writes the attribute (a Symbol included, which `test` alone
// would throw on), so `true` (an empty `type`) and absent values never match.
const JSON_SCRIPT_TYPE =
  /^(?:importmap|speculationrules)$|^[\t\n\r ]*(?:application\/json|text\/json|[\w!#$%&'*+.^`|~-]+\/[\w!#$%&'*+.^`|~-]*\+json)[\t\n\r ]*(?:;|$)/i;

// A script body is raw text: the server rewrites `</script` so it cannot
// close the element early, but `<!--` followed by `<script` moves the
// tokenizer into the double-escaped state, where the real `</script>` no
// longer ends it. JSON scripts take every `<` as `\u003C` instead, which
// parses back to the same value. The client writes and compares the same
// text so it can adopt the server's element; other bodies pass through.
export function headBodyText(tag, props, text) {
  return tag === "script" && JSON_SCRIPT_TYPE.test(String(props.type))
    ? text.replace(/</g, "\\u003C")
    : text;
}

// Identity for a resource-class tag (evaluated props). Qualifier values are
// length-prefixed: plain `:q=value` concatenation let a value containing the
// delimiters forge another qualifier (`type: "a:media=b"` collided with
// `type: "a", media: "b"`), which silently dropped the second resource. The
// responsive attributes made that reachable — a source set is a long free-form
// string that routinely carries `:` and `=`. The URL is length-prefixed for the
// same reason: it is free-form too, and `/loader:type=6:module` with no `type`
// otherwise reads as `/loader` with `type: "module"`. `tag` and `rel` come
// from closed sets and cannot carry the delimiters.
export function resourceIdentity(tag, props) {
  const url = String(props.href || props.src || "");
  let id = "res:" + tag + ":" + (props.rel || "") + ":" + url.length + ":" + url;
  for (let i = 0; i < RESOURCE_QUALIFIERS.length; i++) {
    const q = RESOURCE_QUALIFIERS[i];
    const value = qualifierValue(q, props[q]);
    if (value !== null) id += ":" + q + "=" + value.length + ":" + value;
  }
  return id;
}

// Identity for a replaceable tag (evaluated props). `unique` supplies a
// stable per-registration fallback for tags with no natural identity
// (inline style/script without an explicit key). Returns the identity
// string; `title` is a hard singleton (`key` cannot fork it) and
// `base`/`meta[charset]` are shell-only singletons.
export function replaceableIdentity(tag, props, key, unique) {
  if (tag === "title") return "title";
  if (tag === "base") return "base";
  if (tag === "meta" && props.charset != null) return "charset";
  if (key != null) return tag + ":key:" + key;
  if (tag === "meta") {
    // `media` qualifies identity: multiple metas differing by media query
    // (e.g. theme-color light/dark) are spec-blessed and must coexist —
    // consistent with `media` qualifying resource identities.
    for (const ns of ["name", "property", "http-equiv"])
      if (props[ns] != null)
        return (
          "meta:" + ns + ":" + props[ns] + (props.media != null ? ":media=" + props.media : "")
        );
    return unique;
  }
  if (tag === "link") {
    const rel = props.rel || "";
    // Icons are replaceable with an identity that EXCLUDES href — a swapped
    // icon replaces its predecessor (favicon swapping) — while `sizes`/`type`
    // variants (ico + svg + apple-touch sizes) coexist as separate identities.
    // The legacy `shortcut icon` spelling is the icon keyword with a dead
    // token in front of it, so it shares the plain icon identity.
    const iconRel = rel === "shortcut icon" ? "icon" : rel;
    if (iconRel === "icon" || iconRel === "apple-touch-icon")
      return (
        "link:" +
        iconRel +
        (props.sizes != null ? ":sizes=" + props.sizes : "") +
        (props.type != null ? ":type=" + props.type : "")
      );
    return "link:" + rel + ":" + (props.href || "");
  }
  return unique; // inline style/script without a key: append-only
}

// Last-committed-group resolution. `groups` is an array of
// `{ seq, tags: [{ tag, props, identity }] }` — evaluated tags with
// identities attached. Returns `Map<identity, { seq, tags }>` where `tags`
// is the winning group's full set for that identity (set replacement: a
// later group's tags for an identity replace the earlier group's set
// wholesale). Iteration order of the map is not meaningful; callers order
// output themselves.
export function resolveHead(groups) {
  const winners = new Map();
  const sorted = groups.slice().sort((a, b) => a.seq - b.seq);
  for (let i = 0; i < sorted.length; i++) {
    const group = sorted[i];
    const byIdentity = new Map();
    for (let j = 0; j < group.tags.length; j++) {
      const t = group.tags[j];
      let list = byIdentity.get(t.identity);
      if (!list) byIdentity.set(t.identity, (list = []));
      list.push(t);
    }
    for (const [identity, tags] of byIdentity) {
      if (identity === "title") {
        if ("_SOLID_DEV_" && tags.length > 1)
          devCheck({
            code: "HEAD_TAG_INVALID",
            kind: "head",
            severity: "warn",
            message:
              "[HEAD_TAG_INVALID] Multiple <title> tags in one head group; the last one wins.",
            data: { reason: "duplicate-title", detail: tags.length }
          });
        winners.set(identity, { seq: group.seq, tags: [tags[tags.length - 1]] });
      } else {
        winners.set(identity, { seq: group.seq, tags });
      }
    }
  }
  return winners;
}
