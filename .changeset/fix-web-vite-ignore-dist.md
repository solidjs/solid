---
"@solidjs/web": patch
---

Keep the `@vite-ignore` directive on `loadModuleAssets`' dynamic import in the browser bundles, so Vite no longer warns on the prebundled `@solidjs/web` when `cacheDir` is outside `node_modules`.
