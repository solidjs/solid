---
"@solidjs/signals": patch
---

Fix a derived optimistic store showing a row's old value after an accepted write replaced the row while another action's guess on the list was pending (#5575).
