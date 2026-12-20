---
"@solidjs/compiler": patch
"@solidjs/babel-plugin": patch
---

An attribute or class toggle that is the only dynamic binding in its template no longer writes to the DOM when its expression re-runs with an equal value. Templates with two or more dynamic bindings already skipped the write. Properties, style properties, `open`, `hidden` and `multiple` are still written on every run.
