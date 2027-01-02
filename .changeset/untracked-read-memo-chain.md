---
"@solidjs/signals": patch
---

An untracked read of a memo chain inside a flush now sees that flush's value, for a chain two or more memos from the written signal (#5376).
