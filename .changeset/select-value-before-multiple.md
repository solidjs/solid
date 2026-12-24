---
"@solidjs/web": patch
---

A `<select>` whose array `value` is written before a dynamic `multiple` (`<select value={ids()} multiple={multi()}>`, or `multiple` from a later spread) now selects every matching option. Only the last one was selected.
