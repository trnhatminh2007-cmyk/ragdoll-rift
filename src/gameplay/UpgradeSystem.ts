import {
  CHAIN_LIGHTNING_DAMAGE_BY_STACK,
  CHAIN_LIGHTNING_RANGE_BY_STACK,
  CHAIN_LIGHTNING_TARGETS_BY_STACK,
  COOLDOWN_MULT_BY_STACK,
  CRIT_LIFESTEAL_RATIO_BY_STACK,
  CRIT_RATE_BONUS_BY_STACK,
  DAMAGE_REDUCTION_BY_STACK,
  DEFENSE_PITY_THRESHOLD,
  DRAFT_CARDS_OFFERED,
  EXPLOSIVE_KILL_DAMAGE_BY_STACK,
  EXPLOSIVE_KILL_IMPULSE_BY_STACK,
  EXPLOSIVE_KILL_RADIUS_BY_STACK,
  GIANT_WEAPON_SCALE_MULT_BY_STACK,
  HP_REGEN_PER_SEC_BY_STACK,
  KINETIC_SHIELD_COOLDOWN_BY_STACK,
  KINETIC_SHIELD_REFLECT_IMPULSE_BY_STACK,
  LOW_GRAVITY_SCALE_BY_STACK,
  MAGNET_RADIUS_BY_STACK,
  MAGNET_SPEED_BY_STACK,
  MAX_CARD_STACKS,
  MAX_DAMAGE_REDUCTION,
  MAX_HP_BONUS_FRACTION_BY_STACK,
  MAX_REROLLS_PER_DRAFT,
  MAX_UPGRADE_CARDS,
  REVIVE_HP_FRACTION_BY_STACK,
  SPLIT_STRIKE_DMG_RATIO_BY_STACK,
  SWING_SPEED_MULT_BY_STACK,
  XP_GOLD_MULT_BY_STACK,
} from '../config/constants';

export type UpgradeCategory = 'offense' | 'defense' | 'utility';

export type UpgradeCardId =
  // Offense (6)
  | 'giant_weapon'
  | 'split_strike'
  | 'crit_lifesteal'
  | 'chain_lightning'
  | 'crit_rate'
  | 'explosive_kills'
  // Defense (5)
  | 'kinetic_shield'
  | 'max_hp'
  | 'hp_regen'
  | 'damage_reduction'
  | 'revive'
  // Utility (5)
  | 'low_gravity'
  | 'extra_jump'
  | 'cooldown_reduction'
  | 'magnet'
  | 'xp_gold_gain';

export interface UpgradeCardDefinition {
  readonly id: UpgradeCardId;
  readonly category: UpgradeCategory;
  readonly maxStacks: number;
}

export const UPGRADE_CARDS: readonly UpgradeCardDefinition[] = [
  // Offense (6)
  { id: 'giant_weapon', category: 'offense', maxStacks: MAX_CARD_STACKS },
  { id: 'split_strike', category: 'offense', maxStacks: MAX_CARD_STACKS },
  { id: 'crit_lifesteal', category: 'offense', maxStacks: MAX_CARD_STACKS },
  { id: 'chain_lightning', category: 'offense', maxStacks: MAX_CARD_STACKS },
  { id: 'crit_rate', category: 'offense', maxStacks: MAX_CARD_STACKS },
  { id: 'explosive_kills', category: 'offense', maxStacks: MAX_CARD_STACKS },
  // Defense (5)
  { id: 'kinetic_shield', category: 'defense', maxStacks: MAX_CARD_STACKS },
  { id: 'max_hp', category: 'defense', maxStacks: MAX_CARD_STACKS },
  { id: 'hp_regen', category: 'defense', maxStacks: MAX_CARD_STACKS },
  { id: 'damage_reduction', category: 'defense', maxStacks: MAX_CARD_STACKS },
  { id: 'revive', category: 'defense', maxStacks: MAX_CARD_STACKS },
  // Utility (5)
  { id: 'low_gravity', category: 'utility', maxStacks: MAX_CARD_STACKS },
  { id: 'extra_jump', category: 'utility', maxStacks: MAX_CARD_STACKS },
  { id: 'cooldown_reduction', category: 'utility', maxStacks: MAX_CARD_STACKS },
  { id: 'magnet', category: 'utility', maxStacks: MAX_CARD_STACKS },
  { id: 'xp_gold_gain', category: 'utility', maxStacks: MAX_CARD_STACKS },
] as const;

export const UPGRADE_CARD_BY_ID: Readonly<Record<UpgradeCardId, UpgradeCardDefinition>> = {
  giant_weapon: UPGRADE_CARDS[0],
  split_strike: UPGRADE_CARDS[1],
  crit_lifesteal: UPGRADE_CARDS[2],
  chain_lightning: UPGRADE_CARDS[3],
  crit_rate: UPGRADE_CARDS[4],
  explosive_kills: UPGRADE_CARDS[5],
  kinetic_shield: UPGRADE_CARDS[6],
  max_hp: UPGRADE_CARDS[7],
  hp_regen: UPGRADE_CARDS[8],
  damage_reduction: UPGRADE_CARDS[9],
  revive: UPGRADE_CARDS[10],
  low_gravity: UPGRADE_CARDS[11],
  extra_jump: UPGRADE_CARDS[12],
  cooldown_reduction: UPGRADE_CARDS[13],
  magnet: UPGRADE_CARDS[14],
  xp_gold_gain: UPGRADE_CARDS[15],
};

export interface UpgradeModifiers {
  weaponScaleMult: number;
  weaponKnockbackMult: number;
  splitStrikeCount: number;
  splitStrikeDmgRatio: number;
  critLifestealRatio: number;
  chainLightningTargets: number;
  chainLightningDamage: number;
  chainLightningRangeM: number;
  bonusCritChance: number;
  explosiveKillDamage: number;
  explosiveKillRadiusM: number;
  explosiveKillImpulse: number;
  kineticShieldStacks: number;
  kineticShieldCooldownSec: number;
  kineticShieldReflectImpulse: number;
  maxHpBonusFraction: number;
  hpRegenPerSec: number;
  damageReduction: number;
  reviveStacks: number;
  reviveHpFraction: number;
  gravityScale: number;
  extraJumps: number;
  cooldownMult: number;
  swingSpeedMult: number;
  magnetRadiusM: number;
  magnetSpeedMps: number;
  xpGoldMultiplier: number;
}

export interface RewardedRerollPort {
  requestRewardedReroll(onGranted: () => void, onDenied?: () => void): void;
}

export interface UpgradeSystemOptions {
  rng?: () => number;
  rerollPort?: RewardedRerollPort;
}

const DEFAULT_REWARDED_REROLL_PORT: RewardedRerollPort = {
  requestRewardedReroll(onGranted: () => void): void {
    onGranted();
  },
};

function createDefaultModifiers(): UpgradeModifiers {
  return {
    weaponScaleMult: 1,
    weaponKnockbackMult: 1,
    splitStrikeCount: 0,
    splitStrikeDmgRatio: 0,
    critLifestealRatio: 0,
    chainLightningTargets: 0,
    chainLightningDamage: 0,
    chainLightningRangeM: 0,
    bonusCritChance: 0,
    explosiveKillDamage: 0,
    explosiveKillRadiusM: 0,
    explosiveKillImpulse: 0,
    kineticShieldStacks: 0,
    kineticShieldCooldownSec: 0,
    kineticShieldReflectImpulse: 0,
    maxHpBonusFraction: 0,
    hpRegenPerSec: 0,
    damageReduction: 0,
    reviveStacks: 0,
    reviveHpFraction: 0,
    gravityScale: 1,
    extraJumps: 0,
    cooldownMult: 1,
    swingSpeedMult: 1,
    magnetRadiusM: 0,
    magnetSpeedMps: 0,
    xpGoldMultiplier: 1,
  };
}

function createZeroStacks(): Record<UpgradeCardId, number> {
  return {
    giant_weapon: 0,
    split_strike: 0,
    crit_lifesteal: 0,
    chain_lightning: 0,
    crit_rate: 0,
    explosive_kills: 0,
    kinetic_shield: 0,
    max_hp: 0,
    hp_regen: 0,
    damage_reduction: 0,
    revive: 0,
    low_gravity: 0,
    extra_jump: 0,
    cooldown_reduction: 0,
    magnet: 0,
    xp_gold_gain: 0,
  };
}

function clampStack(value: number, maxStacks: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const truncated = Math.trunc(value);
  if (truncated < 0) {
    return 0;
  }
  return truncated > maxStacks ? maxStacks : truncated;
}

export class UpgradeSystem {
  private readonly _rng: () => number;
  private readonly _rerollPort: RewardedRerollPort;
  private readonly _stacks: Record<UpgradeCardId, number> = createZeroStacks();
  private readonly _modifiers: UpgradeModifiers = createDefaultModifiers();
  private readonly _offeredCards: UpgradeCardId[] = [];

  // Pre-allocated scratch buffers for zero-allocation drafts & rerolls
  private readonly _eligibleIds: UpgradeCardId[] = [];
  private readonly _eligibleDefenseIds: UpgradeCardId[] = [];
  private readonly _prevOfferedIds: UpgradeCardId[] = [];
  private readonly _freshIds: UpgradeCardId[] = [];
  private readonly _freshDefenseIds: UpgradeCardId[] = [];
  private readonly _remainingPoolIds: UpgradeCardId[] = [];
  private readonly _repeatPoolIds: UpgradeCardId[] = [];

  private _totalStacksTaken = 0;
  private _consecutiveNoDefenseDrafts = 0;
  private _streakBeforeThisDraft = 0;
  private _draftOpen = false;
  private _rerollsUsedThisDraft = 0;
  private _pityEnforcedThisDraft = false;
  private _draftSessionId = 0;

  constructor(options: UpgradeSystemOptions = {}) {
    if (UPGRADE_CARDS.length !== MAX_UPGRADE_CARDS) {
      throw new Error(
        `UPGRADE_CARDS must define exactly ${MAX_UPGRADE_CARDS} cards.`,
      );
    }
    this._rng = options.rng ?? Math.random;
    this._rerollPort = options.rerollPort ?? DEFAULT_REWARDED_REROLL_PORT;
    this.recomputeModifiers();
  }

  get modifiers(): Readonly<UpgradeModifiers> {
    return this._modifiers;
  }

  getStackCount(id: UpgradeCardId): number {
    return this._stacks[id];
  }

  getAllStacks(): Readonly<Record<UpgradeCardId, number>> {
    return this._stacks;
  }

  getTotalStacksTaken(): number {
    return this._totalStacksTaken;
  }

  getConsecutiveNoDefenseDrafts(): number {
    return this._consecutiveNoDefenseDrafts;
  }

  isDraftOpen(): boolean {
    return this._draftOpen;
  }

  getOfferedCards(): readonly UpgradeCardId[] {
    return this._offeredCards;
  }

  hasEligibleCards(): boolean {
    for (let i = 0; i < UPGRADE_CARDS.length; i++) {
      const def = UPGRADE_CARDS[i];
      if (this._stacks[def.id] < def.maxStacks) {
        return true;
      }
    }
    return false;
  }

  canReroll(): boolean {
    return (
      this._draftOpen &&
      this._rerollsUsedThisDraft < MAX_REROLLS_PER_DRAFT &&
      this.hasEligibleCards()
    );
  }

  getRerollsRemaining(): number {
    if (!this._draftOpen) {
      return 0;
    }
    const remaining = MAX_REROLLS_PER_DRAFT - this._rerollsUsedThisDraft;
    return remaining > 0 ? remaining : 0;
  }

  openDraft(): readonly UpgradeCardId[] {
    this._draftSessionId += 1;
    this._rerollsUsedThisDraft = 0;
    this._pityEnforcedThisDraft = false;
    this._streakBeforeThisDraft = this._consecutiveNoDefenseDrafts;
    this._offeredCards.length = 0;

    this.collectEligibleCards();
    if (this._eligibleIds.length === 0) {
      this._draftOpen = false;
      return this._offeredCards;
    }

    this._draftOpen = true;
    const targetCount = Math.min(DRAFT_CARDS_OFFERED, this._eligibleIds.length);
    const pityRequired =
      this._streakBeforeThisDraft >= DEFENSE_PITY_THRESHOLD &&
      this._eligibleDefenseIds.length > 0;

    if (pityRequired) {
      this._pityEnforcedThisDraft = true;
      const defIdx = this.pickRandomIndex(this._eligibleDefenseIds.length);
      const guaranteedDefenseId = this._eligibleDefenseIds[defIdx];
      this._offeredCards.push(guaranteedDefenseId);

      this._remainingPoolIds.length = 0;
      for (let i = 0; i < this._eligibleIds.length; i++) {
        const id = this._eligibleIds[i];
        if (id !== guaranteedDefenseId) {
          this._remainingPoolIds.push(id);
        }
      }
      this.sampleDistinctIntoOffered(this._remainingPoolIds, targetCount - 1);
      this.shuffleOfferedCards();
    } else {
      this.sampleDistinctIntoOffered(this._eligibleIds, targetCount);
    }

    this.updateNoDefenseStreakForCurrentOffer();
    return this._offeredCards;
  }

  requestReroll(onComplete?: (rerolled: boolean) => void): void {
    if (!this.canReroll()) {
      onComplete?.(false);
      return;
    }

    const sessionId = this._draftSessionId;
    this._rerollPort.requestRewardedReroll(
      () => {
        if (
          sessionId !== this._draftSessionId ||
          !this._draftOpen ||
          this._rerollsUsedThisDraft >= MAX_REROLLS_PER_DRAFT
        ) {
          onComplete?.(false);
          return;
        }

        this.collectEligibleCards();
        if (this._eligibleIds.length === 0) {
          onComplete?.(false);
          return;
        }

        this._rerollsUsedThisDraft += 1;
        this.performRerollSelection();
        this.updateNoDefenseStreakForCurrentOffer();
        onComplete?.(true);
      },
      () => {
        onComplete?.(false);
      },
    );
  }

  pickCard(slotIndex: number): UpgradeCardId | null {
    if (!this._draftOpen) {
      return null;
    }
    if (
      !Number.isInteger(slotIndex) ||
      slotIndex < 0 ||
      slotIndex >= this._offeredCards.length
    ) {
      return null;
    }

    const cardId = this._offeredCards[slotIndex];
    const def = UPGRADE_CARD_BY_ID[cardId];
    if (this._stacks[cardId] >= def.maxStacks) {
      return null;
    }

    this._stacks[cardId] += 1;
    this._totalStacksTaken += 1;
    this._draftOpen = false;
    this._offeredCards.length = 0;
    this._draftSessionId += 1;
    this.recomputeModifiers();
    return cardId;
  }

  applyStackCounts(counts: Partial<Record<UpgradeCardId, number>>): void {
    let total = 0;
    for (let i = 0; i < UPGRADE_CARDS.length; i++) {
      const def = UPGRADE_CARDS[i];
      const raw = counts[def.id];
      const clamped = raw === undefined ? 0 : clampStack(raw, def.maxStacks);
      this._stacks[def.id] = clamped;
      total += clamped;
    }
    this._totalStacksTaken = total;
    this.recomputeModifiers();
  }

  reset(): void {
    for (let i = 0; i < UPGRADE_CARDS.length; i++) {
      this._stacks[UPGRADE_CARDS[i].id] = 0;
    }
    this._totalStacksTaken = 0;
    this._consecutiveNoDefenseDrafts = 0;
    this._streakBeforeThisDraft = 0;
    this._draftOpen = false;
    this._rerollsUsedThisDraft = 0;
    this._pityEnforcedThisDraft = false;
    this._offeredCards.length = 0;
    this._draftSessionId += 1;
    this.recomputeModifiers();
  }

  private recomputeModifiers(): void {
    const m = this._modifiers;
    const s = this._stacks;

    // Offense (6)
    const giantStacks = s.giant_weapon;
    const giantMult = GIANT_WEAPON_SCALE_MULT_BY_STACK[giantStacks];
    m.weaponScaleMult = giantMult;
    m.weaponKnockbackMult = giantMult;

    const splitStacks = s.split_strike;
    m.splitStrikeCount = splitStacks;
    m.splitStrikeDmgRatio = SPLIT_STRIKE_DMG_RATIO_BY_STACK[splitStacks];

    m.critLifestealRatio = CRIT_LIFESTEAL_RATIO_BY_STACK[s.crit_lifesteal];

    const lightningStacks = s.chain_lightning;
    m.chainLightningTargets = CHAIN_LIGHTNING_TARGETS_BY_STACK[lightningStacks];
    m.chainLightningDamage = CHAIN_LIGHTNING_DAMAGE_BY_STACK[lightningStacks];
    m.chainLightningRangeM = CHAIN_LIGHTNING_RANGE_BY_STACK[lightningStacks];

    m.bonusCritChance = CRIT_RATE_BONUS_BY_STACK[s.crit_rate];

    const explosiveStacks = s.explosive_kills;
    m.explosiveKillDamage = EXPLOSIVE_KILL_DAMAGE_BY_STACK[explosiveStacks];
    m.explosiveKillRadiusM = EXPLOSIVE_KILL_RADIUS_BY_STACK[explosiveStacks];
    m.explosiveKillImpulse = EXPLOSIVE_KILL_IMPULSE_BY_STACK[explosiveStacks];

    // Defense (5)
    const shieldStacks = s.kinetic_shield;
    m.kineticShieldStacks = shieldStacks;
    m.kineticShieldCooldownSec = KINETIC_SHIELD_COOLDOWN_BY_STACK[shieldStacks];
    m.kineticShieldReflectImpulse =
      KINETIC_SHIELD_REFLECT_IMPULSE_BY_STACK[shieldStacks];

    m.maxHpBonusFraction = MAX_HP_BONUS_FRACTION_BY_STACK[s.max_hp];
    m.hpRegenPerSec = HP_REGEN_PER_SEC_BY_STACK[s.hp_regen];
    m.damageReduction = Math.min(
      MAX_DAMAGE_REDUCTION,
      DAMAGE_REDUCTION_BY_STACK[s.damage_reduction],
    );

    const reviveStacks = s.revive;
    m.reviveStacks = reviveStacks;
    m.reviveHpFraction = REVIVE_HP_FRACTION_BY_STACK[reviveStacks];

    // Utility (5)
    m.gravityScale = LOW_GRAVITY_SCALE_BY_STACK[s.low_gravity];
    m.extraJumps = s.extra_jump;

    const cdrStacks = s.cooldown_reduction;
    m.cooldownMult = COOLDOWN_MULT_BY_STACK[cdrStacks];
    m.swingSpeedMult = SWING_SPEED_MULT_BY_STACK[cdrStacks];

    const magnetStacks = s.magnet;
    m.magnetRadiusM = MAGNET_RADIUS_BY_STACK[magnetStacks];
    m.magnetSpeedMps = MAGNET_SPEED_BY_STACK[magnetStacks];

    m.xpGoldMultiplier = XP_GOLD_MULT_BY_STACK[s.xp_gold_gain];
  }

  private collectEligibleCards(): void {
    this._eligibleIds.length = 0;
    this._eligibleDefenseIds.length = 0;

    for (let i = 0; i < UPGRADE_CARDS.length; i++) {
      const def = UPGRADE_CARDS[i];
      if (this._stacks[def.id] < def.maxStacks) {
        this._eligibleIds.push(def.id);
        if (def.category === 'defense') {
          this._eligibleDefenseIds.push(def.id);
        }
      }
    }
  }

  private performRerollSelection(): void {
    this._prevOfferedIds.length = 0;
    for (let i = 0; i < this._offeredCards.length; i++) {
      this._prevOfferedIds.push(this._offeredCards[i]);
    }
    this._offeredCards.length = 0;

    const targetCount = Math.min(DRAFT_CARDS_OFFERED, this._eligibleIds.length);
    const pityRequired =
      this._pityEnforcedThisDraft ||
      (this._streakBeforeThisDraft >= DEFENSE_PITY_THRESHOLD &&
        this._eligibleDefenseIds.length > 0);

    this._freshIds.length = 0;
    this._freshDefenseIds.length = 0;
    this._repeatPoolIds.length = 0;

    for (let i = 0; i < this._eligibleIds.length; i++) {
      const id = this._eligibleIds[i];
      if (this.arrayContains(this._prevOfferedIds, id)) {
        this._repeatPoolIds.push(id);
      } else {
        this._freshIds.push(id);
        if (UPGRADE_CARD_BY_ID[id].category === 'defense') {
          this._freshDefenseIds.push(id);
        }
      }
    }

    if (pityRequired) {
      let guaranteedDefenseId: UpgradeCardId;
      if (this._freshDefenseIds.length > 0) {
        const idx = this.pickRandomIndex(this._freshDefenseIds.length);
        guaranteedDefenseId = this._freshDefenseIds[idx];
      } else {
        const idx = this.pickRandomIndex(this._eligibleDefenseIds.length);
        guaranteedDefenseId = this._eligibleDefenseIds[idx];
      }
      this._offeredCards.push(guaranteedDefenseId);

      this._remainingPoolIds.length = 0;
      for (let i = 0; i < this._freshIds.length; i++) {
        const id = this._freshIds[i];
        if (id !== guaranteedDefenseId) {
          this._remainingPoolIds.push(id);
        }
      }
      const needFromFresh = Math.min(
        targetCount - this._offeredCards.length,
        this._remainingPoolIds.length,
      );
      this.sampleDistinctIntoOffered(this._remainingPoolIds, needFromFresh);

      if (this._offeredCards.length < targetCount) {
        this._remainingPoolIds.length = 0;
        for (let i = 0; i < this._repeatPoolIds.length; i++) {
          const id = this._repeatPoolIds[i];
          if (id !== guaranteedDefenseId) {
            this._remainingPoolIds.push(id);
          }
        }
        this.sampleDistinctIntoOffered(
          this._remainingPoolIds,
          targetCount - this._offeredCards.length,
        );
      }

      this.shuffleOfferedCards();
      return;
    }

    const fromFresh = Math.min(targetCount, this._freshIds.length);
    this.sampleDistinctIntoOffered(this._freshIds, fromFresh);

    if (this._offeredCards.length < targetCount) {
      this.sampleDistinctIntoOffered(
        this._repeatPoolIds,
        targetCount - this._offeredCards.length,
      );
    }

    this.shuffleOfferedCards();
  }

  private updateNoDefenseStreakForCurrentOffer(): void {
    let hasDefense = false;
    for (let i = 0; i < this._offeredCards.length; i++) {
      if (UPGRADE_CARD_BY_ID[this._offeredCards[i]].category === 'defense') {
        hasDefense = true;
        break;
      }
    }
    this._consecutiveNoDefenseDrafts = hasDefense
      ? 0
      : this._streakBeforeThisDraft + 1;
  }

  private sampleDistinctIntoOffered(
    pool: UpgradeCardId[],
    count: number,
  ): void {
    const drawCount = Math.min(count, pool.length);
    for (let i = 0; i < drawCount; i++) {
      const j = i + this.pickRandomIndex(pool.length - i);
      const picked = pool[j];
      pool[j] = pool[i];
      pool[i] = picked;
      this._offeredCards.push(picked);
    }
  }

  private shuffleOfferedCards(): void {
    for (let i = this._offeredCards.length - 1; i > 0; i--) {
      const j = this.pickRandomIndex(i + 1);
      const tmp = this._offeredCards[i];
      this._offeredCards[i] = this._offeredCards[j];
      this._offeredCards[j] = tmp;
    }
  }

  private arrayContains(
    arr: readonly UpgradeCardId[],
    target: UpgradeCardId,
  ): boolean {
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] === target) {
        return true;
      }
    }
    return false;
  }

  private pickRandomIndex(length: number): number {
    if (length <= 1) {
      return 0;
    }
    const raw = this._rng();
    const clamped = !Number.isFinite(raw)
      ? 0
      : raw < 0
        ? 0
        : raw >= 1
          ? 0.999999
          : raw;
    return Math.floor(clamped * length);
  }
}
