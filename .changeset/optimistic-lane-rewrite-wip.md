---
"@solidjs/signals": patch
"@solidjs/web": patch
"solid-js": patch
---

Work in progress: the optimistic layer, `latest` and `isPending` are rebuilt on a new lane engine, and optimistic stores use one list model again (a list's rows in order are one node; a structural guess is kept as an edit and re-made over a different answer). Not ready to release: about 300 signals and 63 web tests still fail.
