---
"@solidjs/web": patch
---

Seek past foreign leading nodes (such as browser-extension `<style>` elements prepended to `<head>`) in `getNextMarker()` during hydration so whole-document hydration does not crash or alter CSS cascade order.
