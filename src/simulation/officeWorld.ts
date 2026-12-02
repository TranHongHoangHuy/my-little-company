import type { CarryVisual, OfficeJobEvent, RoomId, TransactionType } from '../domain/types';
import type { AnimState } from './animator';
import { advanceAgentPosition, findWaypointPath } from './navigation';
import { NODES, type StationId, type Vec2 } from './officeLayout';

export type DepartmentId = 'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT';
export type HairStyle = 'wavy' | 'parted' | 'bob';

export interface StaffProfile {
  id: string;
  name: string;
  department: DepartmentId;
  homeStation: StationId;
  shirtColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  hasGlasses: boolean;
  isFemale: boolean;
}

export const STAFF_ROSTER: readonly StaffProfile[] = [
  {
    id: 'staff_minh',
    name: 'Minh',
    department: 'RECEPTION',
    homeStation: 'DESK_MINH',
    shirtColor: '#EFF6FF',
    hairColor: '#5C3A28',
    hairStyle: 'wavy',
    hasGlasses: true,
    isFemale: false,
  },
  {
    id: 'staff_lan',
    name: 'Lan',
    department: 'ACCOUNTING',
    homeStation: 'DESK_LAN',
    shirtColor: '#FEF9C3',
    hairColor: '#4A2C20',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
  },
  {
    id: 'staff_hung',
    name: 'Hùng',
    department: 'ACCOUNTING',
    homeStation: 'DESK_HUNG',
    shirtColor: '#DBEAFE',
    hairColor: '#2B2420',
    hairStyle: 'parted',
    hasGlasses: true,
    isFemale: false,
  },
  {
    id: 'staff_mai',
    name: 'Mai',
    department: 'TREASURY',
    homeStation: 'DESK_MAI',
    shirtColor: '#FFEDD5',
    hairColor: '#3E2723',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
  },
  {
    id: 'staff_tuan',
    name: 'Tuấn',
    department: 'VAULT',
    homeStation: 'DESK_TUAN',
    shirtColor: '#DCFCE7',
    hairColor: '#4E342E',
    hairStyle: 'wavy',
    hasGlasses: false,
    isFemale: false,
  },
  {
    id: 'staff_linh',
    name: 'Linh',
    department: 'RECEPTION',
    homeStation: 'DESK_EXTRA_1',
    shirtColor: '#E0F2FE',
    hairColor: '#3B2820',
    hairStyle: 'bob',
    hasGlasses: true,
    isFemale: true,
  },
  {
    id: 'staff_nam',
    name: 'Nam',
    department: 'ACCOUNTING',
    homeStation: 'DESK_EXTRA_2',
    shirtColor: '#FEF3C7',
    hairColor: '#26201D',
    hairStyle: 'parted',
    hasGlasses: false,
    isFemale: false,
  },
  {
    id: 'staff_thao',
    name: 'Thảo',
    department: 'TREASURY',
    homeStation: 'DESK_EXTRA_3',
    shirtColor: '#FED7AA',
    hairColor: '#543526',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
  },
  {
    id: 'staff_duc',
    name: 'Đức',
    department: 'VAULT',
    homeStation: 'DESK_EXTRA_4',
    shirtColor: '#D1FAE5',
    hairColor: '#2C221E',
    hairStyle: 'wavy',
    hasGlasses: true,
    isFemale: false,
  },
  {
    id: 'staff_trang',
    name: 'Trang',
    department: 'RECEPTION',
    homeStation: 'DESK_EXTRA_5',
    shirtColor: '#EFF6FF',
    hairColor: '#4B2E22',
    hairStyle: 'bob',
    hasGlasses: false,
    isFemale: true,
  },
];

interface JobStage {
  room: RoomId;
  station: StationId;
  phase: 'PICKUP' | 'APPROVE' | 'DEPOSIT';
  durationSec: number;
}

interface ActiveJobExecution {
  event: OfficeJobEvent;
  stages: JobStage[];
  stageIndex: number;
  inAction: boolean;
  actionTimer: number;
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
  idleMode: 'GO_HOME' | 'AT_DESK' | 'GO_BREAK' | 'RESTING' | 'CHATTING' | 'CELEBRATING';
  idleTimer: number;
  breakBubble: string;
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

function roomToStation(room: RoomId): StationId {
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
  return Math.min(24, Math.max(1, Math.ceil(cashBalance / 500_000)));
}

export function computeTreasuryLedLevel(digitalBalance: number): number {
  if (digitalBalance <= 0) return 0;
  if (digitalBalance < 1_000_000) return 1;
  if (digitalBalance < 5_000_000) return 2;
  if (digitalBalance < 15_000_000) return 3;
  if (digitalBalance < 50_000_000) return 4;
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
  public pendingQueue: OfficeJobEvent[] = [];
  public floatingLabels: FloatingWorldLabel[] = [];
  public sparkleBursts: SparkleBurst[] = [];
  public speedMultiplier: 1 | 2 = 1;
  public vaultBounceAmplitude = 0;
  public vaultBouncePhase = 0;
  public treasuryPulse = 0;
  public cashBalance = 0;
  public digitalBalance = 0;

  private maxStaff = 5;
  private rngState = 1337;

  constructor(initialMaxStaff = 5) {
    this.maxStaff = Math.max(1, Math.min(STAFF_ROSTER.length, initialMaxStaff));
    for (let i = 0; i < this.maxStaff; i++) {
      this.agents.push(this.createAgent(STAFF_ROSTER[i], i));
    }
  }

  private nextRandom(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private createAgent(profile: StaffProfile, index: number): AgentSnapshot {
    const home = NODES[profile.homeStation];
    return {
      profile,
      x: home.x,
      z: home.z,
      rotationY: 0,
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
    };
  }

  setMaxStaff(nextMax: number): void {
    const clamped = Math.max(1, Math.min(STAFF_ROSTER.length, nextMax));
    if (clamped === this.maxStaff) return;
    this.maxStaff = clamped;

    if (this.agents.length < clamped) {
      for (let i = this.agents.length; i < clamped; i++) {
        this.agents.push(this.createAgent(STAFF_ROSTER[i], i));
      }
    } else if (this.agents.length > clamped) {
      this.agents = this.agents.slice(0, clamped);
    }
  }

  setBalances(cashBalance: number, digitalBalance: number): void {
    this.cashBalance = cashBalance;
    this.digitalBalance = digitalBalance;
  }

  setSpeedMultiplier(multiplier: 1 | 2): void {
    this.speedMultiplier = multiplier;
  }

  enqueueJob(event: OfficeJobEvent): void {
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
    return (
      this.pendingQueue.length === 0 &&
      this.activeJobCount === 0 &&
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

  private emitCompletionEffects(event: OfficeJobEvent, station: StationId, finalRoom: RoomId): void {
    const pos = NODES[station];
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

      // Preempt any idle/resting/chatting/celebrating state immediately
      candidate.chatBubble = null;
      candidate.approvalProgress = null;
      candidate.carriedItem = null;
      candidate.carryStacks = 0;
      candidate.idleMode = 'AT_DESK';
      candidate.activeJob = {
        event,
        stages,
        stageIndex: 0,
        inAction: false,
        actionTimer: 0,
        waypoints: findWaypointPath({ x: candidate.x, z: candidate.z }, firstStage.station),
      };
    }
  }

  private findBestIdleAgent(event: OfficeJobEvent): AgentSnapshot | null {
    const firstRoom = event.route[0];
    let best: AgentSnapshot | null = null;
    let bestScore = Infinity;

    for (const agent of this.agents) {
      if (agent.activeJob !== null) continue;
      const targetPos = NODES[roomToStation(firstRoom)];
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

    for (const agent of this.agents) {
      if (agent.activeJob) {
        eventsToComplete.push(agent.activeJob.event);
        agent.activeJob = null;
        agent.carriedItem = null;
        agent.carryStacks = 0;
        agent.approvalProgress = null;
        agent.chatBubble = null;
        agent.idleMode = 'GO_HOME';
        agent.waypoints = findWaypointPath({ x: agent.x, z: agent.z }, agent.profile.homeStation);
      }
    }

    while (this.pendingQueue.length > 0) {
      eventsToComplete.push(this.pendingQueue.shift()!);
    }

    for (const evt of eventsToComplete) {
      const finalRoom = evt.route[evt.route.length - 1] ?? 'TREASURY';
      this.emitCompletionEffects(evt, roomToStation(finalRoom), finalRoom);
    }
  }

  step(rawDt: number): void {
    const dt = Math.min(0.08, Math.max(0, rawDt));
    const simDt = dt * this.speedMultiplier;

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

    const walkSpeed = 2.45 * this.speedMultiplier;

    for (let i = 0; i < this.agents.length; i++) {
      const agent = this.agents[i];
      agent.animPhase += simDt;

      const neighbors: Vec2[] = [];
      for (let j = 0; j < this.agents.length; j++) {
        if (i !== j) neighbors.push({ x: this.agents[j].x, z: this.agents[j].z });
      }

      if (agent.activeJob) {
        this.stepAgentJob(agent, neighbors, walkSpeed, dt, simDt);
      } else {
        this.stepAgentIdle(agent, neighbors, walkSpeed, dt, simDt);
      }
    }
  }

  private stepAgentJob(
    agent: AgentSnapshot,
    neighbors: Vec2[],
    walkSpeed: number,
    dt: number,
    simDt: number
  ): void {
    const job = agent.activeJob!;
    const stage = job.stages[job.stageIndex];

    if (!job.inAction) {
      const target = job.waypoints[0] ?? NODES[stage.station];
      const move = advanceAgentPosition({ x: agent.x, z: agent.z }, target, neighbors, walkSpeed, dt);
      agent.x = move.x;
      agent.z = move.z;
      agent.rotationY = move.rotationY;
      agent.animState = agent.carriedItem ? 'CARRY_WALK' : 'WALK';

      if (move.arrived) {
        if (job.waypoints.length > 1) {
          job.waypoints.shift();
        } else {
          job.waypoints = [];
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

    // Performing station action
    job.actionTimer += simDt;
    const progress = Math.min(1, job.actionTimer / stage.durationSec);

    if (stage.phase === 'PICKUP') {
      agent.animState =
        stage.room === 'VAULT' || stage.room === 'TREASURY' ? 'WITHDRAW' : 'PICK_UP';
    } else if (stage.phase === 'APPROVE') {
      agent.animState = 'WORK';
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
      job.waypoints = findWaypointPath({ x: agent.x, z: agent.z }, nextStage.station);
      return;
    }

    // Entire job completed
    const completedEvt = job.event;
    this.emitCompletionEffects(completedEvt, stage.station, stage.room);

    agent.activeJob = null;
    agent.carriedItem = null;
    agent.carryStacks = 0;
    agent.approvalProgress = null;

    if (completedEvt.tier === 'LARGE') {
      agent.idleMode = 'CELEBRATING';
      agent.animState = 'CELEBRATE';
      agent.chatBubble = '🎉';
      agent.idleTimer = 0.9;
    } else {
      agent.idleMode = 'GO_HOME';
      agent.waypoints = findWaypointPath({ x: agent.x, z: agent.z }, agent.profile.homeStation);
    }
  }

  private stepAgentIdle(
    agent: AgentSnapshot,
    neighbors: Vec2[],
    walkSpeed: number,
    dt: number,
    simDt: number
  ): void {
    if (agent.idleMode === 'CELEBRATING') {
      agent.animState = 'CELEBRATE';
      agent.idleTimer -= simDt;
      if (agent.idleTimer <= 0) {
        agent.chatBubble = null;
        agent.idleMode = 'GO_HOME';
        agent.waypoints = findWaypointPath({ x: agent.x, z: agent.z }, agent.profile.homeStation);
      }
      return;
    }

    if (agent.idleMode === 'GO_HOME' || agent.idleMode === 'GO_BREAK') {
      const target = agent.waypoints[0] ?? NODES[agent.profile.homeStation];
      const move = advanceAgentPosition({ x: agent.x, z: agent.z }, target, neighbors, walkSpeed * 0.72, dt);
      agent.x = move.x;
      agent.z = move.z;
      agent.rotationY = move.rotationY;
      agent.animState = 'WALK';

      if (move.arrived) {
        if (agent.waypoints.length > 1) {
          agent.waypoints.shift();
        } else {
          agent.waypoints = [];
          if (agent.idleMode === 'GO_HOME') {
            agent.idleMode = 'AT_DESK';
            agent.animState = 'WORK';
            agent.rotationY = Math.PI;
            agent.idleTimer = 5.0 + this.nextRandom() * 5.0;
          } else {
            agent.idleMode = 'RESTING';
            agent.animState = 'REST';
            agent.chatBubble = agent.breakBubble;
            agent.idleTimer = 2.6;
          }
        }
      }
      return;
    }

    if (agent.idleMode === 'RESTING' || agent.idleMode === 'CHATTING') {
      agent.animState = agent.idleMode === 'RESTING' ? 'REST' : 'IDLE';
      agent.idleTimer -= simDt;
      if (agent.idleTimer <= 0) {
        agent.chatBubble = null;
        agent.idleMode = 'GO_HOME';
        agent.waypoints = findWaypointPath({ x: agent.x, z: agent.z }, agent.profile.homeStation);
      }
      return;
    }

    // AT_DESK
    agent.animState = agent.idleTimer < 1.8 ? 'SIT' : 'WORK';
    agent.idleTimer -= simDt;
    if (agent.idleTimer <= 0) {
      const roll = this.nextRandom();
      if (roll < 0.28) {
        const goPrinter = this.nextRandom() < 0.45;
        const station: StationId = goPrinter ? 'PRINTER' : 'WATER_COOLER';
        agent.breakBubble = goPrinter ? '🖨️' : '☕';
        agent.idleMode = 'GO_BREAK';
        agent.waypoints = findWaypointPath({ x: agent.x, z: agent.z }, station);
      } else if (roll < 0.45) {
        const nearby = this.agents.find(
          (other) =>
            other.profile.id !== agent.profile.id &&
            other.activeJob === null &&
            other.idleMode === 'AT_DESK' &&
            Math.hypot(other.x - agent.x, other.z - agent.z) < 2.3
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
