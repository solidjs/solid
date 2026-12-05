---
"@solidjs/web": patch
---

Adopting server-emitted head resources during hydration no longer walks the whole document once per resource. The lookup checks `<head>` first and only reaches `<body>` (stream-emitted boundary links) when the head has no match, so a page with many preload links hydrates faster. Which element is adopted is unchanged.
