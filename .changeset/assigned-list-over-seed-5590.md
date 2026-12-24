---
"@solidjs/signals": patch
---

Assigning a list or object in an optimistic store now shows at once when the new value happens to equal what the store held before its first answer (#5590). `rows = []` on a store seeded with an empty list used to be dropped, leaving the old rows on screen until the action ended.
