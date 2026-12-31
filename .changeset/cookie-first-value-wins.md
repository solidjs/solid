---
"@solidjs/web": patch
---

`parseCookieHeader` keeps the first value when a cookie name repeats. Browsers send the cookie with the most specific path first, so a cookie set for `/admin` is no longer replaced by one with the same name set for `/`.
