// Three small facts the enumeration does not show.
// 1. Two requests of one hold read the same object-returning memo.
const memo = () => ({ t: "cal" });
const perPass = [memo(), memo()], shared = memo(), viaRecord = [shared, shared];
const reasks = (seen, committed) => seen.filter(v => v !== committed).length;
console.log("two requests, one object memo. Asked again at the landing:",
  "each request keeps its own copy, landing adopts the first:", reasks(perPass, perPass[0]),
  "| one answer found through the memo:", reasks(viaRecord, shared));
// 2. prev. The memo appends to its previous answer. C's flag comes and goes before A lands.
const log = (prev, t) => [...prev, t];
const committed = [""];
let chained = committed; for (const t of ["cal", "cal,notes", "cal"]) chained = log(chained, t);
let base; for (const t of ["cal", "cal,notes", "cal"]) base = log(committed, t);
console.log("prev = the hold's last prospective answer:", JSON.stringify(chained), "| prev = the committed answer:", JSON.stringify(base));
// 3. prev moves although no input of the answer did: another hold commits the memo in between.
const kept = log(committed, "cal"), after = log([...committed, "other landing"], "cal");
console.log("asked before the other landing:", JSON.stringify(kept), "| run at A's landing:", JSON.stringify(after));
