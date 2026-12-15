import { describe, expect, it } from 'vitest';
import { mapTransactionToOfficeJob } from '../../domain/simulationMapper';
import type { TransactionRecord } from '../../domain/types';
import { sampleCharacterPose, type AnimState } from '../animator';
import {
  advanceAgentPosition,
  findPathToPoint,
  findWaypointPath,
  pathCrossesAnyObstacle,
  pathCrossesAnyWall,
} from '../navigation';
import {
  buildOfficeTierLayout,
  chairObstacleId,
  NODES,
  resolveOfficeTier,
  type StationId,
} from '../officeLayout';
import {
  computeTreasuryLedLevel,
  computeVaultStackCount,
  OfficeSimulationWorld,
  STAFF_ROSTER,
} from '../officeWorld';

function makeRecord(overrides: Partial<TransactionRecord>): TransactionRecord {
  return {
    id: `tx_${Math.random()}`,
    type: 'EXPENSE',
    amount: 50_000,
    categoryId: 'cat_exp_food',
    categoryName: 'Ăn uống',
    categoryIcon: 'utensils',
    categoryColor: '#F43F5E',
    accountId: 'acc_cash',
    accountName: 'Tiền mặt',
    accountType: 'CASH',
    toAccountId: null,
    toAccountName: null,
    toAccountType: null,
    txDate: '2026-12-02',
    note: '',
    createdAt: '2026-12-02T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
    ...overrides,
  };
}

describe('Phase 3 & Phase 4 Office 3D Simulation', () => {
  it('routes across all 4 rooms via corridor doorways without crossing interior walls', () => {
    const pairs: Array<[StationId, StationId]> = [
      ['RECEPTION_DESK', 'TREASURY_SERVER'],
      ['TREASURY_SERVER', 'VAULT_SHELF'],
      ['VAULT_SHELF', 'ACCOUNTING_DESK'],
      ['ACCOUNTING_DESK', 'EXIT'],
    ];

    for (const [fromId, toId] of pairs) {
      const from = NODES[fromId];
      const path = [from, ...findWaypointPath(from, toId)];
      expect(path.length).toBeGreaterThanOrEqual(2);
      expect(pathCrossesAnyWall(path)).toBe(false);
    }
  });

  it('separates two head-on corridor agents laterally and lets both reach their targets', () => {
    let a = { x: 0, z: -3.0 };
    let b = { x: 0, z: 3.0 };
    const targetA = { x: 0, z: 3.0 };
    const targetB = { x: 0, z: -3.0 };

    let minLateralDelta = 0;
    for (let step = 0; step < 120; step++) {
      const nextA = advanceAgentPosition(a, targetA, [b], 2.5, 0.05);
      const nextB = advanceAgentPosition(b, targetB, [a], 2.5, 0.05);
      a = { x: nextA.x, z: nextA.z };
      b = { x: nextB.x, z: nextB.z };
      minLateralDelta = Math.max(minLateralDelta, Math.abs(a.x - b.x));
      if (nextA.arrived && nextB.arrived) break;
    }

    expect(minLateralDelta).toBeGreaterThan(0.15);
    expect(Math.hypot(a.x - targetA.x, a.z - targetA.z)).toBeLessThan(0.2);
    expect(Math.hypot(b.x - targetB.x, b.z - targetB.z)).toBeLessThan(0.2);
  });

  it('samples finite joint angles for all 10 standard Chibi animations', () => {
    const states: AnimState[] = [
      'IDLE',
      'WALK',
      'CARRY_WALK',
      'SIT',
      'WORK',
      'PICK_UP',
      'DEPOSIT',
      'WITHDRAW',
      'CELEBRATE',
      'REST',
    ];

    for (const state of states) {
      const pose = sampleCharacterPose(state, 0.35, 4);
      for (const value of Object.values(pose)) {
        expect(Number.isFinite(value)).toBe(true);
      }
    }

    const carry = sampleCharacterPose('CARRY_WALK', 0.25, 5);
    expect(carry.leftArmX).toBeLessThan(-1.0);
    expect(carry.rightArmX).toBeLessThan(-1.0);

    const celebrate = sampleCharacterPose('CELEBRATE', 0.15, 0);
    expect(celebrate.rootY).toBeGreaterThan(0);
  });

  it('preempts idle life immediately when a transaction job arrives', () => {
    const world = new OfficeSimulationWorld(5);
    // Run several idle seconds so employees cycle work/rest/chat
    for (let i = 0; i < 120; i++) {
      world.step(0.1);
    }

    const job = mapTransactionToOfficeJob(
      makeRecord({ type: 'INCOME', amount: 15_000_000, accountType: 'BANK' })
    );
    world.enqueueJob(job);

    expect(world.activeJobCount).toBe(1);
    expect(world.queuedJobCount).toBe(0);
    const assigned = world.agents.find((a) => a.activeJob !== null)!;
    expect(assigned.chatBubble).toBeNull();
  });

  it('runs PRD 3-transaction scenario concurrently, records accounting approval, vault bounce, sparkles & floating labels', () => {
    const world = new OfficeSimulationWorld(5);

    const salaryJob = mapTransactionToOfficeJob(
      makeRecord({ type: 'INCOME', amount: 15_000_000, accountType: 'BANK' })
    );
    const withdrawJob = mapTransactionToOfficeJob(
      makeRecord({
        type: 'TRANSFER',
        amount: 2_000_000,
        accountType: 'BANK',
        toAccountType: 'CASH',
      })
    );
    const coffeeJob = mapTransactionToOfficeJob(
      makeRecord({ type: 'EXPENSE', amount: 35_000, accountType: 'CASH' })
    );

    world.enqueueJob(salaryJob);
    world.enqueueJob(withdrawJob);
    world.enqueueJob(coffeeJob);

    // All 3 dispatched simultaneously to 3 distinct employees
    expect(world.activeJobCount).toBe(3);

    let sawApprovalRing = false;
    let sawVaultBounce = false;
    let sawSparkle = false;
    let sawCelebrate = false;
    const seenLabels = new Set<string>();

    for (let i = 0; i < 400; i++) {
      world.step(0.05);
      if (world.agents.some((a) => a.approvalProgress !== null && a.approvalProgress > 0)) {
        sawApprovalRing = true;
      }
      if (world.vaultBounceAmplitude > 0.2) sawVaultBounce = true;
      if (world.sparkleBursts.length > 0) sawSparkle = true;
      if (world.agents.some((a) => a.animState === 'CELEBRATE')) sawCelebrate = true;
      for (const lbl of world.floatingLabels) {
        seenLabels.add(lbl.text);
      }
    }

    expect(sawApprovalRing).toBe(true);
    expect(sawVaultBounce).toBe(true);
    expect(sawSparkle).toBe(true);
    expect(sawCelebrate).toBe(true);
    expect(seenLabels.has('+15.000.000 đ')).toBe(true);
    expect(seenLabels.has('Chuyển nội bộ 2.000.000 đ')).toBe(true);
    expect(seenLabels.has('-35.000 đ')).toBe(true);
  });

  it('completes identical jobs faster at 2x speed and drains all work cleanly on skipAll()', () => {
    const runAtSpeed = (speed: 1 | 2): number => {
      const world = new OfficeSimulationWorld(5);
      world.setSpeedMultiplier(speed);
      world.enqueueJob(
        mapTransactionToOfficeJob(
          makeRecord({ type: 'EXPENSE', amount: 250_000, accountType: 'CASH' })
        )
      );
      let ticks = 0;
      while (world.activeJobCount > 0 && ticks < 500) {
        world.step(0.05);
        ticks++;
      }
      return ticks;
    };

    const ticks1x = runAtSpeed(1);
    const ticks2x = runAtSpeed(2);
    expect(ticks2x).toBeLessThan(ticks1x * 0.65);

    const worldSkip = new OfficeSimulationWorld(2);
    for (let i = 0; i < 5; i++) {
      worldSkip.enqueueJob(
        mapTransactionToOfficeJob(makeRecord({ type: 'EXPENSE', amount: 40_000, accountType: 'CASH' }))
      );
    }
    expect(worldSkip.activeJobCount).toBe(2);
    expect(worldSkip.queuedJobCount).toBe(3);

    worldSkip.skipAll();
    expect(worldSkip.activeJobCount).toBe(0);
    expect(worldSkip.queuedJobCount).toBe(0);
    expect(worldSkip.floatingLabels.length).toBeGreaterThan(0);
  });

  it('scales vault cash stacks, treasury LEDs, and staff roster count cleanly', () => {
    expect(computeVaultStackCount(0)).toBe(0);
    expect(computeVaultStackCount(-10_000)).toBe(0);
    expect(computeVaultStackCount(35_000)).toBe(1);
    expect(computeVaultStackCount(2_000_000)).toBe(4);
    expect(computeVaultStackCount(50_000_000)).toBe(24);

    expect(computeTreasuryLedLevel(0)).toBe(0);
    expect(computeTreasuryLedLevel(15_000_000)).toBe(4);
    expect(computeTreasuryLedLevel(80_000_000)).toBe(5);

    const world = new OfficeSimulationWorld(5);
    expect(world.agents).toHaveLength(5);
    world.setMaxStaff(10);
    expect(world.agents).toHaveLength(10);

    for (const profile of STAFF_ROSTER) {
      expect(profile.vestColor).toMatch(/^#[0-9A-F]{6}$/i);
      expect(profile.tieColor).toMatch(/^#[0-9A-F]{6}$/i);
      expect(profile.bottomColor).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('expands office size across 3 tiers with 1-to-1 workstations and screen-facing rotationY', () => {
    expect(resolveOfficeTier(1, 5)).toBe(1);
    expect(resolveOfficeTier(2, 7)).toBe(2);
    expect(resolveOfficeTier(3, 8)).toBe(2);
    expect(resolveOfficeTier(4, 10)).toBe(3);

    const t1 = buildOfficeTierLayout(1, 5);
    const t2 = buildOfficeTierLayout(2, 7);
    const t3 = buildOfficeTierLayout(4, 10);
    expect(t2.halfWidth).toBeGreaterThan(t1.halfWidth);
    expect(t2.halfDepth).toBeGreaterThan(t1.halfDepth);
    expect(t3.halfWidth).toBeGreaterThan(t2.halfWidth);
    expect(t3.halfDepth).toBeGreaterThan(t2.halfDepth);

    for (const [level, staffCount] of [
      [1, 5],
      [2, 7],
      [3, 8],
      [5, 10],
    ] as const) {
      const world = new OfficeSimulationWorld(staffCount, level);
      expect(world.layout.workstations).toHaveLength(staffCount);
      expect(world.agents).toHaveLength(staffCount);

      for (let i = 0; i < staffCount; i++) {
        const agent = world.agents[i];
        const ws = world.layout.workstations[i];
        expect(agent.x).toBeCloseTo(ws.seatPos.x, 4);
        expect(agent.z).toBeCloseTo(ws.seatPos.z, 4);
        expect(agent.rotationY).toBeCloseTo(ws.facingY, 4);
        expect(agent.rotationY).not.toBe(0);
        // Ensure seatPos is never buried inside any furniture or wall obstacle (except its own chair)
        expect(
          pathCrossesAnyObstacle(
            [ws.seatPos, ws.seatPos],
            world.layout.obstacles,
            0.05,
            chairObstacleId(ws.stationId)
          )
        ).toBe(false);
      }
    }
  });

  it('routes between workstations, printer, water cooler and stations without clipping furniture or walls', () => {
    for (const [level, staffCount] of [
      [1, 5],
      [5, 10],
    ] as const) {
      const layout = buildOfficeTierLayout(level, staffCount);
      const destinations = [
        layout.breakFacilities[0].primarySlot, // WATER_COOLER
        layout.breakFacilities[1].primarySlot, // PRINTER
        layout.jobStationSlots.RECEPTION_DESK[0],
        layout.jobStationSlots.ACCOUNTING_DESK[0],
        layout.jobStationSlots.TREASURY_SERVER[0],
        layout.jobStationSlots.VAULT_SHELF[0],
      ];

      for (const ws of layout.workstations) {
        for (const dest of destinations) {
          const path = [ws.seatPos, ...findPathToPoint(ws.seatPos, dest, layout)];
          expect(path.length).toBeGreaterThanOrEqual(2);
          expect(
            pathCrossesAnyObstacle(path, layout.obstacles, 0.05, chairObstacleId(ws.stationId))
          ).toBe(false);
          expect(pathCrossesAnyWall(path, layout.interiorWalls)).toBe(false);
        }
      }
    }
  });

  it('uses standing STAMP pose for accounting approval instead of mid-air sitting WORK', () => {
    const world = new OfficeSimulationWorld(5, 1);
    world.enqueueJob(
      mapTransactionToOfficeJob(
        makeRecord({ type: 'INCOME', amount: 12_000_000, accountType: 'BANK' })
      )
    );

    let sawStamp = false;
    for (let i = 0; i < 240; i++) {
      world.step(0.05);
      if (world.agents.some((a) => a.animState === 'STAMP' && a.approvalProgress !== null)) {
        sawStamp = true;
      }
    }
    expect(sawStamp).toBe(true);
    expect(sampleCharacterPose('STAMP', 0.2).rootY).toBeGreaterThan(-0.05);
  });

  it('queues politely at crowded break spots without infinite circular orbiting', () => {
    const world = new OfficeSimulationWorld(10, 5);
    // Force every agent's desk timer to expire immediately so multiple agents seek break spots simultaneously
    for (const agent of world.agents) {
      agent.idleTimer = 0.01;
    }

    const queuePositions = new Map<string, Array<{ x: number; z: number }>>();
    const walkStreaks = new Map<string, number>();
    const nearTargetWalkSec = new Map<string, number>();
    let maxWalkStreakSec = 0;
    let maxNearTargetWalkSec = 0;
    let sawQueuedIdle = false;

    for (let stepIdx = 0; stepIdx < 480; stepIdx++) {
      world.step(0.05);

      // Verify per-facility capacity invariant: at most 1 RESTING and 1 QUEUED_BREAK
      const restCounts = new Map<string, number>();
      const queueCounts = new Map<string, number>();
      for (const agent of world.agents) {
        if (agent.idleMode === 'RESTING' && agent.targetBreakId) {
          restCounts.set(agent.targetBreakId, (restCounts.get(agent.targetBreakId) ?? 0) + 1);
        }
        if (agent.idleMode === 'QUEUED_BREAK' && agent.targetBreakId) {
          sawQueuedIdle = true;
          expect(agent.animState).toBe('IDLE');
          queueCounts.set(agent.targetBreakId, (queueCounts.get(agent.targetBreakId) ?? 0) + 1);
          const hist = queuePositions.get(agent.profile.id) ?? [];
          hist.push({ x: agent.x, z: agent.z });
          queuePositions.set(agent.profile.id, hist);
        }

        if (agent.animState === 'WALK' || agent.animState === 'CARRY_WALK') {
          const streak = (walkStreaks.get(agent.profile.id) ?? 0) + 0.05;
          walkStreaks.set(agent.profile.id, streak);
          maxWalkStreakSec = Math.max(maxWalkStreakSec, streak);

          const finalWp = agent.waypoints[agent.waypoints.length - 1];
          if (finalWp && Math.hypot(finalWp.x - agent.x, finalWp.z - agent.z) < 0.9) {
            const nearSec = (nearTargetWalkSec.get(agent.profile.id) ?? 0) + 0.05;
            nearTargetWalkSec.set(agent.profile.id, nearSec);
            maxNearTargetWalkSec = Math.max(maxNearTargetWalkSec, nearSec);
          } else {
            nearTargetWalkSec.set(agent.profile.id, 0);
          }
        } else {
          walkStreaks.set(agent.profile.id, 0);
          nearTargetWalkSec.set(agent.profile.id, 0);
        }
      }

      for (const c of restCounts.values()) expect(c).toBeLessThanOrEqual(1);
      for (const c of queueCounts.values()) expect(c).toBeLessThanOrEqual(1);
    }

    if (sawQueuedIdle) {
      for (const hist of queuePositions.values()) {
        if (hist.length >= 2) {
          const d = Math.hypot(hist[hist.length - 1].x - hist[0].x, hist[hist.length - 1].z - hist[0].z);
          expect(d).toBeLessThan(0.01);
        }
      }
    }

    // Walking close to destination (< 0.9m) must settle swiftly rather than orbiting in circles
    expect(maxNearTargetWalkSec).toBeLessThan(1.2);
    // Even across the large Tier 3 HQ (~20m cross-office walk), no walk lasts endlessly
    expect(maxWalkStreakSec).toBeLessThan(15.0);
  });

  it('auto-repaths out of room corner when doorway avoidance pushes an agent behind a wall', () => {
    const world = new OfficeSimulationWorld(7, 2);
    const nam = world.agents.find((a) => a.profile.id === 'staff_nam')!;
    const hung = world.agents.find((a) => a.profile.id === 'staff_hung')!;
    const cooler = world.layout.breakFacilities.find((f) => f.id === 'WATER_COOLER')!;
    const printer = world.layout.breakFacilities.find((f) => f.id === 'PRINTER')!;

    // Simulate Nam pushed behind the SE Accounting wall corner while still holding a stale corridor waypoint
    nam.x = -1.78;
    nam.z = -2.75;
    nam.idleMode = 'GO_BREAK';
    nam.targetBreakId = 'WATER_COOLER';
    nam.breakSlotRole = 'PRIMARY';
    nam.waypoints = [{ x: cooler.primarySlot.x, z: cooler.primarySlot.z }];

    // Simulate Hung approaching PRINTER through the same Accounting doorway
    hung.x = -1.45;
    hung.z = -3.35;
    hung.idleMode = 'GO_BREAK';
    hung.targetBreakId = 'PRINTER';
    hung.breakSlotRole = 'PRIMARY';
    hung.waypoints = findPathToPoint({ x: hung.x, z: hung.z }, printer.primarySlot, world.layout);

    let escapedViaDoorway = false;
    let reachedCooler = false;

    for (let stepIdx = 0; stepIdx < 160; stepIdx++) {
      world.step(0.05);
      if (nam.z <= -3.15 && nam.x > -1.8) {
        escapedViaDoorway = true;
      }
      if (
        (nam.idleMode as string) === 'RESTING' &&
        Math.hypot(nam.x - cooler.primarySlot.x, nam.z - cooler.primarySlot.z) < 0.2
      ) {
        reachedCooler = true;
        break;
      }
    }

    expect(escapedViaDoorway).toBe(true);
    expect(reachedCooler).toBe(true);
  });

  it('routes expanded-office staff around all other chairs in both outbound and return paths across all tiers', () => {
    for (const [level, staffCount] of [
      [1, 5],
      [2, 8],
      [4, 10],
    ] as const) {
      const layout = buildOfficeTierLayout(level, staffCount);
      const waypointsToCheck = [
        layout.nodes.DOOR_RECEPTION,
        layout.nodes.DOOR_ACCOUNTING,
        layout.nodes.DOOR_TREASURY,
        layout.nodes.DOOR_VAULT,
        layout.nodes.CORRIDOR_CENTER,
        layout.breakFacilities[0].primarySlot,
        layout.breakFacilities[1].primarySlot,
        layout.jobStationSlots.RECEPTION_DESK[0],
        layout.jobStationSlots.ACCOUNTING_DESK[0],
        layout.jobStationSlots.TREASURY_SERVER[0],
        layout.jobStationSlots.VAULT_SHELF[0],
      ];

      for (const ws of layout.workstations) {
        const ownChair = chairObstacleId(ws.stationId);
        const otherChairs = layout.obstacles.filter(
          (obs) => obs.id.startsWith('chair_') && obs.id !== ownChair
        );
        expect(otherChairs).toHaveLength(layout.workstations.length - 1);

        for (const pt of waypointsToCheck) {
          const outbound = [ws.seatPos, ...findPathToPoint(ws.seatPos, pt, layout, ownChair)];
          expect(outbound.length).toBeGreaterThanOrEqual(2);
          expect(pathCrossesAnyObstacle(outbound, otherChairs, 0.05)).toBe(false);
          expect(pathCrossesAnyObstacle(outbound, layout.obstacles, 0.05, ownChair)).toBe(false);

          const inbound = [pt, ...findPathToPoint(pt, ws.seatPos, layout, ownChair)];
          expect(inbound.length).toBeGreaterThanOrEqual(2);
          expect(pathCrossesAnyObstacle(inbound, otherChairs, 0.05)).toBe(false);
          expect(pathCrossesAnyObstacle(inbound, layout.obstacles, 0.05, ownChair)).toBe(false);
        }
      }
    }
  });

  it('prevents walking agents and visitors from clipping through occupied or empty chairs across Tier 2, Tier 3, and mid-walk expansion', () => {
    const assertNoChairClipping = (world: OfficeSimulationWorld) => {
      const chairObstacles = world.layout.obstacles.filter((o) => o.id.startsWith('chair_'));

      for (const agent of world.agents) {
        const isWalking = agent.animState === 'WALK' || agent.animState === 'CARRY_WALK';
        if (!isWalking) continue;
        const ownChair = chairObstacleId(agent.profile.homeStation);
        for (const rect of chairObstacles) {
          if (rect.id === ownChair) continue;
          const inside =
            agent.x > rect.minX &&
            agent.x < rect.maxX &&
            agent.z > rect.minZ &&
            agent.z < rect.maxZ;
          expect(inside).toBe(false);
        }
      }

      for (const visitor of world.visitors) {
        for (const rect of chairObstacles) {
          const inside =
            visitor.x > rect.minX &&
            visitor.x < rect.maxX &&
            visitor.z > rect.minZ &&
            visitor.z < rect.maxZ;
          expect(inside).toBe(false);
        }
      }
    };

    // Case A & B: Run Tier 2 (8 staff) and Tier 3 (10 staff) with concurrent jobs + idle break walks
    for (const [level, staffCount] of [
      [2, 8],
      [4, 10],
    ] as const) {
      const world = new OfficeSimulationWorld(staffCount, level);
      for (const agent of world.agents) {
        agent.idleTimer = 0.02;
      }

      world.enqueueJob(
        mapTransactionToOfficeJob(
          makeRecord({ type: 'INCOME', amount: 15_000_000, accountType: 'BANK' })
        )
      );
      world.enqueueJob(
        mapTransactionToOfficeJob(
          makeRecord({
            type: 'TRANSFER',
            amount: 3_000_000,
            accountType: 'BANK',
            toAccountType: 'CASH',
          })
        )
      );
      world.enqueueJob(
        mapTransactionToOfficeJob(
          makeRecord({ type: 'EXPENSE', amount: 120_000, accountType: 'CASH' })
        )
      );

      for (let tick = 0; tick < 360; tick++) {
        world.step(0.05);
        assertNoChairClipping(world);
      }

      // Freeze new break triggers once quiet and let everyone return smoothly to their own desk
      for (const agent of world.agents) {
        if (agent.activeJob === null && agent.idleMode === 'AT_DESK') agent.idleTimer = 60;
      }
      for (let tick = 0; tick < 500; tick++) {
        world.step(0.05);
        assertNoChairClipping(world);
        for (const agent of world.agents) {
          if (agent.activeJob === null && agent.idleMode === 'AT_DESK') agent.idleTimer = 60;
        }
        if (
          world.agents.every((a) => a.activeJob === null && a.idleMode === 'AT_DESK') &&
          world.queuedJobCount === 0 &&
          world.visitors.length === 0
        ) {
          break;
        }
      }

      for (let i = 0; i < world.agents.length; i++) {
        const agent = world.agents[i];
        const ws = world.layout.workstations[i];
        expect(agent.activeJob).toBeNull();
        expect(agent.idleMode).toBe('AT_DESK');
        expect(agent.x).toBeCloseTo(ws.seatPos.x, 2);
        expect(agent.z).toBeCloseTo(ws.seatPos.z, 2);
      }
    }

    // Case C: Expand mid-walk from Tier 1 (5) -> Tier 2 (8) -> Tier 3 (10)
    const expandingWorld = new OfficeSimulationWorld(5, 1);
    expandingWorld.enqueueJob(
      mapTransactionToOfficeJob(
        makeRecord({ type: 'INCOME', amount: 9_000_000, accountType: 'BANK' })
      )
    );
    expandingWorld.enqueueJob(
      mapTransactionToOfficeJob(
        makeRecord({ type: 'EXPENSE', amount: 95_000, accountType: 'CASH' })
      )
    );

    for (let tick = 0; tick < 25; tick++) {
      expandingWorld.step(0.05);
      assertNoChairClipping(expandingWorld);
    }

    expandingWorld.setModifiers(8, 1.0, [], 2);
    assertNoChairClipping(expandingWorld);
    for (let tick = 0; tick < 25; tick++) {
      expandingWorld.step(0.05);
      assertNoChairClipping(expandingWorld);
    }

    expandingWorld.setModifiers(10, 1.0, [], 4);
    assertNoChairClipping(expandingWorld);
    for (let tick = 0; tick < 500; tick++) {
      expandingWorld.step(0.05);
      assertNoChairClipping(expandingWorld);
      for (const agent of expandingWorld.agents) {
        if (agent.activeJob === null && agent.idleMode === 'AT_DESK') agent.idleTimer = 60;
      }
      if (
        expandingWorld.agents.every((a) => a.activeJob === null && a.idleMode === 'AT_DESK') &&
        expandingWorld.queuedJobCount === 0 &&
        expandingWorld.visitors.length === 0
      ) {
        break;
      }
    }

    for (let i = 0; i < expandingWorld.agents.length; i++) {
      const agent = expandingWorld.agents[i];
      const ws = expandingWorld.layout.workstations[i];
      expect(agent.activeJob).toBeNull();
      expect(agent.idleMode).toBe('AT_DESK');
      expect(agent.x).toBeCloseTo(ws.seatPos.x, 2);
      expect(agent.z).toBeCloseTo(ws.seatPos.z, 2);
    }
  });
});
