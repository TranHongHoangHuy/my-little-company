export interface Vec2 {
  x: number;
  z: number;
}

export type StationId =
  | 'EXIT'
  | 'CORRIDOR_SOUTH'
  | 'CORRIDOR_CENTER'
  | 'CORRIDOR_NORTH'
  | 'DOOR_RECEPTION'
  | 'DOOR_ACCOUNTING'
  | 'DOOR_TREASURY'
  | 'DOOR_VAULT'
  | 'RECEPTION_DESK'
  | 'ACCOUNTING_DESK'
  | 'TREASURY_SERVER'
  | 'VAULT_SHELF'
  | 'WATER_COOLER'
  | 'PRINTER'
  | 'DESK_MINH'
  | 'DESK_LAN'
  | 'DESK_HUNG'
  | 'DESK_MAI'
  | 'DESK_TUAN'
  | 'DESK_EXTRA_1'
  | 'DESK_EXTRA_2'
  | 'DESK_EXTRA_3'
  | 'DESK_EXTRA_4'
  | 'DESK_EXTRA_5';

export interface WallSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export type OfficeExpansionTier = 1 | 2 | 3;

export type BreakFacilityId =
  | 'WATER_COOLER'
  | 'PRINTER'
  | 'RECEPTION_SOFA'
  | 'COFFEE_MACHINE'
  | 'VENDING_MACHINE';

export interface ActionSlot {
  x: number;
  z: number;
  facingY: number;
}

export interface ObstacleRect {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WorkstationSpec {
  staffIndex: number;
  stationId: StationId;
  room: 'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT';
  minTier: OfficeExpansionTier;
  kind: 'RECEPTION_COUNTER' | 'STANDARD' | 'DUAL_MONITOR';
  deskPos: Vec2;
  seatPos: Vec2;
  facingY: number;
  chairColor: string;
  accentColor: string;
  binderColor: string;
}

export interface BreakFacilitySpec {
  id: BreakFacilityId;
  primarySlot: ActionSlot;
  queueSlot: ActionSlot;
  bubble: string;
  actionAnim: 'REST' | 'STAMP' | 'SIT';
}

export interface OfficeTierLayout {
  tier: OfficeExpansionTier;
  activeStaffCount: number;
  halfWidth: number;
  halfDepth: number;
  spineHalfWidth: number;
  crossHalfDepth: number;
  walkableBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  roomZones: Record<
    'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT',
    { minX: number; maxX: number; minZ: number; maxZ: number; color: string; label: string }
  >;
  interiorWalls: WallSegment[];
  workstations: WorkstationSpec[];
  nodes: Record<StationId, Vec2>;
  jobStationSlots: Record<
    'RECEPTION_DESK' | 'ACCOUNTING_DESK' | 'TREASURY_SERVER' | 'VAULT_SHELF' | 'EXIT',
    ActionSlot[]
  >;
  breakFacilities: BreakFacilitySpec[];
  props: {
    receptionCounter: Vec2;
    receptionSofa: { pos: Vec2; coffeeTable: Vec2 };
    approvalDesk: Vec2;
    filingCabinets: Vec2[];
    printer: Vec2;
    serverRacks: Vec2[];
    vaultSafe: Vec2;
    bullionPedestal: Vec2;
    goalShowcase: Vec2;
    vaultShelf: Vec2;
    waterCooler: Vec2;
    coffeeMachine: Vec2;
    vendingMachine: Vec2;
    ceoDesk: Vec2;
    midAutumnDecor: Vec2;
    christmasTree: Vec2;
    koiPond: Vec2;
    entrepreneurTrophy: Vec2;
  };
  obstacles: ObstacleRect[];
}

export const ALL_WORKSTATIONS: readonly WorkstationSpec[] = [
  {
    staffIndex: 0,
    stationId: 'DESK_MINH',
    room: 'RECEPTION',
    minTier: 1,
    kind: 'RECEPTION_COUNTER',
    deskPos: { x: -3.05, z: 3.85 },
    seatPos: { x: -3.76, z: 3.85 },
    facingY: Math.PI / 2,
    chairColor: '#334155',
    accentColor: '#38BDF8',
    binderColor: '#2563EB',
  },
  {
    staffIndex: 1,
    stationId: 'DESK_LAN',
    room: 'ACCOUNTING',
    minTier: 1,
    kind: 'STANDARD',
    deskPos: { x: -5.35, z: -5.1 },
    seatPos: { x: -5.43, z: -4.42 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#F43F5E',
    binderColor: '#2563EB',
  },
  {
    staffIndex: 2,
    stationId: 'DESK_HUNG',
    room: 'ACCOUNTING',
    minTier: 1,
    kind: 'STANDARD',
    deskPos: { x: -3.15, z: -5.1 },
    seatPos: { x: -3.23, z: -4.42 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#10B981',
    binderColor: '#F59E0B',
  },
  {
    staffIndex: 3,
    stationId: 'DESK_MAI',
    room: 'TREASURY',
    minTier: 1,
    kind: 'DUAL_MONITOR',
    deskPos: { x: 3.35, z: -3.25 },
    seatPos: { x: 3.27, z: -2.57 },
    facingY: Math.PI,
    chairColor: '#3F4856',
    accentColor: '#F59E0B',
    binderColor: '#6D28D9',
  },
  {
    staffIndex: 4,
    stationId: 'DESK_TUAN',
    room: 'VAULT',
    minTier: 1,
    kind: 'STANDARD',
    deskPos: { x: 3.05, z: 5.25 },
    seatPos: { x: 2.97, z: 5.93 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#F59E0B',
    binderColor: '#059669',
  },
  {
    staffIndex: 5,
    stationId: 'DESK_EXTRA_1',
    room: 'RECEPTION',
    minTier: 2,
    kind: 'STANDARD',
    deskPos: { x: -6.35, z: 2.55 },
    seatPos: { x: -6.43, z: 3.23 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#F59E0B',
    binderColor: '#0284C7',
  },
  {
    staffIndex: 6,
    stationId: 'DESK_EXTRA_2',
    room: 'ACCOUNTING',
    minTier: 2,
    kind: 'STANDARD',
    deskPos: { x: -7.15, z: -5.1 },
    seatPos: { x: -7.23, z: -4.42 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#38BDF8',
    binderColor: '#D97706',
  },
  {
    staffIndex: 7,
    stationId: 'DESK_EXTRA_3',
    room: 'TREASURY',
    minTier: 2,
    kind: 'DUAL_MONITOR',
    deskPos: { x: 6.15, z: -3.25 },
    seatPos: { x: 6.07, z: -2.57 },
    facingY: Math.PI,
    chairColor: '#3F4856',
    accentColor: '#06B6D4',
    binderColor: '#2563EB',
  },
  {
    staffIndex: 8,
    stationId: 'DESK_EXTRA_4',
    room: 'VAULT',
    minTier: 3,
    kind: 'STANDARD',
    deskPos: { x: 7.55, z: 5.25 },
    seatPos: { x: 7.47, z: 5.93 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#FBBF24',
    binderColor: '#10B981',
  },
  {
    staffIndex: 9,
    stationId: 'DESK_EXTRA_5',
    room: 'RECEPTION',
    minTier: 3,
    kind: 'STANDARD',
    deskPos: { x: -6.35, z: 5.35 },
    seatPos: { x: -6.43, z: 6.03 },
    facingY: Math.PI,
    chairColor: '#334155',
    accentColor: '#FB7185',
    binderColor: '#3B82F6',
  },
];

export function resolveOfficeTier(
  companyLevel: number,
  effectiveMaxStaff: number
): OfficeExpansionTier {
  if (companyLevel >= 4 || effectiveMaxStaff >= 9) return 3;
  if (companyLevel >= 2 || effectiveMaxStaff >= 6) return 2;
  return 1;
}

function tierDimensions(tier: OfficeExpansionTier): { halfWidth: number; halfDepth: number } {
  if (tier === 3) return { halfWidth: 9.6, halfDepth: 9.0 };
  if (tier === 2) return { halfWidth: 8.3, halfDepth: 8.2 };
  return { halfWidth: 6.8, halfDepth: 7.2 };
}

export function chairObstacleId(stationId: StationId): string {
  return `chair_${stationId}`;
}

function wallToObstacle(id: string, w: WallSegment, halfThick = 0.08): ObstacleRect {
  return {
    id,
    minX: Math.min(w.x1, w.x2) - halfThick,
    maxX: Math.max(w.x1, w.x2) + halfThick,
    minZ: Math.min(w.z1, w.z2) - halfThick,
    maxZ: Math.max(w.z1, w.z2) + halfThick,
  };
}

export function buildOfficeTierLayout(
  companyLevel: number,
  activeStaffCount: number,
  equippedItems: ReadonlySet<string> = new Set()
): OfficeTierLayout {
  const clampedStaff = Math.max(1, Math.min(ALL_WORKSTATIONS.length, activeStaffCount));
  const tier = resolveOfficeTier(companyLevel, clampedStaff);
  const { halfWidth, halfDepth } = tierDimensions(tier);
  const spineHalfWidth = 1.5;
  const crossHalfDepth = 1.2;

  const walkableBounds = {
    minX: -halfWidth + 0.35,
    maxX: halfWidth - 0.35,
    minZ: -halfDepth + 0.35,
    maxZ: halfDepth + 0.1,
  };

  const roomZones = {
    RECEPTION: {
      minX: -halfWidth,
      maxX: -spineHalfWidth,
      minZ: crossHalfDepth,
      maxZ: halfDepth,
      color: '#DBEAFE',
      label: 'Lễ tân',
    },
    ACCOUNTING: {
      minX: -halfWidth,
      maxX: -spineHalfWidth,
      minZ: -halfDepth,
      maxZ: -crossHalfDepth,
      color: '#FEF3C7',
      label: 'Kế toán',
    },
    TREASURY: {
      minX: spineHalfWidth,
      maxX: halfWidth,
      minZ: -halfDepth,
      maxZ: -crossHalfDepth,
      color: '#FFEDD5',
      label: 'Ngân quỹ',
    },
    VAULT: {
      minX: spineHalfWidth,
      maxX: halfWidth,
      minZ: crossHalfDepth,
      maxZ: halfDepth,
      color: '#DCFCE7',
      label: 'Kho tiền',
    },
  };

  const interiorWalls: WallSegment[] = [
    // West wall of Spine Corridor (Reception & Accounting; doors in [3.15, 5.05] & [-5.05, -3.15])
    { x1: -spineHalfWidth, z1: crossHalfDepth, x2: -spineHalfWidth, z2: 3.15 },
    { x1: -spineHalfWidth, z1: 5.05, x2: -spineHalfWidth, z2: halfDepth },
    { x1: -spineHalfWidth, z1: -halfDepth, x2: -spineHalfWidth, z2: -5.05 },
    { x1: -spineHalfWidth, z1: -3.15, x2: -spineHalfWidth, z2: -crossHalfDepth },

    // East wall of Spine Corridor (Vault & Treasury)
    { x1: spineHalfWidth, z1: crossHalfDepth, x2: spineHalfWidth, z2: 3.15 },
    { x1: spineHalfWidth, z1: 5.05, x2: spineHalfWidth, z2: halfDepth },
    { x1: spineHalfWidth, z1: -halfDepth, x2: spineHalfWidth, z2: -5.05 },
    { x1: spineHalfWidth, z1: -3.15, x2: spineHalfWidth, z2: -crossHalfDepth },

    // Cross-corridor walls (separating N/S rooms from Z in [-crossHalfDepth, crossHalfDepth])
    { x1: -halfWidth, z1: crossHalfDepth, x2: -spineHalfWidth, z2: crossHalfDepth },
    { x1: spineHalfWidth, z1: crossHalfDepth, x2: halfWidth, z2: crossHalfDepth },
    { x1: -halfWidth, z1: -crossHalfDepth, x2: -spineHalfWidth, z2: -crossHalfDepth },
    { x1: spineHalfWidth, z1: -crossHalfDepth, x2: halfWidth, z2: -crossHalfDepth },
  ];

  const workstations = ALL_WORKSTATIONS.slice(0, clampedStaff);

  const receptionCounter = { x: -3.05, z: 3.85 };
  const sofaPos = { x: -halfWidth + 0.72, z: halfDepth - 1.55 };
  const coffeeTable = { x: sofaPos.x + 0.95, z: sofaPos.z };
  const approvalDesk = { x: -4.55, z: -2.15 };
  const cabZ = -halfDepth + 0.58;
  const filingCabinets = [
    { x: -5.85, z: cabZ },
    { x: -5.05, z: cabZ },
  ];
  const printer = { x: -2.05, z: -1.62 };
  const rackZ = -halfDepth + 0.68;
  const serverRacks = [
    { x: 3.0, z: rackZ },
    { x: 4.35, z: rackZ },
    { x: 5.7, z: rackZ },
  ];
  const vaultSafe = { x: 5.35, z: 2.15 };
  const bullionPedestal = { x: 3.45, z: 2.05 };
  const goalShowcase = { x: 2.3, z: 1.95 };
  const vaultShelf = { x: 5.55, z: 4.65 };
  const waterCooler = { x: -2.55, z: -0.82 };
  const coffeeMachine = { x: -4.25, z: -0.8 };
  const vendingMachine = { x: 2.75, z: -0.78 };
  const ceoDesk = { x: halfWidth - 1.35, z: -0.22 };
  const midAutumnDecor = { x: -halfWidth + 1.25, z: 0.72 };
  const christmasTree = { x: 3.85, z: 0.74 };
  const koiPond = { x: -2.45, z: 0.78 };
  const entrepreneurTrophy = { x: -3.95, z: 0.78 };

  const jobStationSlots: OfficeTierLayout['jobStationSlots'] = {
    RECEPTION_DESK: [
      { x: -2.12, z: 3.85, facingY: -Math.PI / 2 },
      { x: -2.12, z: 3.12, facingY: -Math.PI / 2 },
      { x: -2.12, z: 4.58, facingY: -Math.PI / 2 },
    ],
    ACCOUNTING_DESK: [
      { x: -4.55, z: -2.98, facingY: 0 },
      { x: -5.25, z: -2.98, facingY: 0 },
      { x: -3.85, z: -2.98, facingY: 0 },
    ],
    TREASURY_SERVER: [
      { x: 4.35, z: rackZ + 0.86, facingY: Math.PI },
      { x: 3.0, z: rackZ + 0.86, facingY: Math.PI },
      { x: 5.7, z: rackZ + 0.86, facingY: Math.PI },
    ],
    VAULT_SHELF: [
      { x: 4.55, z: 4.65, facingY: Math.PI / 2 },
      { x: 4.55, z: 3.92, facingY: Math.PI / 2 },
      { x: 4.55, z: 5.38, facingY: Math.PI / 2 },
    ],
    EXIT: [
      { x: -0.45, z: halfDepth - 0.15, facingY: 0 },
      { x: 0.0, z: halfDepth - 0.15, facingY: 0 },
      { x: 0.45, z: halfDepth - 0.15, facingY: 0 },
    ],
  };

  const breakFacilities: BreakFacilitySpec[] = [
    {
      id: 'WATER_COOLER',
      primarySlot: { x: -2.55, z: -0.16, facingY: Math.PI },
      queueSlot: { x: -3.38, z: -0.16, facingY: Math.PI / 2 },
      bubble: '☕',
      actionAnim: 'REST',
    },
    {
      id: 'PRINTER',
      primarySlot: { x: -2.15, z: -2.36, facingY: 0 },
      queueSlot: { x: -2.98, z: -2.36, facingY: 0 },
      bubble: '🖨️',
      actionAnim: 'STAMP',
    },
    {
      id: 'RECEPTION_SOFA',
      primarySlot: { x: sofaPos.x + 0.95, z: sofaPos.z - 0.85, facingY: 0 },
      queueSlot: { x: sofaPos.x + 1.75, z: sofaPos.z - 0.85, facingY: -Math.PI / 2 },
      bubble: '😌',
      actionAnim: 'REST',
    },
  ];

  if (equippedItems.has('item_coffee_machine')) {
    breakFacilities.push({
      id: 'COFFEE_MACHINE',
      primarySlot: { x: -4.25, z: -0.14, facingY: Math.PI },
      queueSlot: { x: -5.08, z: -0.14, facingY: Math.PI / 2 },
      bubble: '☕',
      actionAnim: 'REST',
    });
  }

  if (equippedItems.has('item_vending_machine')) {
    breakFacilities.push({
      id: 'VENDING_MACHINE',
      primarySlot: { x: 2.75, z: -0.08, facingY: Math.PI },
      queueSlot: { x: 3.58, z: -0.08, facingY: -Math.PI / 2 },
      bubble: '🥤',
      actionAnim: 'REST',
    });
  }

  const obstacles: ObstacleRect[] = [
    ...interiorWalls.map((w, idx) => wallToObstacle(`wall_${idx}`, w)),
    {
      id: 'reception_counter',
      minX: receptionCounter.x - 0.41,
      maxX: receptionCounter.x + 0.41,
      minZ: receptionCounter.z - 1.15,
      maxZ: receptionCounter.z + 1.15,
    },
    {
      id: 'reception_sofa',
      minX: sofaPos.x - 0.42,
      maxX: sofaPos.x + 0.42,
      minZ: sofaPos.z - 0.98,
      maxZ: sofaPos.z + 0.98,
    },
    {
      id: 'reception_coffee_table',
      minX: coffeeTable.x - 0.4,
      maxX: coffeeTable.x + 0.4,
      minZ: coffeeTable.z - 0.4,
      maxZ: coffeeTable.z + 0.4,
    },
    {
      id: 'approval_desk',
      minX: approvalDesk.x - 0.78,
      maxX: approvalDesk.x + 0.78,
      minZ: approvalDesk.z - 0.41,
      maxZ: approvalDesk.z + 0.41,
    },
    {
      id: 'filing_cabinets',
      minX: -6.22,
      maxX: -4.68,
      minZ: -halfDepth,
      maxZ: cabZ + 0.35,
    },
    {
      id: 'printer',
      minX: printer.x - 0.39,
      maxX: -spineHalfWidth,
      minZ: printer.z - 0.31,
      maxZ: -crossHalfDepth,
    },
    {
      id: 'server_racks',
      minX: 2.48,
      maxX: 6.22,
      minZ: -halfDepth,
      maxZ: rackZ + 0.4,
    },
    {
      id: 'vault_safe',
      minX: vaultSafe.x - 0.76,
      maxX: vaultSafe.x + 0.76,
      minZ: crossHalfDepth,
      maxZ: vaultSafe.z + 0.71,
    },
    {
      id: 'bullion_pedestal',
      minX: bullionPedestal.x - 0.4,
      maxX: bullionPedestal.x + 0.4,
      minZ: crossHalfDepth,
      maxZ: bullionPedestal.z + 0.4,
    },
    {
      id: 'goal_showcase',
      minX: goalShowcase.x - 0.42,
      maxX: goalShowcase.x + 0.42,
      minZ: crossHalfDepth,
      maxZ: goalShowcase.z + 0.42,
    },
    {
      id: 'vault_shelf',
      minX: vaultShelf.x - 0.54,
      maxX: vaultShelf.x + 0.54,
      minZ: vaultShelf.z - 1.04,
      maxZ: vaultShelf.z + 1.04,
    },
    {
      id: 'water_cooler',
      minX: waterCooler.x - 0.24,
      maxX: waterCooler.x + 0.24,
      minZ: -crossHalfDepth,
      maxZ: waterCooler.z + 0.24,
    },
  ];

  if (equippedItems.has('item_coffee_machine')) {
    obstacles.push({
      id: 'coffee_machine',
      minX: coffeeMachine.x - 0.31,
      maxX: coffeeMachine.x + 0.31,
      minZ: -crossHalfDepth,
      maxZ: coffeeMachine.z + 0.24,
    });
  }

  if (equippedItems.has('item_vending_machine')) {
    obstacles.push({
      id: 'vending_machine',
      minX: vendingMachine.x - 0.34,
      maxX: vendingMachine.x + 0.34,
      minZ: -crossHalfDepth,
      maxZ: vendingMachine.z + 0.28,
    });
  }

  if (equippedItems.has('item_ceo_desk')) {
    obstacles.push({
      id: 'ceo_desk',
      minX: ceoDesk.x - 0.78,
      maxX: ceoDesk.x + 0.78,
      minZ: ceoDesk.z - 0.8,
      maxZ: ceoDesk.z + 0.74,
    });
  }

  if (equippedItems.has('item_mid_autumn')) {
    obstacles.push({
      id: 'mid_autumn_decor',
      minX: midAutumnDecor.x - 0.44,
      maxX: midAutumnDecor.x + 0.44,
      minZ: midAutumnDecor.z - 0.4,
      maxZ: crossHalfDepth,
    });
  }

  if (equippedItems.has('item_christmas_tree')) {
    obstacles.push({
      id: 'christmas_tree',
      minX: christmasTree.x - 0.4,
      maxX: christmasTree.x + 0.4,
      minZ: christmasTree.z - 0.4,
      maxZ: crossHalfDepth,
    });
  }

  if (equippedItems.has('item_koi_pond')) {
    obstacles.push({
      id: 'koi_pond',
      minX: koiPond.x - 0.46,
      maxX: koiPond.x + 0.46,
      minZ: koiPond.z - 0.34,
      maxZ: crossHalfDepth,
    });
  }

  if (equippedItems.has('item_entrepreneur_trophy')) {
    obstacles.push({
      id: 'entrepreneur_trophy',
      minX: entrepreneurTrophy.x - 0.36,
      maxX: entrepreneurTrophy.x + 0.36,
      minZ: entrepreneurTrophy.z - 0.34,
      maxZ: crossHalfDepth,
    });
  }

  for (const ws of workstations) {
    if (ws.kind !== 'RECEPTION_COUNTER') {
      obstacles.push({
        id: `desk_${ws.stationId}`,
        minX: ws.deskPos.x - 0.71,
        maxX: ws.deskPos.x + 0.71,
        minZ: ws.deskPos.z - 0.37,
        maxZ: ws.deskPos.z + 0.37,
      });
      obstacles.push({
        id: chairObstacleId(ws.stationId),
        minX: ws.seatPos.x - 0.25,
        maxX: ws.seatPos.x + 0.25,
        minZ: ws.seatPos.z - 0.24,
        maxZ: ws.seatPos.z + 0.26,
      });
    } else {
      obstacles.push({
        id: chairObstacleId(ws.stationId),
        minX: ws.seatPos.x - 0.26,
        maxX: ws.seatPos.x + 0.24,
        minZ: ws.seatPos.z - 0.25,
        maxZ: ws.seatPos.z + 0.25,
      });
    }
  }

  const nodes: Record<StationId, Vec2> = {
    EXIT: { x: jobStationSlots.EXIT[1].x, z: jobStationSlots.EXIT[1].z },
    CORRIDOR_SOUTH: { x: 0.0, z: 4.1 },
    CORRIDOR_CENTER: { x: 0.0, z: 0.0 },
    CORRIDOR_NORTH: { x: 0.0, z: -4.1 },
    DOOR_RECEPTION: { x: -1.5, z: 4.1 },
    DOOR_ACCOUNTING: { x: -1.5, z: -4.1 },
    DOOR_TREASURY: { x: 1.5, z: -4.1 },
    DOOR_VAULT: { x: 1.5, z: 4.1 },
    RECEPTION_DESK: { x: jobStationSlots.RECEPTION_DESK[0].x, z: jobStationSlots.RECEPTION_DESK[0].z },
    ACCOUNTING_DESK: { x: jobStationSlots.ACCOUNTING_DESK[0].x, z: jobStationSlots.ACCOUNTING_DESK[0].z },
    TREASURY_SERVER: { x: jobStationSlots.TREASURY_SERVER[0].x, z: jobStationSlots.TREASURY_SERVER[0].z },
    VAULT_SHELF: { x: jobStationSlots.VAULT_SHELF[0].x, z: jobStationSlots.VAULT_SHELF[0].z },
    WATER_COOLER: { x: -2.55, z: -0.16 },
    PRINTER: { x: -2.15, z: -2.36 },
    DESK_MINH: { ...ALL_WORKSTATIONS[0].seatPos },
    DESK_LAN: { ...ALL_WORKSTATIONS[1].seatPos },
    DESK_HUNG: { ...ALL_WORKSTATIONS[2].seatPos },
    DESK_MAI: { ...ALL_WORKSTATIONS[3].seatPos },
    DESK_TUAN: { ...ALL_WORKSTATIONS[4].seatPos },
    DESK_EXTRA_1: { ...ALL_WORKSTATIONS[5].seatPos },
    DESK_EXTRA_2: { ...ALL_WORKSTATIONS[6].seatPos },
    DESK_EXTRA_3: { ...ALL_WORKSTATIONS[7].seatPos },
    DESK_EXTRA_4: { ...ALL_WORKSTATIONS[8].seatPos },
    DESK_EXTRA_5: { ...ALL_WORKSTATIONS[9].seatPos },
  };

  return {
    tier,
    activeStaffCount: clampedStaff,
    halfWidth,
    halfDepth,
    spineHalfWidth,
    crossHalfDepth,
    walkableBounds,
    roomZones,
    interiorWalls,
    workstations,
    nodes,
    jobStationSlots,
    breakFacilities,
    props: {
      receptionCounter,
      receptionSofa: { pos: sofaPos, coffeeTable },
      approvalDesk,
      filingCabinets,
      printer,
      serverRacks,
      vaultSafe,
      bullionPedestal,
      goalShowcase,
      vaultShelf,
      waterCooler,
      coffeeMachine,
      vendingMachine,
      ceoDesk,
      midAutumnDecor,
      christmasTree,
      koiPond,
      entrepreneurTrophy,
    },
    obstacles,
  };
}

export const DEFAULT_TIER1_LAYOUT = buildOfficeTierLayout(1, 5);
export const WALKABLE_BOUNDS = DEFAULT_TIER1_LAYOUT.walkableBounds;
export const NODES = DEFAULT_TIER1_LAYOUT.nodes;
export const INTERIOR_WALLS = DEFAULT_TIER1_LAYOUT.interiorWalls;
export const ROOM_ZONES = DEFAULT_TIER1_LAYOUT.roomZones;
export const EDGES: ReadonlyArray<readonly [StationId, StationId]> = [
  ['EXIT', 'CORRIDOR_SOUTH'],
  ['CORRIDOR_SOUTH', 'CORRIDOR_CENTER'],
  ['CORRIDOR_CENTER', 'WATER_COOLER'],
  ['CORRIDOR_CENTER', 'CORRIDOR_NORTH'],
  ['CORRIDOR_SOUTH', 'DOOR_RECEPTION'],
  ['CORRIDOR_SOUTH', 'DOOR_VAULT'],
  ['CORRIDOR_NORTH', 'DOOR_ACCOUNTING'],
  ['CORRIDOR_NORTH', 'DOOR_TREASURY'],
];
