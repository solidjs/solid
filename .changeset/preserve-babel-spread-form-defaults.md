---
"@solidjs/babel-plugin": patch
---

Preserve literal `defaultValue`, `defaultChecked`, and `defaultSelected` beside JSX spreads so form edits survive unrelated updates and form reset restores the authored defaults.
