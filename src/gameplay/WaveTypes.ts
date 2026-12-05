import type { EnemyArchetypeId } from '../config/constants';
import type { UpgradeCardId, UpgradeModifiers } from './UpgradeSystem';

export type RunState =
  | 'playing'
  | 'wave_clear'
  | 'drafting'
  | 'victory'
  | 'gameover';
export type SupplyDropKind = 'healing_apple' | 'shockwave_bomb';
export type SupplyEventKind = 'spawn' | 'heal_pickup' | 'shockwave_trigger';

export interface PositionSnapshot {
  x: number;
  y: number;
}

export interface BossInfoSnapshot {
  archetype: EnemyArchetypeId;
  hp: number;
  maxHp: number;
}

export interface SupplyDropItem {
  readonly id: number;
  readonly kind: SupplyDropKind;
  x: number;
  y: number;
  vy: number;
  active: boolean;
}

export interface SupplyEvent {
  kind: SupplyEventKind;
  dropKind: SupplyDropKind;
  worldX: number;
  worldY: number;
  amount: number;
}

export interface WaveWorldPort {
  spawnEnemy(
    archetype: EnemyArchetypeId,
    spawnX: number,
    spawnY: number,
    maxHpOverride?: number,
  ): boolean;
  getActiveEnemyCount(): number;
  getLivingEnemyCount(): number;
  // Week 7 hotfix: clears non-boss enemies that cannot be reached, so a stuck
  // enemy can never soft-lock the wave. Returns how many were cleared.
  forceClearStuckEnemies?(): number;
  isPlayerDead(): boolean;
  getPlayerPosition(out: PositionSnapshot): boolean;
  getClosestPlayerPosition?(
    fromX: number,
    fromY: number,
    out: PositionSnapshot,
  ): boolean;
  getActiveBossInfo(out: BossInfoSnapshot): boolean;
  healPlayerFraction(fraction: number): number;
  getPlayerHpFraction(): number;
  setStressImmortal(enabled: boolean): void;
  respawnBarrels(): void;
  triggerShockwave(
    originX: number,
    originY: number,
    radiusM: number,
    damage: number,
    impulse: number,
  ): number;
  applyUpgradeModifiers?(modifiers: Readonly<UpgradeModifiers>): void;
  onUpgradeCardPicked?(
    cardId: UpgradeCardId,
    newStackCount: number,
    modifiers: Readonly<UpgradeModifiers>,
  ): void;
}
