---
"@solidjs/html": patch
---

A valueless `prop:` attribute (`<input prop:checked />`) now sets the property to `true`, as JSX does since #4180, instead of writing a literal `prop:checked` attribute and leaving the property unset.
