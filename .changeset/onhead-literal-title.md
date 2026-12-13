---
"@solidjs/web": patch
---

Embedded renders (`onHead`) now deliver the `useHead` title as a literal `<title data-dh="title">` tag instead of an inline retitle script, so the served HTML carries the real title for crawlers and link previews. A host that also writes its own `<title>` should route that title through `useHead`, or place the `onHead` string ahead of its own tag.
