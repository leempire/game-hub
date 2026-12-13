// 同时作业的六辆车可能各在不同田区。每个格子有四个顶点、每顶点两个 float。
// 保留最大的七个空区间，其余连续合批，避免单帧提交上百个极小写入。
const maxParts = 8;
const joinGap = 96;
export function uploadRanges(ids: ReadonlySet<number>, size: number): [number, number][] {
  if (!ids.size) return [];
  if (ids.size > 1024) return [[0, size]];
  const ordered = Array.from(ids).sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i < ordered.length; i++) {
    const gap = ordered[i] - ordered[i - 1] - 1;
    if (gap <= joinGap) continue;
    let k = 0;
    while (k < gaps.length && ordered[gaps[k]] - ordered[gaps[k] - 1] - 1 >= gap) k++;
    if (k === maxParts - 1) continue;
    gaps.splice(k, 0, i);
    if (gaps.length === maxParts) gaps.pop();
  }
  gaps.sort((a, b) => a - b);
  const out: [number, number][] = [];
  let start = 0;
  for (const offset of gaps) {
    out.push([ordered[start], ordered[offset - 1] + 1]);
    start = offset;
  }
  out.push([ordered[start], ordered[ordered.length - 1] + 1]);
  return out;
}
