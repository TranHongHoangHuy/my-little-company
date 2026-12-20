import { t } from '../i18n';
import type {
  CarryVisual,
  OfficeJobEvent,
  RoomId,
  StaffAccessory,
  TransactionType,
} from '../domain/types';
import {
  buildSmartHuddleQuotes,
  STAFF_ROSTER,
  type DepartmentId,
  type HairStyle,
  type HuddleQuoteContext,
  type StaffProfile,
} from './officeCatalog';
import { computeTreasuryLedLevel, computeVaultStackCount } from './officeMetrics';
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
  type Vec2,
  type WorkstationSpec,
} from './officeLayout';

export {
  buildSmartHuddleQuotes,
  computeTreasuryLedLevel,
  computeVaultStackCount,
  STAFF_ROSTER,
  type DepartmentId,
  type HairStyle,
  type HuddleQuoteContext,
  type StaffProfile,
};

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

export const BOSS_CAMERA_YAW = Math.PI / 4;

export type BossInquiryPhase =
  | 'SUMMONED'
  | 'THINKING'
  | 'INVESTIGATING'
  | 'RETURNING_TO_REPORT'
  | 'REPORTING'
  | 'FOLLOW_UP'
  | 'FAREWELL';

export interface DialogueOverlayState {
  text: string;
  kind: 'QUESTION_MARK' | 'DIALOGUE' | 'STATUS';
}

interface BossErrandStop {
  room: RoomId;
  target: Vec2;
  facingY: number;
  statusLabel: string;
  colleagueId?: string;
}

interface BossPendingReport {
  bubbles: string[];
  followUp: string | null;
  dismissAfter: boolean;
  refused: boolean;
  pendingJobs: OfficeJobEvent[];
}

export interface BossInquiryRuntime {
  phase: BossInquiryPhase;
  reportAnchor: Vec2;
  stops: BossErrandStop[];
  stopIndex: number;
  waypoints: Vec2[];
  atStop: boolean;
  stopTimer: number;
  stopsCompleted: number;
  pendingReport: BossPendingReport | null;
  bubbleQueue: string[];
  bubbleIndex: number;
  bubbleTimer: number;
  inBubbleGap: boolean;
  followUpText: string | null;
  followUpTimer: number;
  inputFocused: boolean;
  farewellTimer: number;
  dismissAfterReport: boolean;
  pendingJobsAfterReport: OfficeJobEvent[];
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
  boopTimer: number;
  dialogueOverlay: DialogueOverlayState | null;
  bossInquiry: BossInquiryRuntime | null;
  postJobFollowUp: { text: string } | null;
}

export interface VisitorAgent extends AgentSnapshot {
  visitorKind: 'CLIENT' | 'PARTNER';
  visitorPhase: 'ARRIVING' | 'GREETING' | 'LEAVING';
  visitorTimer: number;
  receptionSlot: ActionSlot;
  exitPos: Vec2;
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
  public onBossBubbleShown: ((staffId: string, text: string) => void) | null = null;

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
      boopTimer: 0,
      dialogueOverlay: null,
      bossInquiry: null,
      postJobFollowUp: null,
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
      boopTimer: 0,
      dialogueOverlay: null,
      bossInquiry: null,
      postJobFollowUp: null,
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
        a.idleMode === 'CELEBRATING' ||
        a.bossInquiry !== null ||
        a.boopTimer > 0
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

  get hasActiveMotion(): boolean {
    if (
      this.pendingQueue.length > 0 ||
      this.activeJobCount > 0 ||
      this.visitors.length > 0 ||
      this.floatingLabels.length > 0 ||
      this.sparkleBursts.length > 0 ||
      this.vaultBounceAmplitude >= 0.01 ||
      this.treasuryPulse >= 0.01
    ) {
      return true;
    }
    return this.agents.some(
      (a) =>
        a.boopTimer > 0 ||
        a.idleMode === 'GO_HOME' ||
        a.idleMode === 'GO_BREAK' ||
        a.idleMode === 'GO_HUDDLE' ||
        a.idleMode === 'HUDDLING' ||
        a.idleMode === 'CELEBRATING' ||
        a.bossInquiry?.phase === 'INVESTIGATING' ||
        a.bossInquiry?.phase === 'RETURNING_TO_REPORT'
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
    if (event.preferredStaffId) {
      const preferred = this.agents.find(
        (a) =>
          a.profile.id === event.preferredStaffId &&
          a.activeJob === null &&
          a.bossInquiry === null
      );
      if (preferred) return preferred;
    }

    const firstRoom = event.route[0];
    let best: AgentSnapshot | null = null;
    let bestScore = Infinity;

    for (const agent of this.agents) {
      if (agent.activeJob !== null || agent.bossInquiry !== null) continue;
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

  public getActiveBossInquiry(): { staffId: string; phase: BossInquiryPhase } | null {
    const found = this.agents.find((a) => a.bossInquiry !== null);
    if (!found || !found.bossInquiry) return null;
    return { staffId: found.profile.id, phase: found.bossInquiry.phase };
  }

  public summonAgentForBoss(staffId: string): boolean {
    const idx = this.agents.findIndex((a) => a.profile.id === staffId);
    if (idx === -1) return false;

    // Release any other currently summoned agent cleanly
    for (let i = 0; i < this.agents.length; i++) {
      if (i !== idx && this.agents[i].bossInquiry) {
        this.clearBossInquiryAndSendHome(this.agents[i], i);
      }
    }

    const agent = this.agents[idx];
    // Preserve any active job by pushing it back to pendingQueue for a colleague
    if (agent.activeJob) {
      this.pendingQueue.unshift(agent.activeJob.event);
      agent.activeJob = null;
      agent.carriedItem = null;
      agent.carryStacks = 0;
      agent.approvalProgress = null;
    }
    this.releaseAgentReservations(agent);
    agent.chatBubble = null;
    agent.postJobFollowUp = null;
    agent.stuckTimer = 0;
    agent.boopTimer = 0.28;
    agent.rotationY = BOSS_CAMERA_YAW;
    agent.animState = 'LOOK_UP_BOSS';
    agent.dialogueOverlay = { text: '???', kind: 'QUESTION_MARK' };

    const ws = this.getWorkstationForAgent(idx);
    const wasAtDesk = agent.idleMode === 'AT_DESK';
    let standPos: Vec2 = { x: agent.x, z: agent.z };
    if (wasAtDesk && Math.hypot(agent.x - ws.seatPos.x, agent.z - ws.seatPos.z) < 0.35) {
      const corridor = this.layout.nodes.CORRIDOR_CENTER;
      const dx = corridor.x - agent.x;
      const dz = corridor.z - agent.z;
      const len = Math.hypot(dx, dz) || 1;
      standPos = {
        x: agent.x + (dx / len) * 0.42,
        z: agent.z + (dz / len) * 0.42,
      };
    }
    const safeAnchor = resolveObstacleCollisions(
      standPos,
      this.layout.obstacles,
      this.layout.walkableBounds,
      0.22
    );
    if (wasAtDesk) {
      agent.x = safeAnchor.x;
      agent.z = safeAnchor.z;
    }

    agent.bossInquiry = {
      phase: 'SUMMONED',
      reportAnchor: safeAnchor,
      stops: [],
      stopIndex: 0,
      waypoints: [],
      atStop: false,
      stopTimer: 0,
      stopsCompleted: 0,
      pendingReport: null,
      bubbleQueue: [],
      bubbleIndex: 0,
      bubbleTimer: 0,
      inBubbleGap: false,
      followUpText: null,
      followUpTimer: 15,
      inputFocused: false,
      farewellTimer: 0,
      dismissAfterReport: false,
      pendingJobsAfterReport: [],
    };
    return true;
  }

  private buildErrandStops(agent: AgentSnapshot, rooms: RoomId[]): BossErrandStop[] {
    const cleanRooms: RoomId[] =
      rooms.length > 0 ? rooms : ['ACCOUNTING', 'TREASURY', 'RECEPTION'];
    const labels: Record<RoomId, string> = {
      RECEPTION: '💬 Hỏi lễ tân...',
      ACCOUNTING: '📊 Đang tra sổ...',
      TREASURY: '💻 Check ngân khố...',
      VAULT: '🔐 Kiểm kho két...',
      EXIT: '🏃 Chạy kiểm tra...',
    };
    const stops: BossErrandStop[] = [];
    for (const room of cleanRooms) {
      if (room === 'EXIT') continue;
      const station = roomToStation(room);
      const slots = this.layout.jobStationSlots[station];
      const slot = slots[0];
      if (!slot) continue;
      const colleague = this.agents.find(
        (other) =>
          other.profile.id !== agent.profile.id &&
          other.profile.department === room &&
          other.bossInquiry === null &&
          other.activeJob === null
      );
      stops.push({
        room,
        target: { x: slot.x, z: slot.z },
        facingY: slot.facingY,
        statusLabel: colleague ? `💬 Hỏi ${colleague.profile.name}...` : labels[room],
        colleagueId: colleague?.profile.id,
      });
    }
    if (stops.length === 0) {
      const acc = this.layout.jobStationSlots.ACCOUNTING_DESK[0];
      stops.push({
        room: 'ACCOUNTING',
        target: { x: acc.x, z: acc.z },
        facingY: acc.facingY,
        statusLabel: '📊 Đang tra sổ...',
      });
    }
    return stops;
  }

  public startAgentInvestigation(staffId: string, targetRooms: RoomId[]): void {
    const idx = this.agents.findIndex((a) => a.profile.id === staffId);
    if (idx === -1) return;
    if (!this.agents[idx].bossInquiry) {
      this.summonAgentForBoss(staffId);
    }
    const agent = this.agents[idx];
    const inq = agent.bossInquiry!;
    const stops = this.buildErrandStops(agent, targetRooms);
    const first = stops[0];

    inq.phase = 'INVESTIGATING';
    inq.stops = stops;
    inq.stopIndex = 0;
    inq.atStop = false;
    inq.stopTimer = 0;
    inq.stopsCompleted = 0;
    inq.pendingReport = null;
    inq.bubbleQueue = [];
    inq.bubbleIndex = 0;
    inq.bubbleTimer = 0;
    inq.inBubbleGap = false;
    inq.followUpText = null;
    inq.dismissAfterReport = false;
    inq.pendingJobsAfterReport = [];
    inq.waypoints = findPathToPoint(
      { x: agent.x, z: agent.z },
      first.target,
      this.layout,
      this.getIgnoredChairId(agent, first.target)
    );
    agent.stuckTimer = 0;
    agent.carriedItem = 'DIGITAL_DOC';
    agent.carryStacks = 1;
    agent.animState = 'RUN_ERRAND';
    agent.dialogueOverlay = { text: '🏃 Đi kiểm tra!', kind: 'STATUS' };
  }

  private computeBubbleHoldSec(text: string): number {
    return Math.min(4.8, Math.max(2.4, 1.35 + text.length * 0.048));
  }

  private beginReportingPhase(agent: AgentSnapshot, inq: BossInquiryRuntime): void {
    const pending = inq.pendingReport;
    if (!pending) return;

    inq.phase = 'REPORTING';
    inq.bubbleQueue = pending.bubbles.length > 0 ? [...pending.bubbles] : ['Báo cáo xong ạ! ✅'];
    inq.bubbleIndex = 0;
    inq.inBubbleGap = false;
    inq.followUpText = pending.followUp;
    inq.dismissAfterReport = pending.dismissAfter || pending.refused;
    inq.pendingJobsAfterReport = [...pending.pendingJobs];
    inq.pendingReport = null;
    inq.waypoints = [];
    agent.carriedItem = null;
    agent.carryStacks = 0;
    agent.rotationY = BOSS_CAMERA_YAW;
    agent.animState = 'TALK_TO_BOSS';

    const firstBubble = inq.bubbleQueue[0];
    inq.bubbleTimer = this.computeBubbleHoldSec(firstBubble);
    agent.dialogueOverlay = { text: firstBubble, kind: 'DIALOGUE' };
    this.onBossBubbleShown?.(agent.profile.id, firstBubble);
  }

  private resolveSmartReportAnchor(
    agent: AgentSnapshot,
    inq: BossInquiryRuntime
  ): { anchor: Vec2; reportInPlace: boolean } {
    const accZone = this.layout.roomZones.ACCOUNTING;
    const accDesk = this.layout.nodes.ACCOUNTING_DESK;
    const inAccountingRoom =
      (agent.x >= accZone.minX &&
        agent.x <= accZone.maxX &&
        agent.z >= accZone.minZ &&
        agent.z <= accZone.maxZ) ||
      Math.hypot(agent.x - accDesk.x, agent.z - accDesk.z) <= 1.25;

    // Case A: Accounting staff with a fast reply while already in Accounting reports right there
    if (
      agent.profile.department === 'ACCOUNTING' &&
      inq.stopsCompleted <= 1 &&
      inAccountingRoom
    ) {
      const clearSpot = resolveObstacleCollisions(
        { x: agent.x, z: agent.z },
        this.layout.obstacles,
        this.layout.walkableBounds,
        0.22
      );
      return { anchor: clearSpot, reportInPlace: true };
    }

    // Case B: Other staff or multi-room / slow replies report from an open corridor spot
    const center = this.layout.nodes.CORRIDOR_CENTER;
    const north = this.layout.nodes.CORRIDOR_NORTH;
    const south = this.layout.nodes.CORRIDOR_SOUTH;
    let targetCorridor = center;
    if (inq.stopsCompleted < 2) {
      const candidates = [center, north, south];
      let bestDist = Infinity;
      for (const c of candidates) {
        const d = Math.hypot(agent.x - c.x, agent.z - c.z);
        if (d < bestDist) {
          bestDist = d;
          targetCorridor = c;
        }
      }
    }
    const safeCorridor = resolveObstacleCollisions(
      targetCorridor,
      this.layout.obstacles,
      this.layout.walkableBounds,
      0.22
    );
    const reportInPlace = Math.hypot(agent.x - safeCorridor.x, agent.z - safeCorridor.z) < 0.55;
    return { anchor: safeCorridor, reportInPlace };
  }

  private transitionToSmartReport(agent: AgentSnapshot, inq: BossInquiryRuntime): void {
    const { anchor, reportInPlace } = this.resolveSmartReportAnchor(agent, inq);
    inq.reportAnchor = anchor;
    inq.atStop = false;
    if (reportInPlace) {
      agent.x = anchor.x;
      agent.z = anchor.z;
      this.beginReportingPhase(agent, inq);
      return;
    }
    inq.phase = 'RETURNING_TO_REPORT';
    inq.waypoints = findPathToPoint(
      { x: agent.x, z: agent.z },
      anchor,
      this.layout
    );
    agent.dialogueOverlay = { text: '🏃 Ra báo cáo!', kind: 'STATUS' };
  }

  public startAgentThinkingInPlace(staffId: string): void {
    const idx = this.agents.findIndex((a) => a.profile.id === staffId);
    if (idx === -1) return;
    if (!this.agents[idx].bossInquiry) {
      this.summonAgentForBoss(staffId);
    }
    const agent = this.agents[idx];
    const inq = agent.bossInquiry!;
    inq.phase = 'THINKING';
    inq.waypoints = [];
    inq.atStop = false;
    inq.pendingReport = null;
    agent.rotationY = BOSS_CAMERA_YAW;
    agent.animState = 'LOOK_UP_BOSS';
    agent.carriedItem = null;
    agent.carryStacks = 0;
    agent.dialogueOverlay = { text: '💭 ...', kind: 'STATUS' };
  }

  public deliverAgentReport(
    staffId: string,
    payload: {
      bubbles: string[];
      followUp: string | null;
      dismissAfter: boolean;
      refused: boolean;
      immediate?: boolean;
      pendingJobs?: OfficeJobEvent[];
    }
  ): void {
    const agent = this.agents.find((a) => a.profile.id === staffId);
    if (!agent || !agent.bossInquiry) return;
    const inq = agent.bossInquiry;

    inq.pendingReport = {
      bubbles: payload.bubbles,
      followUp: payload.followUp,
      dismissAfter: payload.dismissAfter,
      refused: payload.refused,
      pendingJobs: payload.pendingJobs ?? [],
    };

    if (
      payload.refused ||
      payload.immediate ||
      inq.phase === 'THINKING' ||
      inq.phase === 'SUMMONED' ||
      inq.phase === 'FOLLOW_UP'
    ) {
      this.beginReportingPhase(agent, inq);
      return;
    }

    if (inq.phase === 'INVESTIGATING' && inq.stopsCompleted >= 1) {
      this.transitionToSmartReport(agent, inq);
    }
  }

  public setBossInputFocused(staffId: string, focused: boolean): void {
    const agent = this.agents.find((a) => a.profile.id === staffId);
    if (agent?.bossInquiry) {
      agent.bossInquiry.inputFocused = focused;
    }
  }

  public dismissAgentFromBoss(staffId: string, farewellText?: string): void {
    const idx = this.agents.findIndex((a) => a.profile.id === staffId);
    if (idx === -1) return;
    const agent = this.agents[idx];
    if (!agent.bossInquiry) return;

    if (farewellText && farewellText.trim().length > 0) {
      agent.bossInquiry.phase = 'FAREWELL';
      agent.bossInquiry.farewellTimer = 1.35;
      agent.bossInquiry.pendingReport = null;
      agent.bossInquiry.waypoints = [];
      agent.rotationY = BOSS_CAMERA_YAW;
      agent.animState = 'TALK_TO_BOSS';
      agent.carriedItem = null;
      agent.carryStacks = 0;
      agent.dialogueOverlay = { text: farewellText.trim(), kind: 'DIALOGUE' };
      this.onBossBubbleShown?.(agent.profile.id, farewellText.trim());
      return;
    }

    this.clearBossInquiryAndSendHome(agent, idx);
  }

  private clearBossInquiryAndSendHome(agent: AgentSnapshot, agentIndex: number): void {
    agent.bossInquiry = null;
    agent.dialogueOverlay = null;
    agent.postJobFollowUp = null;
    agent.carriedItem = null;
    agent.carryStacks = 0;
    this.sendAgentHome(agent, agentIndex);
  }

  private stepBossInquiry(
    agent: AgentSnapshot,
    agentIndex: number,
    neighbors: readonly NeighborAgentInfo[],
    walkSpeed: number,
    dt: number
  ): void {
    const inq = agent.bossInquiry!;
    const runSpeed = walkSpeed * 1.22;

    if (inq.phase === 'SUMMONED' || inq.phase === 'THINKING') {
      agent.rotationY = BOSS_CAMERA_YAW;
      agent.animState = 'LOOK_UP_BOSS';
      return;
    }

    if (inq.phase === 'INVESTIGATING') {
      const stop = inq.stops[inq.stopIndex];
      if (!stop) {
        inq.phase = 'RETURNING_TO_REPORT';
        inq.waypoints = findPathToPoint({ x: agent.x, z: agent.z }, inq.reportAnchor, this.layout);
        return;
      }

      if (!inq.atStop) {
        const move = this.moveAgentToward(
          agent,
          inq.waypoints,
          stop.target,
          neighbors,
          runSpeed,
          dt
        );
        agent.animState = 'RUN_ERRAND';
        if (move.arrived) {
          if (inq.waypoints.length > 1) {
            inq.waypoints.shift();
            agent.stuckTimer = 0;
          } else {
            inq.waypoints = [];
            inq.atStop = true;
            inq.stopTimer = 0.95;
            agent.x = stop.target.x;
            agent.z = stop.target.z;
            agent.rotationY = stop.facingY;
            agent.animState = 'STAMP';
            agent.dialogueOverlay = { text: stop.statusLabel, kind: 'STATUS' };

            if (stop.colleagueId) {
              const colleague = this.agents.find(
                (a) =>
                  a.profile.id === stop.colleagueId &&
                  a.bossInquiry === null &&
                  a.activeJob === null
              );
              if (colleague) {
                colleague.rotationY = Math.atan2(agent.x - colleague.x, agent.z - colleague.z);
                colleague.chatBubble = '💬';
                colleague.idleMode = 'CHATTING';
                colleague.idleTimer = 1.6;
              }
            }
          }
        }
        return;
      }

      inq.stopTimer -= dt;
      agent.rotationY = stop.facingY;
      agent.animState = 'STAMP';
      if (inq.stopTimer > 0) return;

      inq.stopsCompleted += 1;
      inq.atStop = false;

      if (inq.pendingReport) {
        this.transitionToSmartReport(agent, inq);
        return;
      }

      // Loop to next errand stop while waiting for AI response
      inq.stopIndex = (inq.stopIndex + 1) % inq.stops.length;
      const nextStop = inq.stops[inq.stopIndex];
      inq.waypoints = findPathToPoint(
        { x: agent.x, z: agent.z },
        nextStop.target,
        this.layout,
        this.getIgnoredChairId(agent, nextStop.target)
      );
      agent.dialogueOverlay = { text: nextStop.statusLabel, kind: 'STATUS' };
      return;
    }

    if (inq.phase === 'RETURNING_TO_REPORT') {
      const move = this.moveAgentToward(
        agent,
        inq.waypoints,
        inq.reportAnchor,
        neighbors,
        runSpeed,
        dt
      );
      agent.animState = 'RUN_ERRAND';
      if (move.arrived) {
        if (inq.waypoints.length > 1) {
          inq.waypoints.shift();
          agent.stuckTimer = 0;
        } else {
          agent.x = inq.reportAnchor.x;
          agent.z = inq.reportAnchor.z;
          this.beginReportingPhase(agent, inq);
        }
      }
      return;
    }

    if (inq.phase === 'REPORTING') {
      agent.rotationY = BOSS_CAMERA_YAW;
      agent.animState = 'TALK_TO_BOSS';
      inq.bubbleTimer -= dt;
      if (inq.bubbleTimer > 0) return;

      if (!inq.inBubbleGap) {
        if (inq.bubbleIndex < inq.bubbleQueue.length - 1) {
          inq.inBubbleGap = true;
          inq.bubbleTimer = 0.28;
          agent.dialogueOverlay = null;
          return;
        }
        // Finished all dialogue bubbles
        const jobsToDispatch = inq.pendingJobsAfterReport;
        const shouldDismiss = inq.dismissAfterReport;
        const followUp = inq.followUpText;

        if (jobsToDispatch.length > 0) {
          agent.bossInquiry = null;
          agent.dialogueOverlay = null;
          agent.postJobFollowUp =
            !shouldDismiss && followUp ? { text: followUp } : null;
          for (const job of jobsToDispatch) {
            this.enqueueJob(job);
          }
          return;
        }

        if (shouldDismiss) {
          this.clearBossInquiryAndSendHome(agent, agentIndex);
          return;
        }

        inq.phase = 'FOLLOW_UP';
        inq.followUpTimer = 15;
        inq.inputFocused = false;
        const text = followUp || 'Sếp còn cần em kiểm tra thêm gì nữa không ạ? 🙂';
        agent.animState = 'LOOK_UP_BOSS';
        agent.dialogueOverlay = { text, kind: 'DIALOGUE' };
        this.onBossBubbleShown?.(agent.profile.id, text);
        return;
      }

      // Leaving short gap -> show next bubble
      inq.inBubbleGap = false;
      inq.bubbleIndex += 1;
      const nextText = inq.bubbleQueue[inq.bubbleIndex];
      inq.bubbleTimer = this.computeBubbleHoldSec(nextText);
      agent.dialogueOverlay = { text: nextText, kind: 'DIALOGUE' };
      this.onBossBubbleShown?.(agent.profile.id, nextText);
      return;
    }

    if (inq.phase === 'FOLLOW_UP') {
      agent.rotationY = BOSS_CAMERA_YAW;
      agent.animState = 'LOOK_UP_BOSS';
      if (!inq.inputFocused) {
        inq.followUpTimer -= dt;
        if (inq.followUpTimer <= 0) {
          this.dismissAgentFromBoss(agent.profile.id, 'Không còn gì thì em về bàn làm việc ạ! 🫡');
        }
      }
      return;
    }

    if (inq.phase === 'FAREWELL') {
      agent.rotationY = BOSS_CAMERA_YAW;
      agent.animState = 'TALK_TO_BOSS';
      inq.farewellTimer -= dt;
      if (inq.farewellTimer <= 0) {
        this.clearBossInquiryAndSendHome(agent, agentIndex);
      }
    }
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
      if (agent.boopTimer > 0) {
        agent.boopTimer = Math.max(0, agent.boopTimer - dt);
      }

      const neighbors: NeighborAgentInfo[] = [];
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const other = this.agents[j];
        neighbors.push({
          x: other.x,
          z: other.z,
          isMoving:
            other.animState === 'WALK' ||
            other.animState === 'CARRY_WALK' ||
            other.animState === 'RUN_ERRAND',
          isSeated:
            other.activeJob === null &&
            other.bossInquiry === null &&
            other.idleMode === 'AT_DESK',
        });
      }

      if (agent.bossInquiry) {
        this.stepBossInquiry(agent, i, neighbors, walkSpeed, dt);
      } else if (agent.activeJob) {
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

    if (agent.postJobFollowUp) {
      const followUp = agent.postJobFollowUp.text;
      agent.postJobFollowUp = null;
      const ws = this.getWorkstationForAgent(agentIndex);
      const anchor = resolveObstacleCollisions(
        { x: agent.x, z: agent.z },
        this.layout.obstacles,
        this.layout.walkableBounds,
        0.2,
        chairObstacleId(ws.stationId)
      );
      agent.rotationY = BOSS_CAMERA_YAW;
      agent.animState = 'LOOK_UP_BOSS';
      agent.dialogueOverlay = { text: followUp, kind: 'DIALOGUE' };
      agent.bossInquiry = {
        phase: 'FOLLOW_UP',
        reportAnchor: anchor,
        stops: [],
        stopIndex: 0,
        waypoints: [],
        atStop: false,
        stopTimer: 0,
        stopsCompleted: 0,
        pendingReport: null,
        bubbleQueue: [],
        bubbleIndex: 0,
        bubbleTimer: 0,
        inBubbleGap: false,
        followUpText: followUp,
        followUpTimer: 15,
        inputFocused: false,
        farewellTimer: 0,
        dismissAfterReport: false,
        pendingJobsAfterReport: [],
      };
      this.onBossBubbleShown?.(agent.profile.id, followUp);
      return;
    }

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
