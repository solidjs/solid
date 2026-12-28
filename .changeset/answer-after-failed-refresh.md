---
"@solidjs/signals": patch
---

Show the last answer after a refresh failed in between. While an action was open, a refresh that answered and then one that failed left readers with the earlier answer for good, for example a removed row that came back (#5775).
