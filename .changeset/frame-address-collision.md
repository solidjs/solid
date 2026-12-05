---
"@solidjs/web": patch
---

Frames: two server component calls with different arguments no longer share a frame address, so one mount can no longer show another call's markup (#5284). The argument digest now quotes strings, tells numbers from strings, names `URL` / `URLSearchParams` and other class instances by their own string form, and hashes with FNV-1a.
