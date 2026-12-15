import type {
  HazardBoxDef,
  IdentifiedHazardBoxDef,
} from './constants';

export type MapId =
  | 'rift_colosseum'
  | 'sky_bridges'
  | 'magma_foundry'
  | 'cyber_lab';

export type PlatformKind = 'static' | 'moving' | 'crumble';

export interface MapPlatformDef {
  readonly id: string;
  readonly kind: PlatformKind;
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
  /** Moving platforms oscillate around center along this axis. */
  readonly moveAxis?: 'x' | 'y';
  readonly moveRange?: number;
  readonly moveSpeed?: number;
  readonly phase?: number;
}

export interface MapSawDef {
  readonly id: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly radius: number;
  readonly axis: 'x' | 'y';
  readonly range: number;
  readonly speed: number;
  readonly phase: number;
}

export interface MapWindZoneDef {
  readonly id: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
  /** Impulse per second applied to a fighter inside the zone. */
  readonly strength: number;
}

export interface MapTeleportDef {
  readonly id: string;
  readonly aX: number;
  readonly aY: number;
  readonly bX: number;
  readonly bY: number;
  readonly radius: number;
}

export interface MapBumperDef {
  readonly id: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly radius: number;
}

export interface MapLaserGateDef {
  readonly id: string;
  readonly x: number;
  readonly yBottom: number;
  readonly yTop: number;
  /** Seconds offset into the 5 s warn/fire/idle cycle. */
  readonly phase: number;
}

export interface MapDefinition {
  readonly id: MapId;
  readonly widthM: number;
  readonly heightM: number;
  readonly floorY: number;
  readonly ceilingY: number;
  readonly leftWallX: number;
  readonly rightWallX: number;
  /** Duel spawn points (P1 / P2), in meters. */
  readonly spawns: readonly [{ x: number; y: number }, { x: number; y: number }];
  readonly platforms: readonly MapPlatformDef[];
  readonly spikePit: HazardBoxDef | null;
  readonly bouncePads: readonly IdentifiedHazardBoxDef[];
  readonly barrels: readonly IdentifiedHazardBoxDef[];
  readonly saws: readonly MapSawDef[];
  readonly windZones: readonly MapWindZoneDef[];
  readonly teleports: readonly MapTeleportDef[];
  readonly bumpers: readonly MapBumperDef[];
  /** Cyber-lab security beams that cycle warn -> fire. */
  readonly laserGates: readonly MapLaserGateDef[];
  /** No safety floor: fall past the bottom and get knocked out. */
  readonly voidBottom: boolean;
  /** Lava at the bottom: heavy damage and a fire launch, KO on the second hit. */
  readonly lavaBottom: boolean;
  /** Safe columns for mid-match pickup drops. */
  readonly pickupSafeXs: readonly number[];
  readonly accentColor: number;
}

export const MAP_ORDER: readonly MapId[] = [
  'rift_colosseum',
  'sky_bridges',
  'magma_foundry',
  'cyber_lab',
] as const;

export const DEFAULT_MAP_ID: MapId = 'rift_colosseum';

/**
 * Four multi-route arenas (52-56 m x 21-23 m). Every map offers a floor lane,
 * side wings and an upper tier so fighters can flank, disengage and regroup.
 */
export const MAPS: Readonly<Record<MapId, MapDefinition>> = {
  rift_colosseum: {
    id: 'rift_colosseum',
    widthM: 54,
    heightM: 22,
    floorY: 1.0,
    ceilingY: 21.0,
    leftWallX: 1.0,
    rightWallX: 53.0,
    spawns: [
      { x: 5.0, y: 2.6 },
      { x: 49.0, y: 2.6 },
    ],
    platforms: [
      { id: 'tier_left', kind: 'static', centerX: 10.5, centerY: 4.1, width: 8.0, height: 0.5 },
      { id: 'tier_right', kind: 'static', centerX: 43.5, centerY: 4.1, width: 8.0, height: 0.5 },
      { id: 'wing_left', kind: 'static', centerX: 7.0, centerY: 8.8, width: 4.5, height: 0.45 },
      { id: 'wing_right', kind: 'static', centerX: 47.0, centerY: 8.8, width: 4.5, height: 0.45 },
      { id: 'tier_center', kind: 'static', centerX: 27.0, centerY: 7.4, width: 7.0, height: 0.5 },
      { id: 'high_center', kind: 'static', centerX: 27.0, centerY: 13.0, width: 6.0, height: 0.45 },
    ],
    spikePit: { centerX: 27.0, centerY: 1.25, width: 5.0, height: 0.5 },
    bouncePads: [
      { id: 'left', centerX: 17.5, centerY: 1.18, width: 1.6, height: 0.36 },
      { id: 'right', centerX: 36.5, centerY: 1.18, width: 1.6, height: 0.36 },
    ],
    barrels: [
      { id: 'left', centerX: 12.5, centerY: 1.45, width: 0.72, height: 0.9 },
      { id: 'right', centerX: 41.5, centerY: 1.45, width: 0.72, height: 0.9 },
    ],
    saws: [],
    windZones: [],
    teleports: [],
    bumpers: [],
    laserGates: [],
    voidBottom: false,
    lavaBottom: false,
    pickupSafeXs: [6, 20, 34, 48, 11, 43],
    accentColor: 0x00e5ff,
  },
  sky_bridges: {
    id: 'sky_bridges',
    widthM: 56,
    heightM: 23,
    floorY: 1.0,
    ceilingY: 22.0,
    leftWallX: 1.0,
    rightWallX: 55.0,
    spawns: [
      { x: 5.0, y: 4.2 },
      { x: 51.0, y: 4.2 },
    ],
    platforms: [
      { id: 'island_left', kind: 'static', centerX: 6.0, centerY: 3.0, width: 9.0, height: 0.5 },
      { id: 'island_right', kind: 'static', centerX: 50.0, centerY: 3.0, width: 9.0, height: 0.5 },
      { id: 'island_mid_low', kind: 'moving', centerX: 23.0, centerY: 4.2, width: 4.5, height: 0.4, moveAxis: 'x', moveRange: 9.0, moveSpeed: 1.1, phase: 0 },
      { id: 'island_a', kind: 'static', centerX: 14.0, centerY: 6.2, width: 5.0, height: 0.45 },
      { id: 'island_b', kind: 'static', centerX: 42.0, centerY: 6.2, width: 5.0, height: 0.45 },
      { id: 'island_high', kind: 'static', centerX: 28.0, centerY: 9.2, width: 6.0, height: 0.45 },
      { id: 'sky_high_left', kind: 'static', centerX: 10.0, centerY: 11.5, width: 4.5, height: 0.4 },
      { id: 'sky_high_right', kind: 'static', centerX: 46.0, centerY: 11.5, width: 4.5, height: 0.4 },
      { id: 'sky_top', kind: 'static', centerX: 28.0, centerY: 14.5, width: 5.0, height: 0.4 },
    ],
    spikePit: null,
    bouncePads: [
      { id: 'left', centerX: 11.0, centerY: 3.18, width: 1.4, height: 0.36 },
      { id: 'right', centerX: 45.0, centerY: 3.18, width: 1.4, height: 0.36 },
    ],
    barrels: [],
    saws: [],
    windZones: [
      { id: 'updraft', centerX: 28.0, centerY: 9.0, width: 7.0, height: 12.0, strength: 34 },
    ],
    teleports: [],
    bumpers: [],
    laserGates: [],
    voidBottom: true,
    lavaBottom: false,
    pickupSafeXs: [6, 14, 28, 42, 50],
    accentColor: 0x80deea,
  },
  magma_foundry: {
    id: 'magma_foundry',
    widthM: 54,
    heightM: 22,
    floorY: 1.0,
    ceilingY: 21.0,
    leftWallX: 1.0,
    rightWallX: 53.0,
    spawns: [
      { x: 5.0, y: 4.0 },
      { x: 49.0, y: 4.0 },
    ],
    platforms: [
      { id: 'bank_left', kind: 'static', centerX: 6.0, centerY: 3.0, width: 11.0, height: 0.5 },
      { id: 'bank_right', kind: 'static', centerX: 48.0, centerY: 3.0, width: 11.0, height: 0.5 },
      { id: 'bridge_a', kind: 'crumble', centerX: 15.5, centerY: 4.0, width: 6.0, height: 0.45 },
      { id: 'bridge_b', kind: 'crumble', centerX: 38.5, centerY: 4.0, width: 6.0, height: 0.45 },
      { id: 'bridge_high', kind: 'crumble', centerX: 27.0, centerY: 6.8, width: 5.5, height: 0.45 },
      { id: 'side_perch_l', kind: 'static', centerX: 12.0, centerY: 8.6, width: 4.0, height: 0.4 },
      { id: 'side_perch_r', kind: 'static', centerX: 42.0, centerY: 8.6, width: 4.0, height: 0.4 },
      { id: 'foundry_perch', kind: 'static', centerX: 27.0, centerY: 10.4, width: 4.5, height: 0.4 },
    ],
    spikePit: null,
    bouncePads: [
      { id: 'left', centerX: 14.0, centerY: 1.18, width: 1.6, height: 0.36 },
      { id: 'right', centerX: 40.0, centerY: 1.18, width: 1.6, height: 0.36 },
    ],
    barrels: [
      { id: 'left', centerX: 10.0, centerY: 1.45, width: 0.72, height: 0.9 },
      { id: 'right', centerX: 44.0, centerY: 1.45, width: 0.72, height: 0.9 },
    ],
    saws: [
      { id: 'saw_left', centerX: 17.0, centerY: 2.3, radius: 1.1, axis: 'x', range: 5.0, speed: 1.5, phase: 0 },
      { id: 'saw_right', centerX: 37.0, centerY: 2.3, radius: 1.1, axis: 'x', range: 5.0, speed: 1.2, phase: Math.PI },
    ],
    windZones: [],
    teleports: [],
    bumpers: [],
    laserGates: [],
    voidBottom: false,
    lavaBottom: true,
    pickupSafeXs: [6, 15.5, 27, 38.5, 48],
    accentColor: 0xff7043,
  },
  cyber_lab: {
    id: 'cyber_lab',
    widthM: 54,
    heightM: 22,
    floorY: 1.0,
    ceilingY: 21.0,
    leftWallX: 1.0,
    rightWallX: 53.0,
    spawns: [
      { x: 5.0, y: 3.9 },
      { x: 49.0, y: 3.9 },
    ],
    platforms: [
      { id: 'lab_left', kind: 'static', centerX: 6.0, centerY: 3.0, width: 10.0, height: 0.5 },
      { id: 'lab_right', kind: 'static', centerX: 48.0, centerY: 3.0, width: 10.0, height: 0.5 },
      { id: 'lab_mid', kind: 'static', centerX: 27.0, centerY: 5.4, width: 6.0, height: 0.5 },
      { id: 'lab_high_l', kind: 'static', centerX: 15.0, centerY: 8.4, width: 4.5, height: 0.4 },
      { id: 'lab_high_r', kind: 'static', centerX: 39.0, centerY: 8.4, width: 4.5, height: 0.4 },
      { id: 'lab_top', kind: 'static', centerX: 27.0, centerY: 11.5, width: 5.0, height: 0.4 },
    ],
    spikePit: null,
    bouncePads: [],
    barrels: [
      { id: 'left', centerX: 13.0, centerY: 1.45, width: 0.72, height: 0.9 },
      { id: 'right', centerX: 41.0, centerY: 1.45, width: 0.72, height: 0.9 },
    ],
    saws: [],
    windZones: [],
    teleports: [
      { id: 'portal', aX: 10.0, aY: 1.5, bX: 44.0, bY: 1.5, radius: 1.0 },
    ],
    bumpers: [
      { id: 'bumper_mid', centerX: 27.0, centerY: 4.4, radius: 1.1 },
      { id: 'bumper_l', centerX: 15.0, centerY: 9.4, radius: 0.85 },
      { id: 'bumper_r', centerX: 39.0, centerY: 9.4, radius: 0.85 },
      { id: 'bumper_top', centerX: 27.0, centerY: 12.6, radius: 0.8 },
    ],
    laserGates: [
      { id: 'gate_left', x: 21.0, yBottom: 1.2, yTop: 8.2, phase: 0 },
      { id: 'gate_right', x: 33.0, yBottom: 1.2, yTop: 8.2, phase: 2.5 },
    ],
    voidBottom: false,
    lavaBottom: false,
    pickupSafeXs: [6, 15, 27, 39, 48],
    accentColor: 0xea80fc,
  },
} as const;

export function getMapDefinition(id: MapId): MapDefinition {
  return MAPS[id] ?? MAPS[DEFAULT_MAP_ID];
}

export function isMapId(value: string): value is MapId {
  return MAP_ORDER.includes(value as MapId);
}
