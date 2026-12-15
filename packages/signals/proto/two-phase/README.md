# Two-phase prototype (12-15)

Standalone engine: ordinary height-ordered propagation + staging + holds +
async + ownership/zombies (base), with optimism as a second sequential
propagation over the same queue discipline. `//@opt ... //@end` regions are
the optimism layer; `node strip.js engine.js base.js` builds the base.

Run: `node accept.test.js` (acceptance, optimism build), `node base.test.js`
(base semantics; `ENGINE=./base.js node base.test.js` for the stripped build),
`node bench.js ./base.js` / `./engine.js` (sync bench).

Per node: `v` committed/displayed, `pv` proposal (+hold), `dv` display
proposal (+lane). `deps` = display links (src.subs), `pdeps` = proposal links
(src.psubs), present only while the node is diverged. Links carry `obs`
('l' latest, 'p' isPending) only when made by an ahead read.

Flush: phase 1 (proposal) -> commit ready holds (park held passes: committed
links become the display set, D-10; zombies kept) -> repeat while phase 1 has
work -> phase 2 (display, from marks collected during phase 1 and commit) ->
land ready lanes -> converge -> render effects (leaves, read the screen).
