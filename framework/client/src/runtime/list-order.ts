/**
 * The old positions of surviving rows, read in their new order, tell us
 * which rows can stay in the DOM. A new row has position -1.
 *
 * Return null if all survivors are already in order. Otherwise mark a
 * longest increasing subsequence. Every other survivor needs one move.
 */
export function stationaryRows(oldIndices: Int32Array): Uint8Array | null {
  let last = -1;
  let i = 0;
  for (; i < oldIndices.length; i++) {
    const old = oldIndices[i];
    if (old < 0) continue;
    if (old < last) break;
    last = old;
  }
  if (i === oldIndices.length) return null;

  // tails[k] ends a chain of length k+1 with the smallest old index.
  // Remember its predecessor before a later row replaces that tail.
  const tails: number[] = [];
  const previous = new Int32Array(oldIndices.length);
  for (let row = 0; row < oldIndices.length; row++) {
    const old = oldIndices[row];
    if (old < 0) continue;
    let low = 0;
    let high = tails.length;
    // Most rows in a nearly sorted list just extend the longest chain.
    if (high && oldIndices[tails[high - 1]] < old) low = high;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (oldIndices[tails[mid]] < old) low = mid + 1;
      else high = mid;
    }
    previous[row] = low === 0 ? -1 : tails[low - 1];
    tails[low] = row;
  }

  const keep = new Uint8Array(oldIndices.length);
  for (let row = tails[tails.length - 1]; row >= 0; row = previous[row]) {
    keep[row] = 1;
  }
  return keep;
}
