---
"@solidjs/html": patch
---

A static `defaultValue`, `defaultChecked`, `defaultSelected` or `defaultMuted` now applies, as it does in JSX. A template like `<input defaultValue="Ada" />` set a `defaultvalue` attribute, which browsers ignore, so the field was empty. Beside a `defaultValue`, a static `value` is now set as a property, so it shows and a form reset returns to the default.
