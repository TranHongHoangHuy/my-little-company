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

export const WALKABLE_BOUNDS = {
  minX: -6.35,
  maxX: 6.35,
  minZ: -6.95,
  maxZ: 7.35,
} as const;

export const NODES: Record<StationId, Vec2> = {
  EXIT: { x: 0.0, z: 7.15 },
  CORRIDOR_SOUTH: { x: 0.0, z: 4.1 },
  CORRIDOR_CENTER: { x: 0.0, z: 0.0 },
  CORRIDOR_NORTH: { x: 0.0, z: -4.1 },

  DOOR_RECEPTION: { x: -1.45, z: 4.1 },
  DOOR_ACCOUNTING: { x: -1.45, z: -4.1 },
  DOOR_TREASURY: { x: 1.45, z: -4.1 },
  DOOR_VAULT: { x: 1.45, z: 4.1 },

  RECEPTION_DESK: { x: -3.2, z: 3.7 },
  ACCOUNTING_DESK: { x: -3.1, z: -2.65 },
  TREASURY_SERVER: { x: 4.35, z: -4.95 },
  VAULT_SHELF: { x: 2.75, z: 3.65 },

  WATER_COOLER: { x: 0.95, z: 0.65 },
  PRINTER: { x: -2.35, z: -5.85 },

  DESK_MINH: { x: -3.85, z: 5.15 },
  DESK_LAN: { x: -4.85, z: -4.5 },
  DESK_HUNG: { x: -2.9, z: -4.5 },
  DESK_MAI: { x: 3.15, z: -3.2 },
  DESK_TUAN: { x: 2.55, z: 5.2 },
  DESK_EXTRA_1: { x: -5.25, z: 2.4 },
  DESK_EXTRA_2: { x: -5.25, z: -2.3 },
  DESK_EXTRA_3: { x: 5.1, z: -3.2 },
  DESK_EXTRA_4: { x: 2.45, z: 2.1 },
  DESK_EXTRA_5: { x: -4.9, z: 5.15 },
};

export const EDGES: ReadonlyArray<readonly [StationId, StationId]> = [
  // Central Spine Corridor
  ['EXIT', 'CORRIDOR_SOUTH'],
  ['CORRIDOR_SOUTH', 'CORRIDOR_CENTER'],
  ['CORRIDOR_CENTER', 'WATER_COOLER'],
  ['CORRIDOR_CENTER', 'CORRIDOR_NORTH'],

  // Doorways to Spine Corridor
  ['CORRIDOR_SOUTH', 'DOOR_RECEPTION'],
  ['CORRIDOR_SOUTH', 'DOOR_VAULT'],
  ['CORRIDOR_NORTH', 'DOOR_ACCOUNTING'],
  ['CORRIDOR_NORTH', 'DOOR_TREASURY'],

  // Reception Interior
  ['DOOR_RECEPTION', 'RECEPTION_DESK'],
  ['RECEPTION_DESK', 'DESK_MINH'],
  ['RECEPTION_DESK', 'DESK_EXTRA_1'],
  ['DESK_MINH', 'DESK_EXTRA_5'],

  // Accounting Interior
  ['DOOR_ACCOUNTING', 'ACCOUNTING_DESK'],
  ['ACCOUNTING_DESK', 'DESK_HUNG'],
  ['ACCOUNTING_DESK', 'DESK_LAN'],
  ['ACCOUNTING_DESK', 'DESK_EXTRA_2'],
  ['DESK_HUNG', 'PRINTER'],
  ['DESK_LAN', 'DESK_EXTRA_2'],

  // Treasury Interior
  ['DOOR_TREASURY', 'DESK_MAI'],
  ['DOOR_TREASURY', 'TREASURY_SERVER'],
  ['DESK_MAI', 'TREASURY_SERVER'],
  ['DESK_MAI', 'DESK_EXTRA_3'],
  ['TREASURY_SERVER', 'DESK_EXTRA_3'],

  // Vault Interior
  ['DOOR_VAULT', 'VAULT_SHELF'],
  ['VAULT_SHELF', 'DESK_TUAN'],
  ['VAULT_SHELF', 'DESK_EXTRA_4'],
  ['DOOR_VAULT', 'DESK_EXTRA_4'],
];

/**
 * Interior cutaway walls separating the 4 rooms from the central & cross corridors.
 * Door gaps are around Z in [3.2, 5.0] (South rooms) and Z in [-5.0, -3.2] (North rooms).
 */
export const INTERIOR_WALLS: readonly WallSegment[] = [
  // West wall of Spine Corridor (Reception & Accounting)
  { x1: -1.3, z1: 1.1, x2: -1.3, z2: 3.15 },
  { x1: -1.3, z1: 5.05, x2: -1.3, z2: 7.2 },
  { x1: -1.3, z1: -7.2, x2: -1.3, z2: -5.05 },
  { x1: -1.3, z1: -3.15, x2: -1.3, z2: -1.1 },

  // East wall of Spine Corridor (Vault & Treasury)
  { x1: 1.3, z1: 1.1, x2: 1.3, z2: 3.15 },
  { x1: 1.3, z1: 5.05, x2: 1.3, z2: 7.2 },
  { x1: 1.3, z1: -7.2, x2: 1.3, z2: -5.05 },
  { x1: 1.3, z1: -3.15, x2: 1.3, z2: -1.1 },

  // Cross-corridor walls (separating N/S rooms from Z in [-1.1, 1.1])
  { x1: -6.6, z1: 1.1, x2: -1.3, z2: 1.1 },
  { x1: 1.3, z1: 1.1, x2: 6.6, z2: 1.1 },
  { x1: -6.6, z1: -1.1, x2: -1.3, z2: -1.1 },
  { x1: 1.3, z1: -1.1, x2: 6.6, z2: -1.1 },
];

export const ROOM_ZONES = {
  RECEPTION: { minX: -6.6, maxX: -1.3, minZ: 1.1, maxZ: 7.2, color: '#DBEAFE', label: 'Lễ tân' },
  ACCOUNTING: { minX: -6.6, maxX: -1.3, minZ: -7.2, maxZ: -1.1, color: '#FEF3C7', label: 'Kế toán' },
  TREASURY: { minX: 1.3, maxX: 6.6, minZ: -7.2, maxZ: -1.1, color: '#FFEDD5', label: 'Ngân quỹ' },
  VAULT: { minX: 1.3, maxX: 6.6, minZ: 1.1, maxZ: 7.2, color: '#DCFCE7', label: 'Kho tiền' },
} as const;
