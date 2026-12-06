import { PLAYER_MAX_HP, type WeaponId } from '../config/constants';

/**
 * Week 8 permanent progression. Pure gameplay state: no DOM, no PixiJS, no
 * platform SDK. Persistence is injected as a raw string, so the same module
 * runs in tests, in the browser (localStorage) and later in a hosted SDK data
 * adapter without knowing about any of them.
 */
export type MetaStatId = 'max_hp' | 'swing_force' | 'stun_resist' | 'gold_gain';

export const META_STAT_IDS: readonly MetaStatId[] = [
  'max_hp',
  'swing_force',
  'stun_resist',
  'gold_gain',
] as const;

export const META_STAT_MAX_LEVEL = 5;
export const META_MAX_GOLD = 9_999_999;
export const META_SAVE_VERSION = 1;

/** Cost to reach the next level, indexed by the current level. */
export const META_STAT_UPGRADE_COSTS: Readonly<
  Record<MetaStatId, readonly number[]>
> = {
  max_hp: [100, 180, 300, 460, 700] as const,
  swing_force: [120, 220, 360, 540, 800] as const,
  stun_resist: [90, 160, 270, 420, 650] as const,
  gold_gain: [140, 240, 380, 560, 820] as const,
};

export const META_MAX_HP_PER_LEVEL = 10;
export const META_SWING_FORCE_PER_LEVEL = 0.06;
export const META_STUN_RESIST_PER_LEVEL = 0.08;
export const META_GOLD_GAIN_PER_LEVEL = 0.1;

/** Knight Sword, War Hammer and Long Spear stay free starter weapons. */
export const META_STARTER_WEAPONS: readonly WeaponId[] = [
  'knight_sword',
  'war_hammer',
  'long_spear',
] as const;

export const META_WEAPON_UNLOCK_COSTS: Readonly<Record<WeaponId, number>> = {
  knight_sword: 0,
  war_hammer: 0,
  long_spear: 0,
  frying_pan: 200,
  laser_sword: 350,
  grenade_launcher: 600,
};

export const META_ALL_WEAPONS: readonly WeaponId[] = [
  'knight_sword',
  'war_hammer',
  'long_spear',
  'frying_pan',
  'laser_sword',
  'grenade_launcher',
] as const;

export interface MetaSaveData {
  version: number;
  gold: number;
  statLevels: Record<MetaStatId, number>;
  ownedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
}

function createEmptyLevels(): Record<MetaStatId, number> {
  return {
    max_hp: 0,
    swing_force: 0,
    stun_resist: 0,
    gold_gain: 0,
  };
}

function isWeaponId(value: unknown): value is WeaponId {
  return (
    typeof value === 'string' &&
    (META_ALL_WEAPONS as readonly string[]).includes(value)
  );
}

function clampLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  const level = Math.trunc(value);
  if (level <= 0) {
    return 0;
  }
  return level >= META_STAT_MAX_LEVEL ? META_STAT_MAX_LEVEL : level;
}

function clampGold(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  const gold = Math.trunc(value);
  if (gold <= 0) {
    return 0;
  }
  return gold >= META_MAX_GOLD ? META_MAX_GOLD : gold;
}

export class MetaProgression {
  private goldValue = 0;
  private readonly levels: Record<MetaStatId, number> = createEmptyLevels();
  private readonly owned = new Set<WeaponId>(META_STARTER_WEAPONS);
  private equipped: WeaponId = 'knight_sword';
  /** Rewarded-ad trial: usable for exactly one run, never persisted. */
  private trialWeapon: WeaponId | null = null;
  private dirty = false;

  get gold(): number {
    return this.goldValue;
  }

  get equippedWeapon(): WeaponId {
    return this.equipped;
  }

  get trialWeaponId(): WeaponId | null {
    return this.trialWeapon;
  }

  get hasTrial(): boolean {
    return this.trialWeapon !== null;
  }

  /** True when saving is worthwhile (shop purchase, run reward, equip). */
  get isDirty(): boolean {
    return this.dirty;
  }

  markClean(): void {
    this.dirty = false;
  }

  getStatLevel(id: MetaStatId): number {
    return this.levels[id];
  }

  getStatCost(id: MetaStatId): number | null {
    const level = this.levels[id];
    if (level >= META_STAT_MAX_LEVEL) {
      return null;
    }
    return META_STAT_UPGRADE_COSTS[id][level];
  }

  isStatMaxed(id: MetaStatId): boolean {
    return this.levels[id] >= META_STAT_MAX_LEVEL;
  }

  purchaseStat(id: MetaStatId): boolean {
    const cost = this.getStatCost(id);
    if (cost === null || this.goldValue < cost) {
      return false;
    }
    this.goldValue -= cost;
    this.levels[id] += 1;
    this.dirty = true;
    return true;
  }

  isWeaponOwned(id: WeaponId): boolean {
    return this.owned.has(id);
  }

  getWeaponCost(id: WeaponId): number {
    return META_WEAPON_UNLOCK_COSTS[id];
  }

  unlockWeapon(id: WeaponId): boolean {
    if (this.owned.has(id)) {
      return false;
    }
    const cost = META_WEAPON_UNLOCK_COSTS[id];
    if (cost <= 0 || this.goldValue < cost) {
      return false;
    }
    this.goldValue -= cost;
    this.owned.add(id);
    this.dirty = true;
    return true;
  }

  equipWeapon(id: WeaponId): boolean {
    // Only permanently-owned weapons become the saved default. Trial weapons
    // are one-run only and are selected through getRunWeaponId().
    if (!this.owned.has(id)) {
      return false;
    }
    if (this.equipped === id) {
      return false;
    }
    this.equipped = id;
    this.dirty = true;
    return true;
  }

  /** Rewarded "try before you buy": one run with an unowned weapon. */
  grantTrialWeapon(id: WeaponId): boolean {
    if (this.owned.has(id)) {
      return false;
    }
    this.trialWeapon = id;
    return true;
  }

  isWeaponUsable(id: WeaponId): boolean {
    return this.owned.has(id) || this.trialWeapon === id;
  }

  getUsableWeaponIds(): readonly WeaponId[] {
    if (this.trialWeapon === null) {
      return META_ALL_WEAPONS.filter((id) => this.owned.has(id));
    }
    return META_ALL_WEAPONS.filter(
      (id) => this.owned.has(id) || id === this.trialWeapon,
    );
  }

  /** Weapon the next run starts with (trial overrides the shop loadout). */
  getRunWeaponId(): WeaponId {
    if (this.trialWeapon !== null) {
      return this.trialWeapon;
    }
    return this.equipped;
  }

  /** Called when a run ends or is abandoned: the trial is spent. */
  endRun(): void {
    this.trialWeapon = null;
    // A trial weapon can never stay equipped once the trial is spent.
    if (!this.owned.has(this.equipped)) {
      this.equipped = 'knight_sword';
      this.dirty = true;
    }
  }

  getMaxHpBonus(): number {
    return this.levels.max_hp * META_MAX_HP_PER_LEVEL;
  }

  getMaxHpBonusFraction(): number {
    return (this.levels.max_hp * META_MAX_HP_PER_LEVEL) / PLAYER_MAX_HP;
  }

  getKnockbackMultiplier(): number {
    return 1 + this.levels.swing_force * META_SWING_FORCE_PER_LEVEL;
  }

  getStunResist(): number {
    return this.levels.stun_resist * META_STUN_RESIST_PER_LEVEL;
  }

  getGoldGainMultiplier(): number {
    return 1 + this.levels.gold_gain * META_GOLD_GAIN_PER_LEVEL;
  }

  /** Bank run gold (already includes the in-run XP/Gold upgrade). */
  awardRunGold(runGold: number): number {
    if (!Number.isFinite(runGold) || runGold <= 0) {
      return 0;
    }
    const earned = Math.min(
      META_MAX_GOLD,
      Math.round(runGold * this.getGoldGainMultiplier()),
    );
    this.goldValue = clampGold(this.goldValue + earned);
    if (earned > 0) {
      this.dirty = true;
    }
    return earned;
  }

  toSaveData(): MetaSaveData {
    return {
      version: META_SAVE_VERSION,
      gold: this.goldValue,
      statLevels: { ...this.levels },
      ownedWeapons: Array.from(this.owned),
      equippedWeapon: this.equipped,
    };
  }

  serialize(): string {
    return JSON.stringify(this.toSaveData());
  }

  /**
   * Defensive load: any malformed field falls back to its default instead of
   * throwing. A bad save can never brick the game or wipe gold accidentally.
   */
  load(raw: string | null): void {
    let parsed: unknown = null;
    if (raw !== null) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    const source =
      typeof parsed === 'object' && parsed !== null
        ? (parsed as Record<string, unknown>)
        : {};

    this.goldValue = clampGold(source.gold);

    const statSource =
      typeof source.statLevels === 'object' && source.statLevels !== null
        ? (source.statLevels as Record<string, unknown>)
        : {};
    for (const id of META_STAT_IDS) {
      this.levels[id] = clampLevel(statSource[id]);
    }

    this.owned.clear();
    for (const id of META_STARTER_WEAPONS) {
      this.owned.add(id);
    }
    if (Array.isArray(source.ownedWeapons)) {
      for (const id of source.ownedWeapons) {
        if (isWeaponId(id)) {
          this.owned.add(id);
        }
      }
    }

    const equipped = source.equippedWeapon;
    this.equipped =
      isWeaponId(equipped) && this.owned.has(equipped) ? equipped : 'knight_sword';

    this.trialWeapon = null;
    this.dirty = false;
  }
}
