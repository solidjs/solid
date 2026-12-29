---
"@solidjs/signals": patch
---

Reading a failed async source no longer requests it again. A memo or effect re-run by its own inputs, such as a summary's filter, sees the source's error. The source is asked again when its own inputs change, when it is refreshed, or when an `Errored` that caught it is reset (#5566).
