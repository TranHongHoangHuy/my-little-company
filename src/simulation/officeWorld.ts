import { formatActiveMoney, getActiveCurrencySpec, t } from '../i18n';
import type {
  CarryVisual,
  CfoInsightSummary,
  DebtSummary,
  MonthlyReport,
  OfficeJobEvent,
  RoomId,
  SavingGoalView,
  StaffAccessory,
  TransactionType,
} from '../domain/types';
import type { AnimState } from './animator';
import {
  advanceAgentPosition,
  findPathToPoint,
  resolveObstacleCollisions,
  segmentIntersectsAnyObstacle,
  type NeighborAgentInfo,
} from './navigation';
import {
  buildOfficeTierLayout,
  chairObstacleId,
  type ActionSlot,
  type BreakFacilityId,
  type BreakFacilitySpec,
  type OfficeTierLayout,
  type StationId,
  type Vec2,
  type WorkstationSpec,
} from './officeLayout';

export type DepartmentId = 'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT';
export type HairStyle = 'wavy' | 'parted' | 'bob';

export interface StaffProfile {
  id: string;
  name: string;
  department: DepartmentId;
  homeStation: StationId;
  shirtColor: string;
  vestColor: string;
  tieColor: string;
  bottomColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  hasGlasses: boolean;
  isFemale: boolean;
  accessory?: StaffAccessory;
}

export const STAFF_ROSTER: readonly StaffProfile[] = [
  {
    id: 'staff_minh',
    name: 'Minh',
    department: 'RECEPTION',
    homeStation: 'DESK_MINH',
    shirtColor: '#F8FAFC',
    vestColor: '#1D4ED8',
    tieColor: '#F43F5E',
    bottomColor: '#0F172A',
    hairColor: '#5C3A28',
    hairStyle: 'wavy',
    hasGlasses: true,
    isFemale: false,
    accessory: 'headset',
  },
  {
    id: 'staff_lan',
    name: 'Lan',
    department: 'ACCOUNTING',
    homeStation: 'DESK_LAN',
    shirtColor: '#F8FAFC',
    vestColor: '#D97706',
    tieColor: '#1E3A8A',
    bottomColor: '#292524',
    hairColor: '#4A2C20',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'hairclip',
  },
  {
    id: 'staff_hung',
    name: 'Hùng',
    department: 'ACCOUNTING',
    homeStation: 'DESK_HUNG',
    shirtColor: '#F8FAFC',
    vestColor: '#EA580C',
    tieColor: '#1E293B',
    bottomColor: '#1E293B',
    hairColor: '#2B2420',
    hairStyle: 'parted',
    hasGlasses: true,
    isFemale: false,
    accessory: 'none',
  },
  {
    id: 'staff_mai',
    name: 'Mai',
    department: 'TREASURY',
    homeStation: 'DESK_MAI',
    shirtColor: '#F8FAFC',
    vestColor: '#6D28D9',
    tieColor: '#FBBF24',
    bottomColor: '#1E293B',
    hairColor: '#3E2723',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'hairclip',
  },
  {
    id: 'staff_tuan',
    name: 'Tuấn',
    department: 'VAULT',
    homeStation: 'DESK_TUAN',
    shirtColor: '#F8FAFC',
    vestColor: '#047857',
    tieColor: '#F59E0B',
    bottomColor: '#1F2937',
    hairColor: '#4E342E',
    hairStyle: 'wavy',
    hasGlasses: false,
    isFemale: false,
    accessory: 'none',
  },
  {
    id: 'staff_linh',
    name: 'Linh',
    department: 'RECEPTION',
    homeStation: 'DESK_EXTRA_1',
    shirtColor: '#F8FAFC',
    vestColor: '#2563EB',
    tieColor: '#F59E0B',
    bottomColor: '#0F172A',
    hairColor: '#3B2820',
    hairStyle: 'bob',
    hasGlasses: true,
    isFemale: true,
    accessory: 'hairclip',
  },
  {
    id: 'staff_nam',
    name: 'Nam',
    department: 'ACCOUNTING',
    homeStation: 'DESK_EXTRA_2',
    shirtColor: '#F8FAFC',
    vestColor: '#B45309',
    tieColor: '#38BDF8',
    bottomColor: '#1C1917',
    hairColor: '#26201D',
    hairStyle: 'parted',
    hasGlasses: false,
    isFemale: false,
    accessory: 'none',
  },
  {
    id: 'staff_thao',
    name: 'Thảo',
    department: 'TREASURY',
    homeStation: 'DESK_EXTRA_3',
    shirtColor: '#F8FAFC',
    vestColor: '#7C3AED',
    tieColor: '#06B6D4',
    bottomColor: '#0F172A',
    hairColor: '#543526',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'none',
  },
  {
    id: 'staff_duc',
    name: 'Đức',
    department: 'VAULT',
    homeStation: 'DESK_EXTRA_4',
    shirtColor: '#F8FAFC',
    vestColor: '#065F46',
    tieColor: '#FBBF24',
    bottomColor: '#111827',
    hairColor: '#2C221E',
    hairStyle: 'wavy',
    hasGlasses: true,
    isFemale: false,
    accessory: 'headset',
  },
  {
    id: 'staff_trang',
    name: 'Trang',
    department: 'RECEPTION',
    homeStation: 'DESK_EXTRA_5',
    shirtColor: '#F8FAFC',
    vestColor: '#0284C7',
    tieColor: '#FB7185',
    bottomColor: '#1E293B',
    hairColor: '#4B2E22',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
    accessory: 'hairclip',
  },
];

type JobStationKey = 'RECEPTION_DESK' | 'ACCOUNTING_DESK' | 'TREASURY_SERVER' | 'VAULT_SHELF' | 'EXIT';

interface JobStage {
  room: RoomId;
  station: JobStationKey;
  phase: 'PICKUP' | 'APPROVE' | 'DEPOSIT';
  durationSec: number;
}

interface ActiveJobExecution {
  event: OfficeJobEvent;
  stages: JobStage[];
  stageIndex: number;
  inAction: boolean;
  actionTimer: number;
  targetSlot: ActionSlot;
  waypoints: Vec2[];
}

export interface AgentSnapshot {
  profile: StaffProfile;
  x: number;
  z: number;
  rotationY: number;
  animState: AnimState;
  animPhase: number;
  carriedItem: CarryVisual | null;
  carryStacks: number;
  approvalProgress: number | null;
  chatBubble: string | null;
  activeJob: ActiveJobExecution | null;
  waypoints: Vec2[];
  idleMode:
    | 'GO_HOME'
    | 'AT_DESK'
    | 'GO_BREAK'
    | 'QUEUED_BREAK'
    | 'RESTING'
    | 'CHATTING'
    | 'CELEBRATING'
    | 'GO_HUDDLE'
    | 'HUDDLING';
  idleTimer: number;
  breakBubble: string;
  targetBreakId: BreakFacilityId | null;
  breakSlotRole: 'PRIMARY' | 'QUEUE' | null;
  huddleSlot?: ActionSlot | null;
  stuckTimer: number;
  repathCooldown: number;
}

export interface VisitorAgent extends AgentSnapshot {
  visitorKind: 'CLIENT' | 'PARTNER';
  visitorPhase: 'ARRIVING' | 'GREETING' | 'LEAVING';
  visitorTimer: number;
  receptionSlot: ActionSlot;
  exitPos: Vec2;
}

export interface HuddleQuoteContext {
  cfoInsight?: CfoInsightSummary | null;
  currentMonthReport?: MonthlyReport | null;
  savingGoals?: SavingGoalView[];
  debtSummary?: DebtSummary | null;
  hideBalance?: boolean;
}

export function buildSmartHuddleQuotes(ctx: HuddleQuoteContext): string[] {
  const quotes: string[] = [];

  const topSpike = ctx.cfoInsight?.spikingCategories?.[0];
  if (topSpike) {
    quotes.push(
      t('huddle.spikeQuote', {
        category: topSpike.categoryName,
        pct: topSpike.increasePct,
      })
    );
  }

  const overdueCount = ctx.debtSummary?.overdueCount ?? 0;
  const activeLendCount = ctx.debtSummary?.activeLendCount ?? 0;
  if (overdueCount > 0) {
    quotes.push(t('huddle.overdueQuote', { count: overdueCount }));
  } else if (activeLendCount > 0) {
    quotes.push(t('huddle.activeLendQuote', { count: activeLendCount }));
  }

  if (ctx.currentMonthReport) {
    if (ctx.currentMonthReport.netSavings > 0) {
      quotes.push(t('huddle.positiveSavingsQuote'));
    } else if (
      ctx.currentMonthReport.totalExpense > ctx.currentMonthReport.totalIncome &&
      ctx.currentMonthReport.totalExpense > 0
    ) {
      quotes.push(t('huddle.overspendQuote'));
    }
  }

  const activeHighGoal = ctx.savingGoals?.find((g) => !g.completed && g.progressPct >= 50);
  const completedGoal = ctx.savingGoals?.find((g) => g.completed);
  if (activeHighGoal) {
    quotes.push(
      t('huddle.goalProgressQuote', {
        name: activeHighGoal.name,
        pct: activeHighGoal.progressPct,
      })
    );
  } else if (completedGoal) {
    quotes.push(t('huddle.goalDoneQuote'));
  }

  if (ctx.cfoInsight && ctx.cfoInsight.safeToSpendToday > 0) {
    quotes.push(
      ctx.hideBalance
        ? t('huddle.safeLimitHiddenQuote')
        : t('huddle.safeLimitAmountQuote', {
            amount: formatActiveMoney(ctx.cfoInsight.safeToSpendToday),
          })
    );
  }

  quotes.push(t('huddle.fallback1'), t('huddle.fallback2'), t('huddle.fallback3'));

  return quotes;
}

export interface FloatingWorldLabel {
  id: string;
  text: string;
  tone: TransactionType;
  x: number;
  y: number;
  z: number;
  age: number;
  ttl: number;
}

export interface SparkleBurst {
  id: string;
  x: number;
  y: number;
  z: number;
  age: number;
  ttl: number;
}

function roomToStation(room: RoomId): JobStationKey {
  switch (room) {
    case 'RECEPTION':
      return 'RECEPTION_DESK';
    case 'ACCOUNTING':
      return 'ACCOUNTING_DESK';
    case 'TREASURY':
      return 'TREASURY_SERVER';
    case 'VAULT':
      return 'VAULT_SHELF';
    case 'EXIT':
      return 'EXIT';
  }
}

export function computeVaultStackCount(cashBalance: number): number {
  if (cashBalance <= 0) return 0;
  const unit = getActiveCurrencySpec().vaultStackUnit;
  return Math.min(24, Math.max(1, Math.ceil(cashBalance / unit)));
}

export function computeTreasuryLedLevel(digitalBalance: number): number {
  if (digitalBalance <= 0) return 0;
  const [t1, t2, t3, t4] = getActiveCurrencySpec().treasuryLedThresholds;
  if (digitalBalance < t1) return 1;
  if (digitalBalance < t2) return 2;
  if (digitalBalance < t3) return 3;
  if (digitalBalance < t4) return 4;
  return 5;
}

function buildStagesFromEvent(event: OfficeJobEvent): JobStage[] {
  const route = event.route.length > 0 ? event.route : (['RECEPTION', 'TREASURY'] as RoomId[]);
  const stages: JobStage[] = [];

  for (let i = 0; i < route.length; i++) {
    const room = route[i];
    const station = roomToStation(room);
    if (i === 0) {
      stages.push({
        room,
        station,
        phase: 'PICKUP',
        durationSec: event.tier === 'SMALL' ? 0.28 : 0.42,
      });
    } else if (i === route.length - 1) {
      stages.push({
        room,
        station,
        phase: 'DEPOSIT',
        durationSec: event.tier === 'SMALL' ? 0.28 : 0.45,
      });
    } else if (room === 'ACCOUNTING') {
      stages.push({
        room,
        station,
        phase: 'APPROVE',
        durationSec: event.tier === 'LARGE' ? 0.72 : 0.48,
      });
    } else {
      stages.push({
        room,
        station,
        phase: 'APPROVE',
        durationSec: 0.35,
      });
    }
  }

  return stages;
}

export class OfficeSimulationWorld {
  public agents: AgentSnapshot[] = [];
  public visitors: VisitorAgent[] = [];
  public pendingQueue: OfficeJobEvent[] = [];
  public floatingLabels: FloatingWorldLabel[] = [];
  public sparkleBursts: SparkleBurst[] = [];
  public speedMultiplier: 1 | 2 = 1;
  public vaultBounceAmplitude = 0;
  public vaultBouncePhase = 0;
  public treasuryPulse = 0;
  public cashBalance = 0;
  public digitalBalance = 0;
  public equippedItems = new Set<string>();
  public equipmentSpeedFactor = 1.0;
  public companyLevel = 1;
  public layout: OfficeTierLayout;
  public goalVisuals: Array<{ id: string; progressRatio: number; color: string; completed: boolean }> =
    [];
  public customAccessories = new Map<string, StaffAccessory>();

  private maxStaff = 5;
  private rngState = 1337;
  private visitorSeq = 0;
  private jobSlotClaims = new Map<string, { station: JobStationKey; slotIndex: number }>();
  private breakReservations = new Map<
    BreakFacilityId,
    { primary: string | null; queue: string | null }
  >();

  constructor(initialMaxStaff = 5, initialCompanyLevel = 1) {
    this.companyLevel = Math.max(1, initialCompanyLevel);
    this.maxStaff = Math.max(1, Math.min(STAFF_ROSTER.length, initialMaxStaff));
    this.layout = buildOfficeTierLayout(this.companyLevel, this.maxStaff, this.equippedItems);
    for (let i = 0; i < this.maxStaff; i++) {
      this.agents.push(this.createAgent(STAFF_ROSTER[i], i));
    }
  }

  private nextRandom(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private getWorkstationForAgent(agentIndex: number): WorkstationSpec {
    return (
      this.layout.workstations[agentIndex] ??
      this.layout.workstations[this.layout.workstations.length - 1]
    );
  }

  private createAgent(profile: StaffProfile, index: number): AgentSnapshot {
    const ws = this.getWorkstationForAgent(index);
    return {
      profile,
      x: ws.seatPos.x,
      z: ws.seatPos.z,
      rotationY: ws.facingY,
      animState: 'WORK',
      animPhase: index * 1.1,
      carriedItem: null,
      carryStacks: 0,
      approvalProgress: null,
      chatBubble: null,
      activeJob: null,
      waypoints: [],
      idleMode: 'AT_DESK',
      idleTimer: 3.5 + index * 1.4,
      breakBubble: '☕',
      targetBreakId: null,
      breakSlotRole: null,
      huddleSlot: null,
      stuckTimer: 0,
      repathCooldown: 0,
    };
  }

  private getIgnoredChairId(agent: AgentSnapshot, finalGoal: Vec2): string | undefined {
    if (agent.profile.homeStation === 'EXIT') return undefined;
    const ws = this.layout.workstations.find((w) => w.stationId === agent.profile.homeStation);
    if (!ws) return undefined;
    const nearOwnSeat = Math.hypot(agent.x - ws.seatPos.x, agent.z - ws.seatPos.z) < 0.62;
    const targetingOwnSeat = Math.hypot(finalGoal.x - ws.seatPos.x, finalGoal.z - ws.seatPos.z) < 0.25;
    return nearOwnSeat || targetingOwnSeat ? chairObstacleId(ws.stationId) : undefined;
  }

  private rebuildLayoutAndReseatIdle(): void {
    const nextLayout = buildOfficeTierLayout(this.companyLevel, this.maxStaff, this.equippedItems);
    this.layout = nextLayout;

    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      const ws = this.getWorkstationForAgent(i);
      if (!agent.activeJob && agent.idleMode === 'AT_DESK') {
        agent.x = ws.seatPos.x;
        agent.z = ws.seatPos.z;
        agent.rotationY = ws.facingY;
        continue;
      }

      if (agent.activeJob && !agent.activeJob.inAction) {
        const stage = agent.activeJob.stages[agent.activeJob.stageIndex];
        const claim = this.jobSlotClaims.get(agent.profile.id);
        const slots = nextLayout.jobStationSlots[stage.station];
        const slotIdx = claim && claim.station === stage.station ? claim.slotIndex : 0;
        agent.activeJob.targetSlot = slots[slotIdx] ?? slots[0];
        const finalGoal = agent.activeJob.targetSlot;
        const ignoreId = this.getIgnoredChairId(agent, finalGoal);
        const safePos = resolveObstacleCollisions(
          { x: agent.x, z: agent.z },
          nextLayout.obstacles,
          nextLayout.walkableBounds,
          0.2,
          ignoreId
        );
        agent.x = safePos.x;
        agent.z = safePos.z;
        agent.activeJob.waypoints = findPathToPoint(safePos, finalGoal, nextLayout, ignoreId);
        agent.stuckTimer = 0;
      } else if (
        agent.idleMode === 'GO_HOME' ||
        agent.idleMode === 'GO_BREAK' ||
        agent.idleMode === 'GO_HUDDLE'
      ) {
        let finalGoal: Vec2 = ws.seatPos;
        if (agent.idleMode === 'GO_BREAK') {
          const facility = agent.targetBreakId
            ? nextLayout.breakFacilities.find((f) => f.id === agent.targetBreakId)
            : undefined;
          if (facility) {
            finalGoal = agent.breakSlotRole === 'QUEUE' ? facility.queueSlot : facility.primarySlot;
          }
        } else if (agent.idleMode === 'GO_HUDDLE') {
          finalGoal = agent.huddleSlot ?? ws.seatPos;
        }
        const ignoreId = this.getIgnoredChairId(agent, finalGoal);
        const safePos = resolveObstacleCollisions(
          { x: agent.x, z: agent.z },
          nextLayout.obstacles,
          nextLayout.walkableBounds,
          0.2,
          ignoreId
        );
        agent.x = safePos.x;
        agent.z = safePos.z;
        agent.waypoints = findPathToPoint(safePos, finalGoal, nextLayout, ignoreId);
        agent.stuckTimer = 0;
      }
    }

    for (const v of this.visitors) {
      v.exitPos = { x: v.exitPos.x, z: nextLayout.halfDepth - 0.18 };
      if (v.visitorPhase !== 'GREETING') {
        const safePos = resolveObstacleCollisions(
          { x: v.x, z: v.z },
          nextLayout.obstacles,
          nextLayout.walkableBounds,
          0.2
        );
        v.x = safePos.x;
        v.z = safePos.z;
        const goal = v.visitorPhase === 'ARRIVING' ? v.receptionSlot : v.exitPos;
        v.waypoints = findPathToPoint(safePos, goal, nextLayout);
        v.stuckTimer = 0;
      }
    }
  }

  private releaseAgentReservations(agent: AgentSnapshot): void {
    this.jobSlotClaims.delete(agent.profile.id);
    agent.huddleSlot = null;
    if (agent.targetBreakId) {
      const res = this.breakReservations.get(agent.targetBreakId);
      if (res) {
        if (res.primary === agent.profile.id) res.primary = null;
        if (res.queue === agent.profile.id) res.queue = null;
      }
      agent.targetBreakId = null;
      agent.breakSlotRole = null;
    }
  }

  private getBreakFacility(id: BreakFacilityId): BreakFacilitySpec | undefined {
    return this.layout.breakFacilities.find((f) => f.id === id);
  }

  private getOrCreateBreakReservation(id: BreakFacilityId): {
    primary: string | null;
    queue: string | null;
  } {
    let res = this.breakReservations.get(id);
    if (!res) {
      res = { primary: null, queue: null };
      this.breakReservations.set(id, res);
    }
    return res;
  }

  private claimJobSlot(agentId: string, station: JobStationKey): ActionSlot {
    this.jobSlotClaims.delete(agentId);
    const slots = this.layout.jobStationSlots[station];
    const counts = new Array<number>(slots.length).fill(0);
    for (const claim of this.jobSlotClaims.values()) {
      if (claim.station === station && claim.slotIndex < counts.length) {
        counts[claim.slotIndex] += 1;
      }
    }

    let bestIndex = 0;
    let bestCount = counts[0];
    for (let i = 1; i < counts.length; i++) {
      if (counts[i] < bestCount) {
        bestCount = counts[i];
        bestIndex = i;
      }
    }

    this.jobSlotClaims.set(agentId, { station, slotIndex: bestIndex });
    return slots[bestIndex];
  }

  setMaxStaff(nextMax: number): void {
    const clamped = Math.max(1, Math.min(STAFF_ROSTER.length, nextMax));
    if (clamped === this.maxStaff) return;
    this.maxStaff = clamped;
    this.rebuildLayoutAndReseatIdle();

    if (this.agents.length < clamped) {
      for (let i = this.agents.length; i < clamped; i++) {
        this.agents.push(this.createAgent(STAFF_ROSTER[i], i));
      }
    } else if (this.agents.length > clamped) {
      for (let i = clamped; i < this.agents.length; i++) {
        this.releaseAgentReservations(this.agents[i]);
      }
      this.agents = this.agents.slice(0, clamped);
    }
  }

  setCompanyLevel(level: number): void {
    const nextLevel = Math.max(1, Math.round(level));
    if (nextLevel === this.companyLevel) return;
    this.companyLevel = nextLevel;
    this.rebuildLayoutAndReseatIdle();
  }

  setBalances(cashBalance: number, digitalBalance: number): void {
    this.cashBalance = cashBalance;
    this.digitalBalance = digitalBalance;
  }

  setSpeedMultiplier(multiplier: 1 | 2): void {
    this.speedMultiplier = multiplier;
  }

  setSavingGoals(
    goals: Array<{ id: string; progressPct: number; color: string; completed: boolean }>
  ): void {
    const ordered = [...goals].sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? -1 : 1;
      return b.progressPct - a.progressPct;
    });
    this.goalVisuals = ordered.slice(0, 3).map((g) => ({
      id: g.id,
      progressRatio: Math.max(0.08, Math.min(1, g.progressPct / 100)),
      color: g.color,
      completed: g.completed,
    }));
  }

  setCustomAccessories(map: Record<string, StaffAccessory | null>): void {
    this.customAccessories.clear();
    for (const [staffId, acc] of Object.entries(map)) {
      if (acc !== null) {
        this.customAccessories.set(staffId, acc);
      }
    }
  }

  triggerGoalCelebration(): void {
    this.triggerVaultBounce();
    const pos = this.layout.props.goalShowcase;
    this.sparkleBursts.push({
      id: `spk_goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: pos.x,
      y: 1.2,
      z: pos.z,
      age: 0,
      ttl: 1.6,
    });
    for (const agent of this.agents) {
      if (!agent.activeJob) {
        this.releaseAgentReservations(agent);
        agent.idleMode = 'CELEBRATING';
        agent.animState = 'CELEBRATE';
        agent.chatBubble = '🏆';
        agent.idleTimer = 2.0;
      }
    }
  }

  triggerTeamHuddle(quotes: string[]): void {
    const safeQuotes = quotes.length > 0 ? quotes : [t('huddle.fallback2')];
    this.sparkleBursts.push({
      id: `spk_huddle_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: 0,
      y: 1.15,
      z: 0,
      age: 0,
      ttl: 1.8,
    });

    const idleAgents = this.agents.filter((a) => !a.activeJob);
    const circleTotal = Math.min(6, idleAgents.length);

    idleAgents.forEach((agent, idx) => {
      this.releaseAgentReservations(agent);
      agent.chatBubble = safeQuotes[idx % safeQuotes.length];

      if (idx < 6 && circleTotal > 0) {
        const angle = (idx / circleTotal) * Math.PI * 2;
        const slotX = Math.cos(angle) * 0.85;
        const slotZ = Math.sin(angle) * 0.85;
        const facingY = Math.atan2(-slotX, -slotZ);
        agent.huddleSlot = { x: slotX, z: slotZ, facingY };
        agent.idleMode = 'GO_HUDDLE';
        agent.stuckTimer = 0;
        agent.waypoints = findPathToPoint(
          { x: agent.x, z: agent.z },
          { x: slotX, z: slotZ },
          this.layout
        );
      } else {
        agent.idleMode = 'CELEBRATING';
        agent.animState = 'CELEBRATE';
        agent.idleTimer = 3.2;
      }
    });
  }

  private spawnVisitor(kind: 'CLIENT' | 'PARTNER', tier: OfficeJobEvent['tier']): void {
    if (this.visitors.length >= 2) return;
    const slotIdx = this.visitorSeq % 2;
    this.visitorSeq += 1;

    const exitPos: Vec2 = {
      x: slotIdx === 0 ? 0.38 : -0.38,
      z: this.layout.halfDepth - 0.18,
    };
    const receptionSlot: ActionSlot = {
      x: -2.12,
      z: slotIdx === 0 ? 4.42 : 3.28,
      facingY: -Math.PI / 2,
    };

    const isPartner = kind === 'PARTNER';
    const profile: StaffProfile = {
      id: `visitor_${Date.now()}_${this.visitorSeq}`,
      name: isPartner ? t('office.visitorPartner') : t('office.visitorClient'),
      department: 'RECEPTION',
      homeStation: 'EXIT',
      shirtColor: '#F8FAFC',
      vestColor: isPartner ? '#334155' : slotIdx === 0 ? '#0F766E' : '#9F1239',
      tieColor: isPartner ? '#FBBF24' : '#F59E0B',
      bottomColor: '#0F172A',
      hairColor: isPartner ? '#26201D' : '#4B2E22',
      hairStyle: slotIdx === 1 && !isPartner ? 'bob' : 'parted',
      hasGlasses: false,
      isFemale: !isPartner && slotIdx === 1,
      accessory: isPartner ? 'sunglasses' : slotIdx === 0 ? 'bowtie' : 'hairclip',
    };

    this.visitors.push({
      profile,
      x: exitPos.x,
      z: exitPos.z,
      rotationY: Math.PI,
      animState: 'CARRY_WALK',
      animPhase: slotIdx * 0.7,
      carriedItem: isPartner || tier === 'LARGE' ? 'SUITCASE_CASH' : 'DIGITAL_DOC',
      carryStacks: 1,
      approvalProgress: null,
      chatBubble: isPartner
        ? t('office.visitorBubblePartner')
        : t('office.visitorBubbleClient'),
      activeJob: null,
      waypoints: findPathToPoint(exitPos, receptionSlot, this.layout),
      idleMode: 'AT_DESK',
      idleTimer: 0,
      breakBubble: '💼',
      targetBreakId: null,
      breakSlotRole: null,
      huddleSlot: null,
      stuckTimer: 0,
      repathCooldown: 0,
      visitorKind: kind,
      visitorPhase: 'ARRIVING',
      visitorTimer: 0,
      receptionSlot,
      exitPos,
    });
  }

  setModifiers(
    effectiveMaxStaff: number,
    speedFactor: number,
    equippedIds: string[],
    companyLevel?: number
  ): void {
    if (companyLevel !== undefined) {
      this.companyLevel = Math.max(1, Math.round(companyLevel));
    }
    this.equipmentSpeedFactor = Math.max(1, speedFactor);
    this.equippedItems = new Set(equippedIds);
    const clamped = Math.max(1, Math.min(STAFF_ROSTER.length, effectiveMaxStaff));
    this.maxStaff = clamped;
    this.rebuildLayoutAndReseatIdle();

    if (this.agents.length < clamped) {
      for (let i = this.agents.length; i < clamped; i++) {
        this.agents.push(this.createAgent(STAFF_ROSTER[i], i));
      }
    } else if (this.agents.length > clamped) {
      for (let i = clamped; i < this.agents.length; i++) {
        this.releaseAgentReservations(this.agents[i]);
      }
      this.agents = this.agents.slice(0, clamped);
    }
  }

  enqueueJob(event: OfficeJobEvent): void {
    if (event.visitorKind) {
      this.spawnVisitor(event.visitorKind, event.tier);
    }
    this.pendingQueue.push(event);
    this.dispatchJobs();
  }

  get activeJobCount(): number {
    return this.agents.filter((a) => a.activeJob !== null).length;
  }

  get queuedJobCount(): number {
    return this.pendingQueue.length;
  }

  get isAllIdle(): boolean {
    const anyHuddleOrCelebrate = this.agents.some(
      (a) =>
        a.idleMode === 'GO_HUDDLE' ||
        a.idleMode === 'HUDDLING' ||
        a.idleMode === 'CELEBRATING'
    );
    return (
      this.pendingQueue.length === 0 &&
      this.activeJobCount === 0 &&
      this.visitors.length === 0 &&
      !anyHuddleOrCelebrate &&
      this.floatingLabels.length === 0 &&
      this.sparkleBursts.length === 0 &&
      this.vaultBounceAmplitude < 0.01 &&
      this.treasuryPulse < 0.01
    );
  }

  private triggerVaultBounce(): void {
    this.vaultBounceAmplitude = 1.0;
    this.vaultBouncePhase = 0;
  }

  private triggerTreasuryPulse(): void {
    this.treasuryPulse = 1.0;
  }

  private emitCompletionEffects(event: OfficeJobEvent, station: JobStationKey, finalRoom: RoomId): void {
    const pos = this.layout.nodes[station];
    this.floatingLabels.push({
      id: `lbl_${event.jobId}`,
      text: event.floatingText.text,
      tone: event.floatingText.tone,
      x: pos.x,
      y: 2.0,
      z: pos.z,
      age: 0,
      ttl: 2.6,
    });
    if (this.floatingLabels.length > 6) {
      this.floatingLabels.shift();
    }

    if (finalRoom === 'VAULT') {
      this.triggerVaultBounce();
    } else if (finalRoom === 'TREASURY') {
      this.triggerTreasuryPulse();
    }

    if (event.tier === 'LARGE') {
      this.sparkleBursts.push({
        id: `spk_${event.jobId}`,
        x: pos.x,
        y: 1.1,
        z: pos.z,
        age: 0,
        ttl: 1.25,
      });
    }
  }

  private dispatchJobs(): void {
    while (this.pendingQueue.length > 0) {
      const candidate = this.findBestIdleAgent(this.pendingQueue[0]);
      if (!candidate) break;

      const event = this.pendingQueue.shift()!;
      const stages = buildStagesFromEvent(event);
      const firstStage = stages[0];

      // Release any idle/break reservation before dispatching job
      this.releaseAgentReservations(candidate);
      candidate.chatBubble = null;
      candidate.approvalProgress = null;
      candidate.carriedItem = null;
      candidate.carryStacks = 0;
      candidate.idleMode = 'AT_DESK';
      candidate.stuckTimer = 0;

      const targetSlot = this.claimJobSlot(candidate.profile.id, firstStage.station);
      candidate.activeJob = {
        event,
        stages,
        stageIndex: 0,
        inAction: false,
        actionTimer: 0,
        targetSlot,
        waypoints: findPathToPoint(
          { x: candidate.x, z: candidate.z },
          targetSlot,
          this.layout
        ),
      };
    }
  }

  private findBestIdleAgent(event: OfficeJobEvent): AgentSnapshot | null {
    const firstRoom = event.route[0];
    let best: AgentSnapshot | null = null;
    let bestScore = Infinity;

    for (const agent of this.agents) {
      if (agent.activeJob !== null) continue;
      const targetPos = this.layout.nodes[roomToStation(firstRoom)];
      const dist = Math.hypot(agent.x - targetPos.x, agent.z - targetPos.z);
      const deptBonus = agent.profile.department === firstRoom ? -2.0 : 0;
      const score = dist + deptBonus;
      if (score < bestScore) {
        bestScore = score;
        best = agent;
      }
    }
    return best;
  }

  skipAll(): void {
    const eventsToComplete: OfficeJobEvent[] = [];

    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      if (agent.activeJob) {
        eventsToComplete.push(agent.activeJob.event);
        this.releaseAgentReservations(agent);
        agent.activeJob = null;
        agent.carriedItem = null;
        agent.carryStacks = 0;
        agent.approvalProgress = null;
        agent.chatBubble = null;
        agent.stuckTimer = 0;
        agent.idleMode = 'GO_HOME';
        const ws = this.getWorkstationForAgent(i);
        agent.waypoints = findPathToPoint({ x: agent.x, z: agent.z }, ws.seatPos, this.layout);
      }
    }

    while (this.pendingQueue.length > 0) {
      eventsToComplete.push(this.pendingQueue.shift()!);
    }

    this.visitors = [];

    for (const evt of eventsToComplete) {
      const finalRoom = evt.route[evt.route.length - 1] ?? 'TREASURY';
      this.emitCompletionEffects(evt, roomToStation(finalRoom), finalRoom);
    }
  }

  step(rawDt: number): void {
    const dt = Math.min(0.08, Math.max(0, rawDt));
    const totalRate = this.speedMultiplier * this.equipmentSpeedFactor;
    const simDt = dt * totalRate;

    this.dispatchJobs();

    // Update decaying environmental effects
    if (this.vaultBounceAmplitude > 0) {
      this.vaultBouncePhase += dt * 16;
      this.vaultBounceAmplitude = Math.max(0, this.vaultBounceAmplitude - dt * 1.9);
    }
    if (this.treasuryPulse > 0) {
      this.treasuryPulse = Math.max(0, this.treasuryPulse - dt * 1.4);
    }

    // Age & expire floating labels and sparkles
    for (const lbl of this.floatingLabels) {
      lbl.age += dt;
      lbl.y += dt * 0.55;
    }
    this.floatingLabels = this.floatingLabels.filter((l) => l.age < l.ttl);

    for (const spk of this.sparkleBursts) {
      spk.age += dt;
    }
    this.sparkleBursts = this.sparkleBursts.filter((s) => s.age < s.ttl);

    const walkSpeed = 2.45 * this.speedMultiplier * this.equipmentSpeedFactor;

    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      agent.animPhase += simDt;

      const neighbors: NeighborAgentInfo[] = [];
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const other = this.agents[j];
        neighbors.push({
          x: other.x,
          z: other.z,
          isMoving: other.animState === 'WALK' || other.animState === 'CARRY_WALK',
          isSeated: other.activeJob === null && other.idleMode === 'AT_DESK',
        });
      }

      if (agent.activeJob) {
        this.stepAgentJob(agent, i, neighbors, walkSpeed, dt, simDt);
      } else {
        this.stepAgentIdle(agent, i, neighbors, walkSpeed, dt, simDt);
      }
    }

    this.stepVisitors(walkSpeed, dt, simDt);
  }

  private stepVisitors(walkSpeed: number, dt: number, simDt: number): void {
    if (this.visitors.length === 0) return;
    const remaining: VisitorAgent[] = [];

    for (let i = 0; i < this.visitors.length; i++) {
      const v = this.visitors[i];
      v.animPhase += simDt;

      if (v.visitorPhase === 'GREETING') {
        v.rotationY = v.receptionSlot.facingY;
        v.animState = 'STAMP';
        v.visitorTimer -= simDt;
        if (v.visitorTimer <= 0) {
          v.visitorPhase = 'LEAVING';
          v.chatBubble = '✨ Cảm ơn!';
          v.stuckTimer = 0;
          v.waypoints = findPathToPoint({ x: v.x, z: v.z }, v.exitPos, this.layout);
        }
        remaining.push(v);
        continue;
      }

      const neighbors: NeighborAgentInfo[] = [];
      for (const a of this.agents) {
        neighbors.push({
          x: a.x,
          z: a.z,
          isMoving: a.animState === 'WALK' || a.animState === 'CARRY_WALK',
          isSeated: a.activeJob === null && a.idleMode === 'AT_DESK',
        });
      }
      for (let j = 0; j < this.visitors.length; j++) {
        if (i === j) continue;
        const other = this.visitors[j];
        neighbors.push({ x: other.x, z: other.z, isMoving: true, isSeated: false });
      }

      const goal = v.visitorPhase === 'ARRIVING' ? v.receptionSlot : v.exitPos;
      const move = this.moveAgentToward(v, v.waypoints, goal, neighbors, walkSpeed * 0.9, dt);
      v.animState = v.carriedItem ? 'CARRY_WALK' : 'WALK';

      if (move.arrived) {
        if (v.waypoints.length > 1) {
          v.waypoints.shift();
          v.stuckTimer = 0;
          remaining.push(v);
        } else if (v.visitorPhase === 'ARRIVING') {
          v.waypoints = [];
          v.stuckTimer = 0;
          v.x = v.receptionSlot.x;
          v.z = v.receptionSlot.z;
          v.rotationY = v.receptionSlot.facingY;
          v.visitorPhase = 'GREETING';
          v.visitorTimer = 1.35;
          v.carriedItem = null;
          v.carryStacks = 0;
          v.animState = 'STAMP';
          v.chatBubble = v.visitorKind === 'PARTNER' ? '🤝 Ký kết!' : '💼 Giao dịch!';
          remaining.push(v);
        }
        // If LEAVING and arrived at final exit waypoint, omit from `remaining` to despawn cleanly
      } else {
        remaining.push(v);
      }
    }

    this.visitors = remaining;
  }

  private moveAgentToward(
    agent: AgentSnapshot,
    waypoints: Vec2[],
    finalGoal: Vec2,
    neighbors: readonly NeighborAgentInfo[],
    speed: number,
    dt: number
  ): { x: number; z: number; rotationY: number; arrived: boolean } {
    agent.repathCooldown = Math.max(0, agent.repathCooldown - dt);
    const target = waypoints[0] ?? finalGoal;
    const prevDist = Math.hypot(target.x - agent.x, target.z - agent.z);
    const ignoreNeighbors = agent.stuckTimer > 0.75;
    const ignoreObstacleId = this.getIgnoredChairId(agent, finalGoal);

    const move = advanceAgentPosition(
      { x: agent.x, z: agent.z },
      target,
      ignoreNeighbors ? [] : neighbors,
      speed,
      dt,
      this.layout,
      ignoreObstacleId
    );

    const nextDist = Math.hypot(target.x - move.x, target.z - move.z);
    const progress = prevDist - nextDist;
    const blockedByWall = segmentIntersectsAnyObstacle(
      { x: move.x, z: move.z },
      target,
      this.layout.obstacles,
      0.06,
      ignoreObstacleId
    );

    if (!move.arrived && (progress < speed * dt * 0.22 || blockedByWall)) {
      agent.stuckTimer += blockedByWall ? dt * 1.6 : dt;
    } else {
      agent.stuckTimer = Math.max(0, agent.stuckTimer - dt * 2.0);
    }

    if (!move.arrived && agent.stuckTimer >= 0.32 && agent.repathCooldown <= 0) {
      const fresh = findPathToPoint(
        { x: move.x, z: move.z },
        finalGoal,
        this.layout,
        ignoreObstacleId
      );
      waypoints.splice(0, waypoints.length, ...fresh);
      agent.repathCooldown = 0.45;
    }

    agent.x = move.x;
    agent.z = move.z;
    agent.rotationY = move.rotationY;
    return move;
  }

  private stepAgentJob(
    agent: AgentSnapshot,
    agentIndex: number,
    neighbors: readonly NeighborAgentInfo[],
    walkSpeed: number,
    dt: number,
    simDt: number
  ): void {
    const job = agent.activeJob!;
    const stage = job.stages[job.stageIndex];

    if (!job.inAction) {
      const move = this.moveAgentToward(
        agent,
        job.waypoints,
        job.targetSlot,
        neighbors,
        walkSpeed,
        dt
      );
      agent.animState = agent.carriedItem ? 'CARRY_WALK' : 'WALK';

      if (move.arrived) {
        if (job.waypoints.length > 1) {
          job.waypoints.shift();
          agent.stuckTimer = 0;
        } else {
          job.waypoints = [];
          agent.x = job.targetSlot.x;
          agent.z = job.targetSlot.z;
          agent.rotationY = job.targetSlot.facingY;
          agent.stuckTimer = 0;
          job.inAction = true;
          job.actionTimer = 0;
          if (stage.phase === 'PICKUP' && stage.room === 'VAULT') {
            this.triggerVaultBounce();
          } else if (stage.phase === 'PICKUP' && stage.room === 'TREASURY') {
            this.triggerTreasuryPulse();
          }
        }
      }
      return;
    }

    // Performing station action while strictly facing the station
    agent.rotationY = job.targetSlot.facingY;
    job.actionTimer += simDt;
    const progress = Math.min(1, job.actionTimer / stage.durationSec);

    if (stage.phase === 'PICKUP') {
      agent.animState =
        stage.room === 'VAULT' || stage.room === 'TREASURY' ? 'WITHDRAW' : 'PICK_UP';
    } else if (stage.phase === 'APPROVE') {
      agent.animState = 'STAMP';
      agent.approvalProgress = progress;
    } else {
      agent.animState = 'DEPOSIT';
    }

    if (job.actionTimer < stage.durationSec) return;

    // Stage completed
    if (stage.phase === 'PICKUP') {
      const evt = job.event;
      agent.carriedItem = evt.carryVisual;
      agent.carryStacks = evt.tier === 'SMALL' ? 1 : evt.tier === 'MEDIUM' ? 4 : 6;
    } else if (stage.phase === 'APPROVE') {
      agent.approvalProgress = null;
    }

    if (job.stageIndex < job.stages.length - 1) {
      job.stageIndex += 1;
      job.inAction = false;
      job.actionTimer = 0;
      const nextStage = job.stages[job.stageIndex];
      const nextSlot = this.claimJobSlot(agent.profile.id, nextStage.station);
      job.targetSlot = nextSlot;
      job.waypoints = findPathToPoint({ x: agent.x, z: agent.z }, nextSlot, this.layout);
      return;
    }

    // Entire job completed
    const completedEvt = job.event;
    this.emitCompletionEffects(completedEvt, stage.station, stage.room);

    this.jobSlotClaims.delete(agent.profile.id);
    agent.activeJob = null;
    agent.carriedItem = null;
    agent.carryStacks = 0;
    agent.approvalProgress = null;
    agent.stuckTimer = 0;

    if (completedEvt.tier === 'LARGE') {
      agent.idleMode = 'CELEBRATING';
      agent.animState = 'CELEBRATE';
      agent.chatBubble = '🎉';
      agent.idleTimer = 0.9;
    } else {
      const ws = this.getWorkstationForAgent(agentIndex);
      agent.idleMode = 'GO_HOME';
      agent.waypoints = findPathToPoint({ x: agent.x, z: agent.z }, ws.seatPos, this.layout);
    }
  }

  private promoteToPrimaryIfFree(agent: AgentSnapshot): BreakFacilitySpec | null {
    if (!agent.targetBreakId || agent.breakSlotRole !== 'QUEUE') return null;
    const facility = this.getBreakFacility(agent.targetBreakId);
    if (!facility) {
      this.releaseAgentReservations(agent);
      return null;
    }
    const res = this.getOrCreateBreakReservation(facility.id);
    if (res.primary !== null) return null;

    res.primary = agent.profile.id;
    res.queue = null;
    agent.breakSlotRole = 'PRIMARY';
    return facility;
  }

  private tryReserveBreakFacility(agent: AgentSnapshot): {
    facility: BreakFacilitySpec;
    slot: ActionSlot;
  } | null {
    const facilities = this.layout.breakFacilities;
    const completelyFree: BreakFacilitySpec[] = [];
    const queueable: BreakFacilitySpec[] = [];

    for (const f of facilities) {
      const res = this.getOrCreateBreakReservation(f.id);
      if (res.primary === null && res.queue === null) {
        completelyFree.push(f);
      } else if (res.primary !== null && res.queue === null) {
        queueable.push(f);
      }
    }

    if (completelyFree.length > 0) {
      const chosen = completelyFree[Math.floor(this.nextRandom() * completelyFree.length)];
      const res = this.getOrCreateBreakReservation(chosen.id);
      res.primary = agent.profile.id;
      agent.targetBreakId = chosen.id;
      agent.breakSlotRole = 'PRIMARY';
      return { facility: chosen, slot: chosen.primarySlot };
    }

    if (queueable.length > 0) {
      const chosen = queueable[Math.floor(this.nextRandom() * queueable.length)];
      const res = this.getOrCreateBreakReservation(chosen.id);
      res.queue = agent.profile.id;
      agent.targetBreakId = chosen.id;
      agent.breakSlotRole = 'QUEUE';
      return { facility: chosen, slot: chosen.queueSlot };
    }

    return null;
  }

  private sendAgentHome(agent: AgentSnapshot, agentIndex: number): void {
    this.releaseAgentReservations(agent);
    agent.chatBubble = null;
    agent.stuckTimer = 0;
    agent.idleMode = 'GO_HOME';
    const ws = this.getWorkstationForAgent(agentIndex);
    agent.waypoints = findPathToPoint({ x: agent.x, z: agent.z }, ws.seatPos, this.layout);
  }

  private stepAgentIdle(
    agent: AgentSnapshot,
    agentIndex: number,
    neighbors: readonly NeighborAgentInfo[],
    walkSpeed: number,
    dt: number,
    simDt: number
  ): void {
    const ws = this.getWorkstationForAgent(agentIndex);

    if (agent.idleMode === 'CELEBRATING' || agent.idleMode === 'HUDDLING') {
      agent.animState = 'CELEBRATE';
      if (agent.idleMode === 'HUDDLING' && agent.huddleSlot) {
        agent.rotationY = agent.huddleSlot.facingY;
      }
      agent.idleTimer -= simDt;
      if (agent.idleTimer <= 0) {
        this.sendAgentHome(agent, agentIndex);
      }
      return;
    }

    if (agent.idleMode === 'GO_HUDDLE') {
      const targetSlot = agent.huddleSlot ?? ws.seatPos;
      const move = this.moveAgentToward(
        agent,
        agent.waypoints,
        targetSlot,
        neighbors,
        walkSpeed * 0.95,
        dt
      );
      agent.animState = 'WALK';

      if (move.arrived) {
        if (agent.waypoints.length > 1) {
          agent.waypoints.shift();
          agent.stuckTimer = 0;
        } else {
          agent.waypoints = [];
          agent.stuckTimer = 0;
          agent.x = targetSlot.x;
          agent.z = targetSlot.z;
          if (agent.huddleSlot) {
            agent.rotationY = agent.huddleSlot.facingY;
          }
          agent.idleMode = 'HUDDLING';
          agent.animState = 'CELEBRATE';
          agent.idleTimer = 2.8;
        }
      }
      return;
    }

    if (agent.idleMode === 'QUEUED_BREAK') {
      const promoted = this.promoteToPrimaryIfFree(agent);
      if (promoted) {
        agent.idleMode = 'GO_BREAK';
        agent.stuckTimer = 0;
        agent.waypoints = [{ x: promoted.primarySlot.x, z: promoted.primarySlot.z }];
        return;
      }

      agent.animState = 'IDLE';
      const facility = agent.targetBreakId ? this.getBreakFacility(agent.targetBreakId) : undefined;
      if (facility) {
        agent.rotationY = facility.queueSlot.facingY;
      }
      agent.idleTimer -= simDt;
      if (agent.idleTimer <= 0 || !facility) {
        this.sendAgentHome(agent, agentIndex);
      }
      return;
    }

    if (agent.idleMode === 'GO_HOME' || agent.idleMode === 'GO_BREAK') {
      if (agent.idleMode === 'GO_BREAK') {
        const promotedWhileWalking = this.promoteToPrimaryIfFree(agent);
        if (promotedWhileWalking) {
          agent.waypoints = findPathToPoint(
            { x: agent.x, z: agent.z },
            promotedWhileWalking.primarySlot,
            this.layout
          );
          agent.stuckTimer = 0;
        }
      }

      const fallbackTarget =
        agent.idleMode === 'GO_HOME'
          ? ws.seatPos
          : (() => {
              const f = agent.targetBreakId ? this.getBreakFacility(agent.targetBreakId) : undefined;
              if (!f) return ws.seatPos;
              return agent.breakSlotRole === 'QUEUE' ? f.queueSlot : f.primarySlot;
            })();

      const move = this.moveAgentToward(
        agent,
        agent.waypoints,
        fallbackTarget,
        neighbors,
        walkSpeed * 0.72,
        dt
      );
      agent.animState = 'WALK';

      if (move.arrived) {
        if (agent.waypoints.length > 1) {
          agent.waypoints.shift();
          agent.stuckTimer = 0;
        } else {
          agent.waypoints = [];
          agent.stuckTimer = 0;
          if (agent.idleMode === 'GO_HOME') {
            agent.x = ws.seatPos.x;
            agent.z = ws.seatPos.z;
            agent.rotationY = ws.facingY;
            agent.idleMode = 'AT_DESK';
            agent.animState = 'WORK';
            agent.idleTimer = 5.0 + this.nextRandom() * 5.0;
          } else {
            const facility = agent.targetBreakId
              ? this.getBreakFacility(agent.targetBreakId)
              : undefined;
            if (!facility) {
              this.sendAgentHome(agent, agentIndex);
              return;
            }
            if (agent.breakSlotRole === 'QUEUE') {
              const promotedAtArrival = this.promoteToPrimaryIfFree(agent);
              if (promotedAtArrival) {
                agent.waypoints = [
                  { x: promotedAtArrival.primarySlot.x, z: promotedAtArrival.primarySlot.z },
                ];
                return;
              }
              agent.x = facility.queueSlot.x;
              agent.z = facility.queueSlot.z;
              agent.rotationY = facility.queueSlot.facingY;
              agent.idleMode = 'QUEUED_BREAK';
              agent.animState = 'IDLE';
              agent.chatBubble = null;
              agent.idleTimer = 4.5;
            } else {
              agent.x = facility.primarySlot.x;
              agent.z = facility.primarySlot.z;
              agent.rotationY = facility.primarySlot.facingY;
              agent.idleMode = 'RESTING';
              agent.animState = facility.actionAnim;
              agent.chatBubble = facility.bubble;
              agent.idleTimer = 2.6;
            }
          }
        }
      }
      return;
    }

    if (agent.idleMode === 'RESTING' || agent.idleMode === 'CHATTING') {
      if (agent.idleMode === 'RESTING') {
        const facility = agent.targetBreakId
          ? this.getBreakFacility(agent.targetBreakId)
          : undefined;
        agent.animState = facility?.actionAnim ?? 'REST';
        if (facility) agent.rotationY = facility.primarySlot.facingY;
      } else {
        agent.animState = 'IDLE';
      }
      agent.idleTimer -= simDt;
      if (agent.idleTimer <= 0) {
        this.sendAgentHome(agent, agentIndex);
      }
      return;
    }

    // AT_DESK
    agent.x = ws.seatPos.x;
    agent.z = ws.seatPos.z;
    agent.rotationY = ws.facingY;
    agent.animState = agent.idleTimer < 1.8 ? 'SIT' : 'WORK';
    agent.idleTimer -= simDt;
    if (agent.idleTimer <= 0) {
      const roll = this.nextRandom();
      if (roll < 0.28) {
        const reserved = this.tryReserveBreakFacility(agent);
        if (reserved) {
          agent.breakBubble = reserved.facility.bubble;
          agent.idleMode = 'GO_BREAK';
          agent.stuckTimer = 0;
          agent.waypoints = findPathToPoint(
            { x: agent.x, z: agent.z },
            reserved.slot,
            this.layout
          );
        } else {
          agent.idleTimer = 5.0;
        }
      } else if (roll < 0.45) {
        const nearby = this.agents.find(
          (other) =>
            other.profile.id !== agent.profile.id &&
            other.activeJob === null &&
            other.idleMode === 'AT_DESK' &&
            Math.hypot(other.x - agent.x, other.z - agent.z) < 2.6
        );
        if (nearby) {
          agent.idleMode = 'CHATTING';
          agent.chatBubble = '💬';
          agent.idleTimer = 2.2;
          agent.rotationY = Math.atan2(nearby.x - agent.x, nearby.z - agent.z);
        } else {
          agent.idleTimer = 5.5;
        }
      } else {
        agent.idleTimer = 5.5 + this.nextRandom() * 4.5;
      }
    }
  }
}
