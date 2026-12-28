---
"@solidjs/babel-plugin": patch
---

Update `parse5` to `^8.1.1`, the first version without GHSA-wp8c-jm64-5g84. The previous range could only install affected versions, so `npm audit` failed for every project using the plugin, and the published bundle contained the affected parser.
