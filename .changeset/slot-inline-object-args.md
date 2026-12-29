---
"@solidjs/web": patch
---

A server component slot argument that builds a new object per read (`row={{ id: r.id }}`) no longer halts the page. It is compared by its contents, so an unchanged object is sent once instead of on every commit, and an object that changes in the response's last flush now arrives with its data.
