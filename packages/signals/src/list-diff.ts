// `@solidjs/web` bundles its own copy: one shared by both would see too many array kinds for V8.
/** Collects the old positions that moved or left and the new ones to fill; `shift` hears of kept rows. @internal */
export function diffLists(
  old: readonly any[],
  list: readonly any[],
  left: number[],
  fresh: number[],
  shift?: (i: number, j: number) => void,
  key?: ((item: any) => any) | 0
): void {
  let i = 0,
    j = 0,
    end = old.length,
    newEnd = list.length,
    look = end + newEnd,
    k: number,
    lim: number,
    gone: boolean,
    came: boolean,
    a: any,
    b: any;
  while (i < end && j < newEnd)
    if ((a = old[i]) === (b = list[j]) || (key && key(a) === key(b))) {
      i !== j && shift && shift(i, j);
      i++;
      j++;
      look += 2;
    } else if ((a = old[end - 1]) === (b = list[newEnd - 1]) || (key && key(a) === key(b))) {
      --end !== --newEnd && shift && shift(end, newEnd);
    } else {
      gone = came = false;
      // The next rows line up: one row took another's place.
      lim = old[i + 1] === list[j + 1] ? 0 : Math.min(look, Math.max(end - i, newEnd - j));
      // Reads come before the bounds checks, or V8 optimizes and deoptimizes this loop forever.
      for (k = 0; !gone && !came && ++k < lim; ) {
        gone = old[i + k] === list[j] && i + k < end && (k < 16 || old[i + k + 1] === list[j + 1]);
        came =
          list[j + k] === old[i] &&
          j + k < newEnd &&
          (k < 16 || list[j + k + 1] === old[i + 1]) &&
          (k > 1 || !gone);
      }
      // In neither window, or in both (a swap): step over one of each.
      if (gone === came) {
        lim && (look >>= 1);
        k = 1;
      }
      while (k--) {
        if (gone || !came) left.push(i++);
        if (came || !gone) fresh.push(j++);
      }
    }
  while (i < end) left.push(i++);
  while (j < newEnd) fresh.push(j++);
}
