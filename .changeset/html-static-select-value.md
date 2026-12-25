---
"@solidjs/html": patch
---

A static `value` on a `<select>` or `<textarea>` now applies, as it does in JSX (#3167). A template like `<select value="pro">` set a `value` attribute, which browsers ignore, so the first option was selected and a `<textarea value="Hello" />` was empty.
