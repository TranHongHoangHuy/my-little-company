import {
  EDGES,
  INTERIOR_WALLS,
  NODES,
  WALKABLE_BOUNDS,
  type StationId,
  type Vec2,
  type WallSegment,
} from './officeLayout';

const ADJACENCY: Record<StationId, Array<{ id: StationId; cost: number }>> = (() => {
  const map = {} as Record<StationId, Array<{ id: StationId; cost: number }>>;
  for (const key of Object.keys(NODES) as StationId[]) {
    map[key] = [];
  }
  for (const [a, b] of EDGES) {
    const dx = NODES[a].x - NODES[b].x;
    const dz = NODES[a].z - NODES[b].z;
    const cost = Math.hypot(dx, dz);
    map[a].push({ id: b, cost });
    map[b].push({ id: a, cost });
  }
  return map;
})();

function ccw(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (cz - az) * (bx - ax) - (bz - az) * (cx - ax);
}

export function segmentsIntersect(
  a: Vec2,
  b: Vec2,
  c: Vec2,
  d: Vec2
): boolean {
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

export function findNearestVisibleNode(from: Vec2): StationId {
  let bestId: StationId = 'CORRIDOR_CENTER';
  let bestDist = Infinity;

  for (const id of Object.keys(NODES) as StationId[]) {
    const node = NODES[id];
    const dist = Math.hypot(node.x - from.x, node.z - from.z);
    if (dist < bestDist && !pathCrossesAnyWall([from, node])) {
      bestDist = dist;
      bestId = id;
    }
  }

  if (bestDist < Infinity) return bestId;

  // Fallback to Euclidean nearest node if right against a corner
  for (const id of Object.keys(NODES) as StationId[]) {
    const node = NODES[id];
    const dist = Math.hypot(node.x - from.x, node.z - from.z);
    if (dist < bestDist) {
      bestDist = dist;
      bestId = id;
    }
  }
  return bestId;
}

export function findWaypointPath(from: Vec2, targetId: StationId): Vec2[] {
  const targetPos = NODES[targetId];
  if (Math.hypot(targetPos.x - from.x, targetPos.z - from.z) < 0.05) {
    return [{ ...targetPos }];
  }

  if (!pathCrossesAnyWall([from, targetPos])) {
    return [{ ...targetPos }];
  }

  const startId = findNearestVisibleNode(from);
  const dist = new Map<StationId, number>();
  const prev = new Map<StationId, StationId | null>();
  const unvisited = new Set<StationId>(Object.keys(NODES) as StationId[]);

  for (const id of unvisited) {
    dist.set(id, Infinity);
    prev.set(id, null);
  }
  dist.set(startId, 0);

  while (unvisited.size > 0) {
    let current: StationId | null = null;
    let currentDist = Infinity;
    for (const id of unvisited) {
      const d = dist.get(id) ?? Infinity;
      if (d < currentDist) {
        currentDist = d;
        current = id;
      }
    }
    if (current === null || current === targetId || currentDist === Infinity) break;

    unvisited.delete(current);
    for (const edge of ADJACENCY[current]) {
      if (!unvisited.has(edge.id)) continue;
      const alt = currentDist + edge.cost;
      if (alt < (dist.get(edge.id) ?? Infinity)) {
        dist.set(edge.id, alt);
        prev.set(edge.id, current);
      }
    }
  }

  const nodeChain: StationId[] = [];
  let cursor: StationId | null = targetId;
  while (cursor) {
    nodeChain.unshift(cursor);
    cursor = prev.get(cursor) ?? null;
  }

  if (nodeChain[0] !== startId) {
    return [{ ...NODES[startId] }, { ...targetPos }];
  }

  const waypoints = nodeChain.map((id) => ({ ...NODES[id] }));
  if (waypoints.length > 0 && Math.hypot(waypoints[0].x - from.x, waypoints[0].z - from.z) < 0.12) {
    waypoints.shift();
  }
  return waypoints.length > 0 ? waypoints : [{ ...targetPos }];
}

export function clampWalkable(pos: Vec2): Vec2 {
  return {
    x: Math.min(WALKABLE_BOUNDS.maxX, Math.max(WALKABLE_BOUNDS.minX, pos.x)),
    z: Math.min(WALKABLE_BOUNDS.maxZ, Math.max(WALKABLE_BOUNDS.minZ, pos.z)),
  };
}

export function advanceAgentPosition(
  agentPos: Vec2,
  targetPos: Vec2,
  neighbors: readonly Vec2[],
  speed: number,
  dt: number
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

  let steerX = dirX;
  let steerZ = dirZ;

  // Mutual separation + right-hand corridor sidestep when neighbors are close
  const avoidRadius = 0.85;
  for (const other of neighbors) {
    const ox = agentPos.x - other.x;
    const oz = agentPos.z - other.z;
    const d = Math.hypot(ox, oz);
    if (d > 0.0001 && d < avoidRadius) {
      const weight = (avoidRadius - d) / avoidRadius;
      // Radial push away from neighbor
      steerX += (ox / d) * weight * 1.45;
      steerZ += (oz / d) * weight * 1.45;
      // Right-hand tangential sidestep relative to heading (-dirZ, dirX) prevents head-on lock
      steerX += -dirZ * weight * 1.15;
      steerZ += dirX * weight * 1.15;
    }
  }

  const steerLen = Math.hypot(steerX, steerZ) || 1;
  const normX = steerX / steerLen;
  const normZ = steerZ / steerLen;

  const step = Math.min(distToTarget, speed * dt);
  const next = clampWalkable({
    x: agentPos.x + normX * step,
    z: agentPos.z + normZ * step,
  });

  const nextDist = Math.hypot(targetPos.x - next.x, targetPos.z - next.z);
  return {
    x: next.x,
    z: next.z,
    rotationY: Math.atan2(normX, normZ),
    arrived: nextDist <= 0.14,
  };
}
