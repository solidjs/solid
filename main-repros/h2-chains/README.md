# How far per-hold execution lifetimes spread

Model only; no engine change. Outputs are in the `.txt` files.

- `graph.mjs`: one graph, one node per memo, an execution per hold only where that hold's landing differs
  from the screen. Landed branches stay on screen, and later landings wait for their new answers.
- `fuzz.mjs <graphs> <prev> [prevnodes|x] [join]`: random graphs with 3-4 holds plus plain writes as holds of
  their own, reads chosen by earlier reads, shared async memos, objects and owned children. Every landed
  frame is compared with a full recomputation. `never prevnodes` ignores `prev` and must report wrong frames.
- `scale.mjs`: holds, depth, consumers and inputs varied one at a time; progress with stuck requests.
- `prev-churn.mjs`: commits to a memo while a hold's request on it is out.

`join` settles holds as one when both need a new answer from the same async node on screen (D-9).

Not modelled: guesses made while others are open, display lanes, Loading boundaries, errors, stores,
branches leaving the screen, disposal order. Owned children are counted, not executed.
