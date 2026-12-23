---
"@solidjs/signals": patch
---

An optimistic list derived from another store shows writes to that store while another action's guess on the list is out: replaced, added and removed rows now land beneath the guess, as they do for a list derived from a plain array (#5575).
