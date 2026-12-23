---
"@solidjs/babel-plugin": patch
"@solidjs/compiler": patch
---

Client-rendered `<pre>` and `<listing>` keep a line break that follows a leading dynamic child. `<pre>{title()}{"\n"}{line()}</pre>` lost the break, and an element with a handler or binding after it threw on mount.
