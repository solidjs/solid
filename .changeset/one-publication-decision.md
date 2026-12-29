---
"@solidjs/signals": patch
---

A held change no longer shows half of itself when landing it starts a new request: content that must be rebuilt is prepared before the change commits, and its cleanup, commit and effects happen together once every request has its answer. When a held change replaces a nested render effect, the old content's cleanup now runs before the new content's first run, as in every ordinary update.
