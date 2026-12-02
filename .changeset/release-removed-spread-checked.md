---
"@solidjs/web": patch
---

A JSX spread that drops `checked`, `value` or `selected` clears it once and then leaves it alone, so a later unrelated prop change in the same spread no longer clears a checkbox, radio, typed text or chosen option the user set since.
