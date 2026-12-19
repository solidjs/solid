---
"@solidjs/web": patch
---

`renderToStream` writes a document's closing `</body></html>` last, after the content, scripts and `onCompleteAll` writes that stream after the shell. They were written after `</html>`, outside the document.
