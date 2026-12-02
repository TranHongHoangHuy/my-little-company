import { describe, expect, it } from 'vitest';
import { mapTransactionToOfficeJob } from '../../domain/simulationMapper';
import type { TransactionRecord } from '../../domain/types';
import { sampleCharacterPose, type AnimState } from '../animator';
import { advanceAgentPosition, findWaypointPath, pathCrossesAnyWall } from '../navigation';
import { NODES, type StationId } from '../officeLayout';
import {
  computeTreasuryLedLevel,
  computeVaultStackCount,
  OfficeSimulationWorld,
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
  });
});
