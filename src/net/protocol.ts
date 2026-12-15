import { WEAPON_SLOT_ORDER, type WeaponId, type WeaponUltimateId } from '../config/weapons';
import type { InputState } from '../core/InputManager';
import type {
  DamageEvent,
  HazardEvent,
  HazardEventKind,
  ImpactEvent,
  ProjectileKind,
  ProjectileState,
} from '../core/PhysicsWorldTypes';
import type { DuelPhase, DuelSide } from '../gameplay/DuelManager';

export const PKT_INPUT = 0x01;
export const PKT_SNAPSHOT = 0x02;
export const PKT_EVENT = 0x03;

export const INPUT_PACKET_BYTES = 6;
export const EVENT_PACKET_BYTES = 16;
export const NET_BODY_COUNT = 14;
export const NET_POSE_FLOATS = NET_BODY_COUNT * 3; // 42 floats
export const NET_MAX_PROJECTILES = 8;
export const SNAPSHOT_HEADER_BYTES = 35;
export const SNAPSHOT_BODY_BYTES = NET_BODY_COUNT * 6; // 84
export const SNAPSHOT_PROJ_STRIDE = 7;
export const SNAPSHOT_MAX_BYTES =
  SNAPSHOT_HEADER_BYTES +
  SNAPSHOT_BODY_BYTES +
  1 +
  NET_MAX_PROJECTILES * SNAPSHOT_PROJ_STRIDE; // 175 bytes

export const NET_MAP_ORDER: readonly string[] = [
  'rift_colosseum',
  'sky_bridges',
  'magma_foundry',
  'cyber_lab',
] as const;

export const NET_DUEL_PHASES: readonly DuelPhase[] = [
  'countdown',
  'fight',
  'round_end',
  'match_over',
] as const;

export const NET_ULTIMATE_ORDER: readonly (WeaponUltimateId | null)[] = [
  null,
  'blade_storm',
  'meteor_smash',
  'rift_impaler',
  'chefs_wrath',
  'hyper_beam',
  'nuke_barrage',
  'death_spiral',
  'giga_piledriver',
  'thunder_cage',
  'blade_vortex',
  'blizzard_nova',
  'orbital_strike',
] as const;

export const NET_PROJECTILE_KINDS: readonly ProjectileKind[] = [
  'grenade',
  'mini_grenade',
  'plasma_wave',
  'spear_lunge',
  'rift_impaler',
  'nuke_grenade',
  'void_slash',
  'chakram_disc',
  'ricochet_disc',
  'frost_bolt',
  'rail_bolt',
  'gravity_orb',
  'tesla_zap',
] as const;

export const NET_HAZARD_KINDS: readonly HazardEventKind[] = [
  'spike_kill',
  'bounce',
  'barrel_explode',
  'shockwave_blast',
  'parry',
  'wall_slam',
  'skill_blast',
  'ultimate',
  'ko',
] as const;

export const NET_HAZARD_IDS: readonly string[] = [
  '',
  'left',
  'right',
  'center',
  'nuke_grenade',
  'parry_dash',
  'seismic_slam',
  'piercing_lunge',
  'mega_bonk',
  'plasma_wave',
  'cluster_burst',
  'blade_storm',
  'blade_storm_tick',
  'meteor_charge',
  'meteor_smash',
  'rift_impaler',
  'chefs_wrath',
  'hyper_charge',
  'hyper_beam',
  'nuke_barrage',
  'ko',
  'spike_kill',
  'soul_reap',
  'rocket_uppercut',
  'arc_tether',
  'arc_tether_tick',
  'ricochet_toss',
  'ricochet_disc',
  'glacial_wall',
  'gravity_well',
  'gravity_well_burst',
  'void_slash',
  'chakram_disc',
  'frost_bolt',
  'rail_bolt',
  'tesla_zap',
  'death_spiral',
  'death_spiral_tick',
  'giga_charge',
  'giga_piledriver',
  'thunder_cage_charge',
  'thunder_cage',
  'blade_vortex',
  'blade_vortex_tick',
  'blizzard_charge',
  'blizzard_nova',
  'orbital_lock',
  'orbital_strike',
  'soul_reap_heal',
] as const;

export const NET_AUDIO_CUES: readonly string[] = [
  'swing_knight_sword',
  'swing_war_hammer',
  'swing_long_spear',
  'swing_frying_pan',
  'swing_laser_sword',
  'swing_grenade_launcher',
  'swing_shadow_scythe',
  'swing_rocket_gauntlet',
  'swing_tesla_staff',
  'swing_storm_chakram',
  'swing_frost_scepter',
  'swing_gravity_railgun',
  'hit_light',
  'hit_normal',
  'hit_heavy',
  'skill_generic',
  'skill_bonk',
  'ultimate',
  'projectile_shot',
  'ko',
  'ui_click',
] as const;

export const INPUT_BIT_MOVE_LEFT = 1 << 0;
export const INPUT_BIT_MOVE_RIGHT = 1 << 1;
export const INPUT_BIT_JUMP = 1 << 2;
export const INPUT_BIT_SWING = 1 << 3;
export const INPUT_BIT_SKILL = 1 << 4;
export const INPUT_BIT_ULTIMATE = 1 << 5;
export const INPUT_BIT_WEP_PREV = 1 << 6;
export const INPUT_BIT_WEP_NEXT = 1 << 7;
export const INPUT_BIT_MANUAL_AIM = 1 << 8;

export type OnlineRole = 'host' | 'guest';

export type ClientControlMsg =
  | { type: 'join_queue' }
  | { type: 'leave_queue' }
  | { type: 'create_room' }
  | { type: 'join_room'; code: string }
  | { type: 'loadout_ready'; weapons: [WeaponId, WeaponId, WeaponId] }
  | { type: 'rematch' }
  | { type: 'ping'; t: number };

export type ServerControlMsg =
  | { type: 'queued' }
  | { type: 'room_created'; code: string }
  | { type: 'matched'; role: OnlineRole; roomCode: string }
  | {
      type: 'opponent_loadout';
      weapons: [WeaponId, WeaponId, WeaponId];
      ready: boolean;
    }
  | {
      type: 'match_start';
      p1Weapons: [WeaponId, WeaponId, WeaponId];
      p2Weapons: [WeaponId, WeaponId, WeaponId];
    }
  | { type: 'opponent_rematch' }
  | { type: 'rematch_start' }
  | { type: 'opponent_left' }
  | { type: 'pong'; t: number }
  | { type: 'error'; code: string; message: string };

export const FLAG_DEAD = 1 << 0;
export const FLAG_PARRY = 1 << 1;
export const FLAG_STUN = 1 << 2;
export const FLAG_MEGA_BONK = 1 << 3;
export const FLAG_INVULN = 1 << 4;

export interface NetSnapshotState {
  tick: number;
  duelPhase: DuelPhase;
  round: number;
  p1Wins: number;
  p2Wins: number;
  roundWinner: DuelSide;
  matchWinner: DuelSide;
  countdownSec: number;
  fightAnnounceSec: number;
  p1Hp: number;
  p1MaxHp: number;
  p2Hp: number;
  p2MaxHp: number;
  p1UltimateGauge: number;
  p2UltimateGauge: number;
  p1SkillCooldownSec: number;
  p2SkillCooldownSec: number;
  p1SkillCooldownMaxSec: number;
  p2SkillCooldownMaxSec: number;
  p1WeaponId: WeaponId;
  p2WeaponId: WeaponId;
  p1Flags: number;
  p2Flags: number;
  p1ActiveUltimate: WeaponUltimateId | null;
  p2ActiveUltimate: WeaponUltimateId | null;
  barrelMask: number;
  projectileCount: number;
  activeMapIdx: number;
}

export function createEmptyNetSnapshotState(): NetSnapshotState {
  return {
    tick: 0,
    duelPhase: 'countdown',
    round: 1,
    p1Wins: 0,
    p2Wins: 0,
    roundWinner: 0,
    matchWinner: 0,
    countdownSec: 3,
    fightAnnounceSec: 0,
    p1Hp: 100,
    p1MaxHp: 100,
    p2Hp: 100,
    p2MaxHp: 100,
    p1UltimateGauge: 0,
    p2UltimateGauge: 0,
    p1SkillCooldownSec: 0,
    p2SkillCooldownSec: 0,
    p1SkillCooldownMaxSec: 5,
    p2SkillCooldownMaxSec: 5,
    p1WeaponId: 'knight_sword',
    p2WeaponId: 'knight_sword',
    p1Flags: 0,
    p2Flags: 0,
    p1ActiveUltimate: null,
    p2ActiveUltimate: null,
    barrelMask: 0x03,
    projectileCount: 0,
    activeMapIdx: 0,
  };
}

export type NetEventKind = 'impact' | 'hazard' | 'damage' | 'audio';

export interface DecodedNetEvent {
  kind: NetEventKind;
  subKind: number;
  targetFighterId: number;
  worldX: number;
  worldY: number;
  value: number;
  hazardId: string;
  dirX: number;
  relSpeed: number;
  hitStopMs: number;
  isCrit: boolean;
  isPlayerTarget: boolean;
  killedTarget: boolean;
  hazardKind: HazardEventKind;
  audioCue: string;
}

export function createEmptyDecodedNetEvent(): DecodedNetEvent {
  return {
    kind: 'impact',
    subKind: 0,
    targetFighterId: 0,
    worldX: 0,
    worldY: 0,
    value: 0,
    hazardId: '',
    dirX: 0,
    relSpeed: 0,
    hitStopMs: 0,
    isCrit: false,
    isPlayerTarget: false,
    killedTarget: false,
    hazardKind: 'bounce',
    audioCue: '',
  };
}

export function wrapAngleRad(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clampInt(v: number, min: number, max: number): number {
  const r = Math.round(v);
  return r < min ? min : r > max ? max : r;
}

export function encodeWeaponIdx(id: WeaponId): number {
  const idx = WEAPON_SLOT_ORDER.indexOf(id);
  return idx < 0 ? 0 : idx;
}

export function decodeWeaponIdx(idx: number): WeaponId {
  return WEAPON_SLOT_ORDER[idx] ?? 'knight_sword';
}

export function encodeUltimateIdx(id: WeaponUltimateId | null): number {
  const idx = NET_ULTIMATE_ORDER.indexOf(id);
  return idx < 0 ? 0 : idx;
}

export function decodeUltimateIdx(idx: number): WeaponUltimateId | null {
  return NET_ULTIMATE_ORDER[idx] ?? null;
}

export function encodeInputPacket(
  seq: number,
  input: Readonly<InputState>,
  outView: DataView,
): number {
  let mask = 0;
  if (input.moveX < -0.2) mask |= INPUT_BIT_MOVE_LEFT;
  if (input.moveX > 0.2) mask |= INPUT_BIT_MOVE_RIGHT;
  if (input.jumpPressed) mask |= INPUT_BIT_JUMP;
  if (input.swingTriggered) mask |= INPUT_BIT_SWING;
  if (input.skillTriggered) mask |= INPUT_BIT_SKILL;
  if (input.ultimateTriggered) mask |= INPUT_BIT_ULTIMATE;
  if (input.weaponCycle < 0) mask |= INPUT_BIT_WEP_PREV;
  if (input.weaponCycle > 0) mask |= INPUT_BIT_WEP_NEXT;
  const manualAim = !input.autoAim;
  if (manualAim) mask |= INPUT_BIT_MANUAL_AIM;

  outView.setUint8(0, PKT_INPUT);
  outView.setUint8(1, seq & 0xff);
  outView.setUint16(2, mask, true);
  outView.setInt16(
    4,
    manualAim ? clampInt(wrapAngleRad(input.aimAngleRad) * 1000, -32767, 32767) : 0,
    true,
  );
  return INPUT_PACKET_BYTES;
}

export function decodeInputPacket(
  view: DataView,
  outInput: InputState,
): number {
  if (view.byteLength < INPUT_PACKET_BYTES || view.getUint8(0) !== PKT_INPUT) {
    return -1;
  }
  const seq = view.getUint8(1);
  const mask = view.getUint16(2, true);
  const left = (mask & INPUT_BIT_MOVE_LEFT) !== 0 ? 1 : 0;
  const right = (mask & INPUT_BIT_MOVE_RIGHT) !== 0 ? 1 : 0;
  outInput.moveX = right - left;
  outInput.jumpPressed = (mask & INPUT_BIT_JUMP) !== 0;
  outInput.swingTriggered = (mask & INPUT_BIT_SWING) !== 0;
  outInput.skillTriggered = (mask & INPUT_BIT_SKILL) !== 0;
  outInput.ultimateTriggered = (mask & INPUT_BIT_ULTIMATE) !== 0;
  const prev = (mask & INPUT_BIT_WEP_PREV) !== 0;
  const next = (mask & INPUT_BIT_WEP_NEXT) !== 0;
  outInput.weaponCycle = prev && !next ? -1 : next && !prev ? 1 : 0;
  const manualAim = (mask & INPUT_BIT_MANUAL_AIM) !== 0;
  outInput.autoAim = !manualAim;
  outInput.aimActive = manualAim;
  outInput.aimAngleRad = manualAim ? view.getInt16(4, true) * 0.001 : 0;
  return seq;
}

export function encodeSnapshotPacket(
  state: Readonly<NetSnapshotState>,
  pose42: Readonly<Float32Array>,
  projectiles: readonly ProjectileState[],
  outView: DataView,
): number {
  outView.setUint8(0, PKT_SNAPSHOT);
  outView.setUint16(1, state.tick & 0xffff, true);
  const phaseIdx = NET_DUEL_PHASES.indexOf(state.duelPhase);
  outView.setUint8(3, phaseIdx < 0 ? 0 : phaseIdx);
  outView.setUint8(4, clampInt(state.round, 0, 255));
  outView.setUint8(5, clampInt(state.p1Wins, 0, 255));
  outView.setUint8(6, clampInt(state.p2Wins, 0, 255));
  outView.setUint8(7, state.roundWinner);
  outView.setUint8(8, state.matchWinner);
  outView.setUint16(9, clampInt(state.countdownSec * 10, 0, 65535), true);
  outView.setUint16(11, clampInt(state.fightAnnounceSec * 10, 0, 65535), true);
  outView.setUint16(13, clampInt(state.p1Hp, 0, 65535), true);
  outView.setUint16(15, clampInt(state.p1MaxHp, 1, 65535), true);
  outView.setUint16(17, clampInt(state.p2Hp, 0, 65535), true);
  outView.setUint16(19, clampInt(state.p2MaxHp, 1, 65535), true);
  outView.setUint8(21, clampInt(state.p1UltimateGauge, 0, 100));
  outView.setUint8(22, clampInt(state.p2UltimateGauge, 0, 100));
  outView.setUint8(23, clampInt(state.p1SkillCooldownSec * 10, 0, 255));
  outView.setUint8(24, clampInt(state.p2SkillCooldownSec * 10, 0, 255));
  outView.setUint8(25, encodeWeaponIdx(state.p1WeaponId));
  outView.setUint8(26, encodeWeaponIdx(state.p2WeaponId));
  outView.setUint8(27, state.p1Flags & 0xff);
  outView.setUint8(28, state.p2Flags & 0xff);
  outView.setUint8(29, encodeUltimateIdx(state.p1ActiveUltimate));
  outView.setUint8(30, encodeUltimateIdx(state.p2ActiveUltimate));
  outView.setUint8(31, state.barrelMask & 0xff);
  outView.setUint8(32, clampInt(state.p1SkillCooldownMaxSec * 10, 1, 255));
  outView.setUint8(33, clampInt(state.p2SkillCooldownMaxSec * 10, 1, 255));
  outView.setUint8(34, clampInt(state.activeMapIdx, 0, 255));

  let offset = SNAPSHOT_HEADER_BYTES;
  for (let i = 0; i < NET_BODY_COUNT; i++) {
    const base = i * 3;
    const x = clampInt(pose42[base] * 100, -32767, 32767);
    const y = clampInt(pose42[base + 1] * 100, -32767, 32767);
    const a = clampInt(wrapAngleRad(pose42[base + 2]) * 1000, -32767, 32767);
    outView.setInt16(offset, x, true);
    outView.setInt16(offset + 2, y, true);
    outView.setInt16(offset + 4, a, true);
    offset += 6;
  }

  const countOffset = offset;
  offset += 1;
  let projCount = 0;
  for (
    let i = 0;
    i < projectiles.length && projCount < NET_MAX_PROJECTILES;
    i++
  ) {
    const p = projectiles[i];
    if (!p.active) {
      continue;
    }
    const kindIdx = NET_PROJECTILE_KINDS.indexOf(p.kind);
    const k = kindIdx < 0 ? 0 : kindIdx;
    outView.setUint8(offset, (k & 0x0f) | ((p.owner & 0x01) << 4));
    outView.setInt16(offset + 1, clampInt(p.x * 100, -32767, 32767), true);
    outView.setInt16(offset + 3, clampInt(p.y * 100, -32767, 32767), true);
    const dir = Math.atan2(p.vy, p.vx);
    outView.setInt16(
      offset + 5,
      clampInt(wrapAngleRad(dir) * 1000, -32767, 32767),
      true,
    );
    offset += SNAPSHOT_PROJ_STRIDE;
    projCount += 1;
  }
  outView.setUint8(countOffset, projCount);
  return offset;
}

export function decodeSnapshotPacket(
  view: DataView,
  outState: NetSnapshotState,
  outPose42: Float32Array,
  outProjectiles: ProjectileState[],
): boolean {
  const minBytes = SNAPSHOT_HEADER_BYTES + SNAPSHOT_BODY_BYTES + 1;
  if (view.byteLength < minBytes || view.getUint8(0) !== PKT_SNAPSHOT) {
    return false;
  }

  outState.tick = view.getUint16(1, true);
  outState.duelPhase = NET_DUEL_PHASES[view.getUint8(3)] ?? 'fight';
  outState.round = view.getUint8(4);
  outState.p1Wins = view.getUint8(5);
  outState.p2Wins = view.getUint8(6);
  const rw = view.getUint8(7);
  outState.roundWinner = rw === 1 ? 1 : rw === 2 ? 2 : 0;
  const mw = view.getUint8(8);
  outState.matchWinner = mw === 1 ? 1 : mw === 2 ? 2 : 0;
  outState.countdownSec = view.getUint16(9, true) * 0.1;
  outState.fightAnnounceSec = view.getUint16(11, true) * 0.1;
  outState.p1Hp = view.getUint16(13, true);
  outState.p1MaxHp = Math.max(1, view.getUint16(15, true));
  outState.p2Hp = view.getUint16(17, true);
  outState.p2MaxHp = Math.max(1, view.getUint16(19, true));
  outState.p1UltimateGauge = view.getUint8(21);
  outState.p2UltimateGauge = view.getUint8(22);
  outState.p1SkillCooldownSec = view.getUint8(23) * 0.1;
  outState.p2SkillCooldownSec = view.getUint8(24) * 0.1;
  outState.p1WeaponId = decodeWeaponIdx(view.getUint8(25));
  outState.p2WeaponId = decodeWeaponIdx(view.getUint8(26));
  outState.p1Flags = view.getUint8(27);
  outState.p2Flags = view.getUint8(28);
  outState.p1ActiveUltimate = decodeUltimateIdx(view.getUint8(29));
  outState.p2ActiveUltimate = decodeUltimateIdx(view.getUint8(30));
  outState.barrelMask = view.getUint8(31);
  outState.p1SkillCooldownMaxSec = Math.max(0.1, view.getUint8(32) * 0.1);
  outState.p2SkillCooldownMaxSec = Math.max(0.1, view.getUint8(33) * 0.1);
  outState.activeMapIdx = view.getUint8(34);

  let offset = SNAPSHOT_HEADER_BYTES;
  for (let i = 0; i < NET_BODY_COUNT; i++) {
    const base = i * 3;
    outPose42[base] = view.getInt16(offset, true) * 0.01;
    outPose42[base + 1] = view.getInt16(offset + 2, true) * 0.01;
    outPose42[base + 2] = view.getInt16(offset + 4, true) * 0.001;
    offset += 6;
  }

  const rawCount = view.getUint8(offset);
  offset += 1;
  const maxFit = Math.floor(
    (view.byteLength - offset) / SNAPSHOT_PROJ_STRIDE,
  );
  const count = Math.min(rawCount, NET_MAX_PROJECTILES, maxFit, outProjectiles.length);
  outState.projectileCount = count;

  for (let i = 0; i < count; i++) {
    const packed = view.getUint8(offset);
    const kindIdx = packed & 0x0f;
    const owner = (packed >> 4) & 0x01;
    const p = outProjectiles[i];
    p.active = true;
    p.kind = NET_PROJECTILE_KINDS[kindIdx] ?? 'grenade';
    p.owner = owner === 1 ? 1 : 0;
    p.x = view.getInt16(offset + 1, true) * 0.01;
    p.y = view.getInt16(offset + 3, true) * 0.01;
    const dir = view.getInt16(offset + 5, true) * 0.001;
    p.vx = Math.cos(dir);
    p.vy = Math.sin(dir);
    offset += SNAPSHOT_PROJ_STRIDE;
  }
  for (let i = count; i < outProjectiles.length; i++) {
    outProjectiles[i].active = false;
  }

  return true;
}

export function encodeImpactNetEvent(
  ev: Readonly<ImpactEvent>,
  hitStopMs: number,
  outView: DataView,
): number {
  outView.setUint8(0, PKT_EVENT);
  outView.setUint8(1, 1);
  const flags =
    (ev.isCrit ? 1 : 0) | (ev.killedTarget ? 4 : 0);
  outView.setUint8(2, flags);
  outView.setUint8(3, clampInt(ev.targetFighterId, 0, 255));
  outView.setInt16(4, clampInt(ev.worldX * 100, -32767, 32767), true);
  outView.setInt16(6, clampInt(ev.worldY * 100, -32767, 32767), true);
  outView.setUint16(8, clampInt(ev.damage * 10, 0, 65535), true);
  outView.setUint8(10, clampInt(ev.intensity * 50, 0, 255));
  outView.setInt8(11, 0);
  outView.setUint16(12, clampInt(ev.relSpeed * 100, 0, 65535), true);
  outView.setUint16(14, clampInt(hitStopMs, 0, 65535), true);
  return EVENT_PACKET_BYTES;
}

export function encodeHazardNetEvent(
  ev: Readonly<HazardEvent>,
  outView: DataView,
): number {
  const kindIdx = NET_HAZARD_KINDS.indexOf(ev.kind);
  const idIdx = NET_HAZARD_IDS.indexOf(ev.hazardId);
  outView.setUint8(0, PKT_EVENT);
  outView.setUint8(1, 2);
  outView.setUint8(2, kindIdx < 0 ? 1 : kindIdx);
  outView.setUint8(3, clampInt(ev.fighterId, 0, 255));
  outView.setInt16(4, clampInt(ev.worldX * 100, -32767, 32767), true);
  outView.setInt16(6, clampInt(ev.worldY * 100, -32767, 32767), true);
  outView.setUint16(8, clampInt(ev.intensity * 100, 0, 65535), true);
  outView.setUint8(10, idIdx < 0 ? 0 : idIdx);
  outView.setInt8(11, ev.dirX > 0 ? 1 : ev.dirX < 0 ? -1 : 0);
  outView.setUint16(12, 0, true);
  outView.setUint16(14, 0, true);
  return EVENT_PACKET_BYTES;
}

export function encodeDamageNetEvent(
  ev: Readonly<DamageEvent>,
  outView: DataView,
): number {
  const flags = (ev.isCrit ? 1 : 0) | (ev.isPlayerTarget ? 2 : 0);
  outView.setUint8(0, PKT_EVENT);
  outView.setUint8(1, 3);
  outView.setUint8(2, flags);
  outView.setUint8(3, clampInt(ev.targetFighterId, 0, 255));
  outView.setInt16(4, clampInt(ev.worldX * 100, -32767, 32767), true);
  outView.setInt16(6, clampInt(ev.worldY * 100, -32767, 32767), true);
  outView.setUint16(8, clampInt(ev.amount * 10, 0, 65535), true);
  outView.setUint8(10, 0);
  outView.setInt8(11, 0);
  outView.setUint16(12, 0, true);
  outView.setUint16(14, 0, true);
  return EVENT_PACKET_BYTES;
}

export function encodeAudioNetEvent(
  cue: string,
  outView: DataView,
): number {
  const idx = NET_AUDIO_CUES.indexOf(cue);
  outView.setUint8(0, PKT_EVENT);
  outView.setUint8(1, 4);
  outView.setUint8(2, idx < 0 ? 0 : idx);
  outView.setUint8(3, 0);
  outView.setInt16(4, 0, true);
  outView.setInt16(6, 0, true);
  outView.setUint16(8, 0, true);
  outView.setUint8(10, 0);
  outView.setInt8(11, 0);
  outView.setUint16(12, 0, true);
  outView.setUint16(14, 0, true);
  return EVENT_PACKET_BYTES;
}

export function decodeNetEventPacket(
  view: DataView,
  out: DecodedNetEvent,
): boolean {
  if (view.byteLength < EVENT_PACKET_BYTES || view.getUint8(0) !== PKT_EVENT) {
    return false;
  }
  const rawKind = view.getUint8(1);
  const sub = view.getUint8(2);
  out.subKind = sub;
  out.targetFighterId = view.getUint8(3);
  out.worldX = view.getInt16(4, true) * 0.01;
  out.worldY = view.getInt16(6, true) * 0.01;
  const rawVal = view.getUint16(8, true);
  const idIdx = view.getUint8(10);
  out.dirX = view.getInt8(11);
  out.relSpeed = view.getUint16(12, true) * 0.01;
  out.hitStopMs = view.getUint16(14, true);

  if (rawKind === 1) {
    out.kind = 'impact';
    out.isCrit = (sub & 1) !== 0;
    out.isPlayerTarget = (sub & 2) !== 0;
    out.killedTarget = (sub & 4) !== 0;
    out.value = rawVal * 0.1; // damage
    out.hazardId = String(idIdx); // intensity * 50 encoded in byte 10
    return true;
  }
  if (rawKind === 2) {
    out.kind = 'hazard';
    out.hazardKind = NET_HAZARD_KINDS[sub] ?? 'bounce';
    out.hazardId = NET_HAZARD_IDS[idIdx] ?? '';
    out.value = rawVal * 0.01; // intensity
    out.isCrit = false;
    out.isPlayerTarget = false;
    out.killedTarget = false;
    return true;
  }
  if (rawKind === 3) {
    out.kind = 'damage';
    out.isCrit = (sub & 1) !== 0;
    out.isPlayerTarget = (sub & 2) !== 0;
    out.killedTarget = false;
    out.value = rawVal * 0.1; // amount
    out.hazardId = '';
    return true;
  }
  if (rawKind === 4) {
    out.kind = 'audio';
    out.audioCue = NET_AUDIO_CUES[sub] ?? 'ui_click';
    out.value = 0;
    out.hazardId = '';
    return true;
  }
  return false;
}
