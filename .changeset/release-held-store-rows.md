---
"@solidjs/signals": patch
---

A store row that changed while an async update was pending is garbage collected once it is removed. An app that did not import `createOptimisticStore` kept every such row for as long as the page lived.
