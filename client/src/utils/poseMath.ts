// src/utils/poseMath.ts
// Small math helpers for MediaPipe Pose landmarks

export type Lm = { x: number; y: number; z?: number; visibility?: number };

export function dist(a: Lm, b: Lm) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

export function angleABC(a: Lm, b: Lm, c: Lm) {
  // angle at B formed by A-B-C in degrees
  const abx = a.x - b.x, aby = a.y - b.y;
  const cbx = c.x - b.x, cby = c.y - b.y;
  const dot = abx * cbx + aby * cby;
  const ab = Math.sqrt(abx * abx + aby * aby);
  const cb = Math.sqrt(cbx * cbx + cby * cby);
  const cos = Math.max(-1, Math.min(1, dot / (ab * cb + 1e-9)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function mid(a: Lm, b: Lm): Lm {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function visibleEnough(lm: Lm, min = 0.4) {
  if (lm.visibility === undefined) return true;
  return lm.visibility >= min;
}