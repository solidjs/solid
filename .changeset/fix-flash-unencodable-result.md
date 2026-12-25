---
"@solidjs/web": patch
---

A form posted without JavaScript whose server function returns or throws a value JSON cannot encode, such as an object with a bigint id, now shows its outcome on the next page (as `true`, with `truncated` set) instead of an error or a failed request.
