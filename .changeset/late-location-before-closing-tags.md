---
"@solidjs/web": patch
---

`createSSRResponse` writes the redirect script of a `Location` set after the shell before a streamed document's closing `</body></html>`. It was written after `</html>`, outside the document.
