---
"@solidjs/signals": patch
---

A memo that shows a placeholder while `isPending` is true and requests otherwise (`busy() ? "…" : fetchDetail(id(), extra())`) now requests again when one of the request's inputs changes while it is out. Before, the change was lost and the old answer could show beside the new input.
