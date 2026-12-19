---
"@solidjs/universal": patch
---

Use the renderer's `createSentinel()` when a child beside a sibling renders nothing. Hosts without text nodes can now mount and close a `<Show>` without creating an empty text node.
