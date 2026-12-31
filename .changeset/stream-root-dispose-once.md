---
"@solidjs/web": patch
---

`renderToStream` disposes its root once. Awaiting a stream and then piping it, or a consumer that failed after the render ended, disposed it again; by then the pooled root could belong to another request's render, which lost its content or failed with "Cannot get child id from owner without an id" (#5805).
