---
"@solidjs/signals": patch
---

Content inside `<Show>` or an inline condition no longer runs once more with the value that just closed it. In a production build, `{user => user().name}` under `<Show when={user()}>` could read `null` and stop the app when a memo beside it also read the same signal (#5869).
