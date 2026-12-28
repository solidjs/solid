---
"@solidjs/babel-plugin": patch
---

Update the bundled `parse5` to 8.1.1, the first patched release for GHSA-wp8c-jm64-5g84, and move it to `devDependencies`. The plugin only runs its bundled copy, so installing it no longer adds `parse5` to a project or its audit.
