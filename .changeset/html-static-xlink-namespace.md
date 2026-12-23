---
"@solidjs/html": patch
---

Static `xlink:` and `xml:` attributes on SVG and MathML elements now get their namespaces, as the HTML parser gives them. A template like `<svg><use xlink:href="#icon" /></svg>` set a plain `xlink:href` attribute, which browsers ignore, so the icon never rendered.
