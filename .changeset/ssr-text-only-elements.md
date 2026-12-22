---
"@solidjs/web": patch
---

Server-rendered text passed into `<title>`, `<textarea>`, `<style>` or `<script>` through a single expression no longer contains literal `<!--!$-->` separators. Examples are `<Title>Inbox ({count()})</Title>` with a `Title` that renders `<title>{props.children}</title>`, and an array of lines in a `<textarea>`. In a server component, a `<textarea>` no longer shows live-hole markers either.
