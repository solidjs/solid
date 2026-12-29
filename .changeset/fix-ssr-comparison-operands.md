---
"@solidjs/babel-plugin": patch
"@solidjs/compiler": patch
---

A comparison or arithmetic in server-rendered JSX uses its operands as written. The server escaped them first, so `disabled={"name" in errors()}` threw and `hidden={user() !== selected()}` treated two different objects as equal.
