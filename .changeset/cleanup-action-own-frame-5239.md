---
"@solidjs/signals": patch
---

An action started in a cleanup or an effect callback no longer reaches into later work: a guess it leaves is dropped when it holds nothing instead of showing under the next action (#5239), and its waiting holds back neither a later action's writes (#5251) nor an effect's write or a guess's correction from the same landing (#5257).
