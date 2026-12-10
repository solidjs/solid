---
"@solidjs/web": patch
---

Delegated events no longer treat a form control named `host` as a shadow root host: the walk stops at a detached form instead of looping (#5365), and `e.target` is no longer retargeted to that control.
