import {
  DEFAULT_TIER1_LAYOUT,
  INTERIOR_WALLS,
  type ObstacleRect,
  type OfficeTierLayout,
  type StationId,
  type Vec2,
  type WallSegment,
} from './officeLayout';

export interface NeighborAgentInfo {
  x: number;
  z: number;
  isMoving?: boolean;
  isSeated?: boolean;
}

const GRID_CELL = 0.28;
const OBSTACLE_MARGIN = 0.22;
const SMOOTH_MARGIN = 0.20;

function ccw(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (cz - az) * (bx - ax) - (bz - az) * (cx - ax);
}

export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const d1 = ccw(a.x, a.z, c.x, c.z, d.x, d.z);
  const d2 = ccw(b.x, b.z, c.x, c.z, d.x, d.z);
  const d3 = ccw(a.x, a.z, b.x, b.z, c.x, c.z);
  const d4 = ccw(a.x, a.z, b.x, b.z, d.x, d.z);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function pathCrossesAnyWall(
  points: Vec2[],
  walls: readonly WallSegment[] = INTERIOR_WALLS
): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    for (const w of walls) {
      if (segmentsIntersect(p1, p2, { x: w.x1, z: w.z1 }, { x: w.x2, z: w.z2 })) {
        return true;
      }
    }
  }
  return false;
}

function pointInsideRect(p: Vec2, rect: ObstacleRect, margin = 0): boolean {
  return (
    p.x >= rect.minX - margin &&
    p.x <= rect.maxX + margin &&
    p.z >= rect.minZ - margin &&
    p.z <= rect.maxZ + margin
  );
}

/** Liang-Barsky slab clipping test for segment AB against an AABB expanded by `margin`. */
export function segmentIntersectsRect(
  a: Vec2,
  b: Vec2,
  rect: ObstacleRect,
  margin = 0
): boolean {
  const minX = rect.minX - margin;
  const maxX = rect.maxX + margin;
  const minZ = rect.minZ - margin;
  const maxZ = rect.maxZ + margin;

  const dx = b.x - a.x;
  const dz = b.z - a.z;

  let tMin = 0;
  let tMax = 1;

  const axes: ReadonlyArray<[number, number, number, number]> = [
    [-dx, a.x - minX, dx, maxX - a.x],
    [-dz, a.z - minZ, dz, maxZ - a.z],
  ];

  for (const [p1, q1, p2, q2] of axes) {
    for (const [p, q] of [
      [p1, q1],
      [p2, q2],
    ]) {
      if (Math.abs(p) < 1e-9) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > tMax) return false;
          if (r > tMin) tMin = r;
        } else {
          if (r < tMin) return false;
          if (r < tMax) tMax = r;
        }
      }
    }
  }

  return tMin <= tMax;
}

export type ObstacleIgnoreFilter = string | ReadonlySet<string> | undefined;

function isObstacleIgnored(id: string, ignore?: ObstacleIgnoreFilter): boolean {
  if (!ignore) return false;
  return typeof ignore === 'string' ? id === ignore : ignore.has(id);
}

export function segmentIntersectsAnyObstacle(
  a: Vec2,
  b: Vec2,
  obstacles: readonly ObstacleRect[],
  margin = 0,
  ignoreObstacles?: ObstacleIgnoreFilter
): boolean {
  for (const rect of obstacles) {
    if (isObstacleIgnored(rect.id, ignoreObstacles)) continue;
    if (segmentIntersectsRect(a, b, rect, margin)) return true;
  }
  return false;
}

export function pathCrossesAnyObstacle(
  points: readonly Vec2[],
  obstacles: readonly ObstacleRect[],
  margin = 0,
  ignoreObstacles?: ObstacleIgnoreFilter
): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    if (segmentIntersectsAnyObstacle(points[i], points[i + 1], obstacles, margin, ignoreObstacles)) {
      return true;
    }
  }
  return false;
}

interface NavGrid {
  cols: number;
  rows: number;
  minX: number;
  minZ: number;
  blocked: Uint8Array;
}

const navGridCache = new WeakMap<OfficeTierLayout, NavGrid>();

function isPointBlocked(pos: Vec2, obstacles: readonly ObstacleRect[], margin: number): boolean {
  for (const rect of obstacles) {
    if (pointInsideRect(pos, rect, margin)) return true;
  }
  return false;
}

function getOrBuildNavGrid(layout: OfficeTierLayout): NavGrid {
  const cached = navGridCache.get(layout);
  if (cached) return cached;

  const { walkableBounds, obstacles } = layout;
  const cols = Math.floor((walkableBounds.maxX - walkableBounds.minX) / GRID_CELL) + 1;
  const rows = Math.floor((walkableBounds.maxZ - walkableBounds.minZ) / GRID_CELL) + 1;
  const blocked = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const z = walkableBounds.minZ + r * GRID_CELL;
    for (let c = 0; c < cols; c++) {
      const x = walkableBounds.minX + c * GRID_CELL;
      if (isPointBlocked({ x, z }, obstacles, OBSTACLE_MARGIN)) {
        blocked[r * cols + c] = 1;
      }
    }
  }

  const grid: NavGrid = {
    cols,
    rows,
    minX: walkableBounds.minX,
    minZ: walkableBounds.minZ,
    blocked,
  };
  navGridCache.set(layout, grid);
  return grid;
}

function cellCenter(grid: NavGrid, col: number, row: number): Vec2 {
  return {
    x: grid.minX + col * GRID_CELL,
    z: grid.minZ + row * GRID_CELL,
  };
}

function findClosestOpenCell(
  grid: NavGrid,
  pos: Vec2,
  obstacles: readonly ObstacleRect[],
  ignoreObstacles?: ObstacleIgnoreFilter
): { col: number; row: number } {
  const baseCol = Math.max(0, Math.min(grid.cols - 1, Math.round((pos.x - grid.minX) / GRID_CELL)));
  const baseRow = Math.max(0, Math.min(grid.rows - 1, Math.round((pos.z - grid.minZ) / GRID_CELL)));

  if (grid.blocked[baseRow * grid.cols + baseCol] === 0) {
    return { col: baseCol, row: baseRow };
  }

  let bestCol = baseCol;
  let bestRow = baseRow;
  let bestScore = Infinity;

  for (let radius = 1; radius <= 5; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const c = baseCol + dc;
        const r = baseRow + dr;
        if (c < 0 || c >= grid.cols || r < 0 || r >= grid.rows) continue;
        if (grid.blocked[r * grid.cols + c] !== 0) continue;

        const center = cellCenter(grid, c, r);
        const dist = Math.hypot(center.x - pos.x, center.z - pos.z);
        const linePenalty = segmentIntersectsAnyObstacle(pos, center, obstacles, 0.04, ignoreObstacles) ? 2.0 : 0;
        const score = dist + linePenalty;
        if (score < bestScore) {
          bestScore = score;
          bestCol = c;
          bestRow = r;
        }
      }
    }
    if (bestScore < Infinity) {
      return { col: bestCol, row: bestRow };
    }
  }

  return { col: baseCol, row: baseRow };
}

function smoothWaypoints(
  rawPoints: Vec2[],
  obstacles: readonly ObstacleRect[],
  ignoreObstacles?: ObstacleIgnoreFilter
): Vec2[] {
  if (rawPoints.length <= 2) return rawPoints;

  const smoothed: Vec2[] = [rawPoints[0]];
  let anchor = 0;

  while (anchor < rawPoints.length - 1) {
    let furthest = anchor + 1;
    for (let probe = rawPoints.length - 1; probe > anchor + 1; probe--) {
      if (!segmentIntersectsAnyObstacle(rawPoints[anchor], rawPoints[probe], obstacles, SMOOTH_MARGIN, ignoreObstacles)) {
        furthest = probe;
        break;
      }
    }
    smoothed.push(rawPoints[furthest]);
    anchor = furthest;
  }

  return smoothed;
}

const DIRECTIONS_8: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

function buildEffectiveIgnore(
  from: Vec2,
  to: Vec2,
  obstacles: readonly ObstacleRect[],
  ignoreObstacleId?: string
): ObstacleIgnoreFilter {
  let single = ignoreObstacleId;
  let multi: Set<string> | null = null;

  for (const rect of obstacles) {
    if (!rect.id.startsWith('chair_')) continue;
    if (pointInsideRect(from, rect, 0.02) || pointInsideRect(to, rect, 0.02)) {
      if (!single) {
        single = rect.id;
      } else if (single !== rect.id) {
        if (!multi) {
          multi = new Set<string>([single]);
        }
        multi.add(rect.id);
      }
    }
  }

  return multi ?? single;
}

export function findPathToPoint(
  from: Vec2,
  to: Vec2,
  layout: OfficeTierLayout = DEFAULT_TIER1_LAYOUT,
  ignoreObstacleId?: string
): Vec2[] {
  if (Math.hypot(to.x - from.x, to.z - from.z) < 0.05) {
    return [{ ...to }];
  }

  const effectiveIgnore = buildEffectiveIgnore(from, to, layout.obstacles, ignoreObstacleId);

  if (!segmentIntersectsAnyObstacle(from, to, layout.obstacles, OBSTACLE_MARGIN, effectiveIgnore)) {
    return [{ ...to }];
  }

  const grid = getOrBuildNavGrid(layout);
  const startCell = findClosestOpenCell(grid, from, layout.obstacles, effectiveIgnore);
  const goalCell = findClosestOpenCell(grid, to, layout.obstacles, effectiveIgnore);

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const startIdx = startCell.row * grid.cols + startCell.col;
  const goalIdx = goalCell.row * grid.cols + goalCell.col;

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goalCell.col - startCell.col, goalCell.row - startCell.row);
  const openList: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let reached = false;
  while (openList.length > 0) {
    let bestPos = 0;
    let bestF = fScore[openList[0]];
    for (let i = 1; i < openList.length; i++) {
      const f = fScore[openList[i]];
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }

    const current = openList[bestPos];
    openList[bestPos] = openList[openList.length - 1];
    openList.pop();
    inOpen[current] = 0;

    if (current === goalIdx) {
      reached = true;
      break;
    }

    closed[current] = 1;
    const c = current % grid.cols;
    const r = Math.floor(current / grid.cols);

    for (const [dc, dr, stepCost] of DIRECTIONS_8) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;

      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx] === 1 || grid.blocked[nIdx] === 1) continue;

      // Prevent diagonal corner-cutting across table/wall corners
      if (dc !== 0 && dr !== 0) {
        if (grid.blocked[r * grid.cols + nc] === 1 || grid.blocked[nr * grid.cols + c] === 1) {
          continue;
        }
      }

      const tentativeG = gScore[current] + stepCost;
      if (tentativeG < gScore[nIdx]) {
        parent[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goalCell.col - nc, goalCell.row - nr);
        if (inOpen[nIdx] === 0) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!reached) {
    return [{ ...to }];
  }

  const chain: Vec2[] = [];
  let cursor = goalIdx;
  while (cursor !== -1) {
    const cc = cursor % grid.cols;
    const rr = Math.floor(cursor / grid.cols);
    chain.unshift(cellCenter(grid, cc, rr));
    if (cursor === startIdx) break;
    cursor = parent[cursor];
  }

  const rawPoints = [{ ...from }, ...chain, { ...to }];
  const smoothed = smoothWaypoints(rawPoints, layout.obstacles, effectiveIgnore);
  smoothed.shift(); // remove `from`

  if (smoothed.length > 0 && Math.hypot(smoothed[0].x - from.x, smoothed[0].z - from.z) < 0.08) {
    if (smoothed.length > 1) smoothed.shift();
  }

  return smoothed.length > 0 ? smoothed : [{ ...to }];
}

export function findWaypointPath(
  from: Vec2,
  targetId: StationId,
  layout: OfficeTierLayout = DEFAULT_TIER1_LAYOUT
): Vec2[] {
  const targetPos = layout.nodes[targetId] ?? DEFAULT_TIER1_LAYOUT.nodes[targetId];
  return findPathToPoint(from, targetPos, layout);
}

export function clampWalkable(
  pos: Vec2,
  bounds: OfficeTierLayout['walkableBounds'] = DEFAULT_TIER1_LAYOUT.walkableBounds
): Vec2 {
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, pos.x)),
    z: Math.min(bounds.maxZ, Math.max(bounds.minZ, pos.z)),
  };
}

export function resolveObstacleCollisions(
  pos: Vec2,
  obstacles: readonly ObstacleRect[],
  bounds: OfficeTierLayout['walkableBounds'],
  radius = 0.2,
  ignoreObstacles?: ObstacleIgnoreFilter
): Vec2 {
  let x = pos.x;
  let z = pos.z;

  for (let pass = 0; pass < 2; pass++) {
    for (const rect of obstacles) {
      if (isObstacleIgnored(rect.id, ignoreObstacles)) continue;
      const closestX = Math.max(rect.minX, Math.min(rect.maxX, x));
      const closestZ = Math.max(rect.minZ, Math.min(rect.maxZ, z));
      const dx = x - closestX;
      const dz = z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq > radius * radius) continue;

      if (distSq > 1e-8) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        x += (dx / dist) * push;
        z += (dz / dist) * push;
      } else {
        // Center landed inside obstacle: push out through the nearest face + radius
        const leftPen = x - rect.minX;
        const rightPen = rect.maxX - x;
        const topPen = z - rect.minZ;
        const bottomPen = rect.maxZ - z;
        const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
        if (minPen === leftPen) x = rect.minX - radius;
        else if (minPen === rightPen) x = rect.maxX + radius;
        else if (minPen === topPen) z = rect.minZ - radius;
        else z = rect.maxZ + radius;
      }
    }
  }

  return clampWalkable({ x, z }, bounds);
}

function chooseSafeSidestepDir(
  agentPos: Vec2,
  dirX: number,
  dirZ: number,
  layout?: OfficeTierLayout,
  ignoreObstacles?: ObstacleIgnoreFilter
): { x: number; z: number } {
  const rightX = -dirZ;
  const rightZ = dirX;
  if (!layout) return { x: rightX, z: rightZ };

  const probeDist = 0.48;
  const probeR = {
    x: agentPos.x + rightX * probeDist,
    z: agentPos.z + rightZ * probeDist,
  };
  if (!segmentIntersectsAnyObstacle(agentPos, probeR, layout.obstacles, 0.16, ignoreObstacles)) {
    return { x: rightX, z: rightZ };
  }

  const leftX = dirZ;
  const leftZ = -dirX;
  const probeL = {
    x: agentPos.x + leftX * probeDist,
    z: agentPos.z + leftZ * probeDist,
  };
  if (!segmentIntersectsAnyObstacle(agentPos, probeL, layout.obstacles, 0.16, ignoreObstacles)) {
    return { x: leftX, z: leftZ };
  }

  return { x: 0, z: 0 };
}

export function advanceAgentPosition(
  agentPos: Vec2,
  targetPos: Vec2,
  neighbors: ReadonlyArray<Vec2 | NeighborAgentInfo>,
  speed: number,
  dt: number,
  layout?: OfficeTierLayout,
  ignoreObstacleId?: string
): { x: number; z: number; rotationY: number; arrived: boolean } {
  const dx = targetPos.x - agentPos.x;
  const dz = targetPos.z - agentPos.z;
  const distToTarget = Math.hypot(dx, dz);

  if (distToTarget <= 0.14) {
    return {
      x: targetPos.x,
      z: targetPos.z,
      rotationY: distToTarget > 0.001 ? Math.atan2(dx, dz) : 0,
      arrived: true,
    };
  }

  const dirX = dx / distToTarget;
  const dirZ = dz / distToTarget;
  const sidestep = chooseSafeSidestepDir(agentPos, dirX, dirZ, layout, ignoreObstacleId);

  let steerX = dirX;
  let steerZ = dirZ;

  for (const other of neighbors) {
    const ox = agentPos.x - other.x;
    const oz = agentPos.z - other.z;
    const d = Math.hypot(ox, oz);
    if (d <= 0.0001) continue;

    const isSeated = 'isSeated' in other && Boolean(other.isSeated);
    const isMoving = 'isMoving' in other ? other.isMoving !== false : true;
    const aheadDot = (dirX * (other.x - agentPos.x) + dirZ * (other.z - agentPos.z)) / d;

    if (isSeated) {
      const avoidR = 0.52;
      if (d < avoidR) {
        const w = (avoidR - d) / avoidR;
        steerX += (ox / d) * w * 0.95;
        steerZ += (oz / d) * w * 0.95;
        if (aheadDot > 0.15) {
          steerX += sidestep.x * w * 0.85;
          steerZ += sidestep.z * w * 0.85;
        }
      }
      continue;
    }

    if (!isMoving) {
      const avoidR = 0.56;
      if (d < avoidR) {
        const w = (avoidR - d) / avoidR;
        if (distToTarget < 0.45) {
          steerX += (ox / d) * w * 0.2;
          steerZ += (oz / d) * w * 0.2;
        } else {
          steerX += (ox / d) * w * 1.0;
          steerZ += (oz / d) * w * 1.0;
          if (aheadDot > 0.35) {
            steerX += sidestep.x * w * 0.65;
            steerZ += sidestep.z * w * 0.65;
          }
        }
      }
      continue;
    }

    // Both moving: gentle mutual separation + wall-aware sidestep when approaching
    const avoidR = 0.82;
    if (d < avoidR) {
      const w = (avoidR - d) / avoidR;
      steerX += (ox / d) * w * 1.35;
      steerZ += (oz / d) * w * 1.35;
      if (aheadDot > -0.15) {
        steerX += sidestep.x * w * 1.1;
        steerZ += sidestep.z * w * 1.1;
      }
    }
  }

  const steerLen = Math.hypot(steerX, steerZ) || 1;
  const normX = steerX / steerLen;
  const normZ = steerZ / steerLen;

  const step = Math.min(distToTarget, speed * dt);
  const candidate = {
    x: agentPos.x + normX * step,
    z: agentPos.z + normZ * step,
  };

  const next = layout
    ? resolveObstacleCollisions(candidate, layout.obstacles, layout.walkableBounds, 0.2, ignoreObstacleId)
    : clampWalkable(candidate);

  const nextDist = Math.hypot(targetPos.x - next.x, targetPos.z - next.z);
  return {
    x: next.x,
    z: next.z,
    rotationY: Math.atan2(normX, normZ),
    arrived: nextDist <= 0.14,
  };
}
