---
"@solidjs/web": patch
---

Keep a pending `<Loading>` boundary's server-rendered elements in the document when a sibling boundary in the same insert resumes first. They were removed at the sibling's resume and re-inserted at their own. A boundary whose server output is text only is not covered yet.
