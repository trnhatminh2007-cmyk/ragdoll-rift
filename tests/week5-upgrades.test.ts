import { describe, expect, it, vi } from 'vitest';
import {
  DEFENSE_PITY_THRESHOLD,
  DRAFT_CARDS_OFFERED,
  DRAFT_TRIGGER_WAVES,
  MAX_CARD_STACKS,
  MAX_DAMAGE_REDUCTION,
  MAX_REROLLS_PER_DRAFT,
  MAX_UPGRADE_CARDS,
} from '../src/config/constants';
import {
  UPGRADE_CARDS,
  UPGRADE_CARD_BY_ID,
  UpgradeSystem,
  type RewardedRerollPort,
  type UpgradeCardId,
} from '../src/gameplay/UpgradeSystem';

function createSequenceRng(values: readonly number[], fallback = 0.0): () => number {
  let idx = 0;
  return () => {
    const val = idx < values.length ? values[idx] : fallback;
    idx += 1;
    return val;
  };
}

describe('Week 5 Roguelite UpgradeSystem (M1)', () => {
  it('defines exactly 16 upgrade cards (6 Offense, 5 Defense, 5 Utility) with MAX_CARD_STACKS = 3', () => {
    expect(MAX_UPGRADE_CARDS).toBe(16);
    expect(MAX_CARD_STACKS).toBe(3);
    expect(DRAFT_CARDS_OFFERED).toBe(3);
    expect(DEFENSE_PITY_THRESHOLD).toBe(3);
    expect(MAX_REROLLS_PER_DRAFT).toBe(1);
    expect(MAX_DAMAGE_REDUCTION).toBe(0.6);
    expect(DRAFT_TRIGGER_WAVES).toEqual([2, 4, 6, 8]);

    expect(UPGRADE_CARDS).toHaveLength(16);

    const uniqueIds = new Set(UPGRADE_CARDS.map((card) => card.id));
    expect(uniqueIds.size).toBe(16);

    const offenseIds = UPGRADE_CARDS.filter((c) => c.category === 'offense').map((c) => c.id);
    const defenseIds = UPGRADE_CARDS.filter((c) => c.category === 'defense').map((c) => c.id);
    const utilityIds = UPGRADE_CARDS.filter((c) => c.category === 'utility').map((c) => c.id);

    expect(offenseIds).toEqual([
      'giant_weapon',
      'split_strike',
      'crit_lifesteal',
      'chain_lightning',
      'crit_rate',
      'explosive_kills',
    ]);
    expect(defenseIds).toEqual([
      'kinetic_shield',
      'max_hp',
      'hp_regen',
      'damage_reduction',
      'revive',
    ]);
    expect(utilityIds).toEqual([
      'low_gravity',
      'extra_jump',
      'cooldown_reduction',
      'magnet',
      'xp_gold_gain',
    ]);

    for (const card of UPGRADE_CARDS) {
      expect(card.maxStacks).toBe(3);
      expect(UPGRADE_CARD_BY_ID[card.id]).toBe(card);
    }
  });

  it('enforces MAX_CARD_STACKS = 3 cap, excludes maxed cards from drafts, and stops drafting when all 16 cards are maxed', () => {
    const system = new UpgradeSystem({ rng: () => 0 });

    // Max out giant_weapon via drafts (rng = 0 picks index 0 -> giant_weapon until it hits 3 stacks)
    for (let s = 1; s <= MAX_CARD_STACKS; s++) {
      const offered = system.openDraft();
      expect(offered).toHaveLength(3);
      expect(new Set(offered).size).toBe(3);
      expect(offered[0]).toBe('giant_weapon');
      expect(system.isDraftOpen()).toBe(true);

      const picked = system.pickCard(0);
      expect(picked).toBe('giant_weapon');
      expect(system.getStackCount('giant_weapon')).toBe(s);
      expect(system.isDraftOpen()).toBe(false);
    }

    // Once giant_weapon hits 3 stacks, it must never appear in future drafts
    for (let trial = 0; trial < 20; trial++) {
      const offered = system.openDraft();
      expect(offered).not.toContain('giant_weapon');
      // Pick slot 0 to close draft cleanly
      const picked = system.pickCard(0);
      expect(picked).not.toBeNull();
    }

    // Max out all 16 cards (16 * 3 = 48 total stacks)
    const maxCounts: Record<UpgradeCardId, number> = {
      giant_weapon: 3,
      split_strike: 3,
      crit_lifesteal: 3,
      chain_lightning: 3,
      crit_rate: 3,
      explosive_kills: 3,
      kinetic_shield: 3,
      max_hp: 3,
      hp_regen: 3,
      damage_reduction: 3,
      revive: 3,
      low_gravity: 3,
      extra_jump: 3,
      cooldown_reduction: 3,
      magnet: 3,
      xp_gold_gain: 3,
    };
    system.applyStackCounts(maxCounts);
    expect(system.getTotalStacksTaken()).toBe(48);
    expect(system.hasEligibleCards()).toBe(false);

    const exhaustedOffer = system.openDraft();
    expect(exhaustedOffer).toEqual([]);
    expect(system.isDraftOpen()).toBe(false);
    expect(system.canReroll()).toBe(false);
  });

  it('rejects invalid pickCard calls and clamps out-of-range applyStackCounts safely', () => {
    const system = new UpgradeSystem({ rng: () => 0.1 });

    // Closed draft rejects picks
    expect(system.pickCard(0)).toBeNull();

    const offered = system.openDraft();
    expect(offered).toHaveLength(3);
    expect(system.pickCard(-1)).toBeNull();
    expect(system.pickCard(3)).toBeNull();
    expect(system.pickCard(1.5)).toBeNull();
    expect(system.isDraftOpen()).toBe(true);
    expect(system.getTotalStacksTaken()).toBe(0);

    const expectedCard = offered[1];
    expect(system.pickCard(1)).toBe(expectedCard);
    expect(system.isDraftOpen()).toBe(false);

    // Clamp NaN / negative / > 3 stack values cleanly
    system.applyStackCounts({
      damage_reduction: 99,
      crit_rate: -4,
      revive: Number.NaN,
      magnet: 2.9,
    });
    expect(system.getStackCount('damage_reduction')).toBe(3);
    expect(system.getStackCount('crit_rate')).toBe(0);
    expect(system.getStackCount('revive')).toBe(0);
    expect(system.getStackCount('magnet')).toBe(2);
    expect(system.modifiers.damageReduction).toBeCloseTo(0.45, 6);
    expect(system.modifiers.damageReduction).toBeLessThanOrEqual(MAX_DAMAGE_REDUCTION);
  });

  it('computes accurate UpgradeModifiers across 0, 1, 2, and 3 stacks for all 16 cards', () => {
    const system = new UpgradeSystem();

    // Neutral defaults at 0 stacks
    expect(system.modifiers).toEqual({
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
    });

    // Stack 1 expectations
    system.applyStackCounts({
      giant_weapon: 1,
      split_strike: 1,
      crit_lifesteal: 1,
      chain_lightning: 1,
      crit_rate: 1,
      explosive_kills: 1,
      kinetic_shield: 1,
      max_hp: 1,
      hp_regen: 1,
      damage_reduction: 1,
      revive: 1,
      low_gravity: 1,
      extra_jump: 1,
      cooldown_reduction: 1,
      magnet: 1,
      xp_gold_gain: 1,
    });
    expect(system.modifiers.weaponScaleMult).toBeCloseTo(1.45, 6);
    expect(system.modifiers.weaponKnockbackMult).toBeCloseTo(1.45, 6);
    expect(system.modifiers.splitStrikeCount).toBe(1);
    expect(system.modifiers.splitStrikeDmgRatio).toBeCloseTo(0.45, 6);
    expect(system.modifiers.critLifestealRatio).toBeCloseTo(0.15, 6);
    expect(system.modifiers.chainLightningTargets).toBe(1);
    expect(system.modifiers.chainLightningDamage).toBe(10);
    expect(system.modifiers.chainLightningRangeM).toBeCloseTo(4.5, 6);
    expect(system.modifiers.bonusCritChance).toBeCloseTo(0.15, 6);
    expect(system.modifiers.explosiveKillDamage).toBe(18);
    expect(system.modifiers.explosiveKillRadiusM).toBeCloseTo(3.2, 6);
    expect(system.modifiers.explosiveKillImpulse).toBe(16);
    expect(system.modifiers.kineticShieldStacks).toBe(1);
    expect(system.modifiers.kineticShieldCooldownSec).toBeCloseTo(8.0, 6);
    expect(system.modifiers.kineticShieldReflectImpulse).toBe(18);
    expect(system.modifiers.maxHpBonusFraction).toBeCloseTo(0.3, 6);
    expect(system.modifiers.hpRegenPerSec).toBeCloseTo(2.0, 6);
    expect(system.modifiers.damageReduction).toBeCloseTo(0.15, 6);
    expect(system.modifiers.reviveStacks).toBe(1);
    expect(system.modifiers.reviveHpFraction).toBeCloseTo(0.35, 6);
    expect(system.modifiers.gravityScale).toBeCloseTo(0.8, 6);
    expect(system.modifiers.extraJumps).toBe(1);
    expect(system.modifiers.cooldownMult).toBeCloseTo(0.8, 6);
    expect(system.modifiers.swingSpeedMult).toBeCloseTo(1.12, 6);
    expect(system.modifiers.magnetRadiusM).toBeCloseTo(5.5, 6);
    expect(system.modifiers.magnetSpeedMps).toBeCloseTo(6.0, 6);
    expect(system.modifiers.xpGoldMultiplier).toBeCloseTo(1.5, 6);

    // Stack 2 expectations
    system.applyStackCounts({
      giant_weapon: 2,
      split_strike: 2,
      crit_lifesteal: 2,
      chain_lightning: 2,
      crit_rate: 2,
      explosive_kills: 2,
      kinetic_shield: 2,
      max_hp: 2,
      hp_regen: 2,
      damage_reduction: 2,
      revive: 2,
      low_gravity: 2,
      extra_jump: 2,
      cooldown_reduction: 2,
      magnet: 2,
      xp_gold_gain: 2,
    });
    expect(system.modifiers.weaponScaleMult).toBeCloseTo(1.9, 6);
    expect(system.modifiers.weaponKnockbackMult).toBeCloseTo(1.9, 6);
    expect(system.modifiers.splitStrikeCount).toBe(2);
    expect(system.modifiers.splitStrikeDmgRatio).toBeCloseTo(0.6, 6);
    expect(system.modifiers.critLifestealRatio).toBeCloseTo(0.3, 6);
    expect(system.modifiers.chainLightningTargets).toBe(2);
    expect(system.modifiers.chainLightningDamage).toBe(18);
    expect(system.modifiers.chainLightningRangeM).toBeCloseTo(5.5, 6);
    expect(system.modifiers.bonusCritChance).toBeCloseTo(0.3, 6);
    expect(system.modifiers.explosiveKillDamage).toBe(30);
    expect(system.modifiers.explosiveKillRadiusM).toBeCloseTo(4.0, 6);
    expect(system.modifiers.explosiveKillImpulse).toBe(22);
    expect(system.modifiers.kineticShieldStacks).toBe(2);
    expect(system.modifiers.kineticShieldCooldownSec).toBeCloseTo(6.0, 6);
    expect(system.modifiers.kineticShieldReflectImpulse).toBe(24);
    expect(system.modifiers.maxHpBonusFraction).toBeCloseTo(0.6, 6);
    expect(system.modifiers.hpRegenPerSec).toBeCloseTo(4.0, 6);
    expect(system.modifiers.damageReduction).toBeCloseTo(0.3, 6);
    expect(system.modifiers.reviveStacks).toBe(2);
    expect(system.modifiers.reviveHpFraction).toBeCloseTo(0.55, 6);
    expect(system.modifiers.gravityScale).toBeCloseTo(0.65, 6);
    expect(system.modifiers.extraJumps).toBe(2);
    expect(system.modifiers.cooldownMult).toBeCloseTo(0.64, 6);
    expect(system.modifiers.swingSpeedMult).toBeCloseTo(1.24, 6);
    expect(system.modifiers.magnetRadiusM).toBeCloseTo(8.5, 6);
    expect(system.modifiers.magnetSpeedMps).toBeCloseTo(9.0, 6);
    expect(system.modifiers.xpGoldMultiplier).toBeCloseTo(2.0, 6);

    // Stack 3 expectations
    system.applyStackCounts({
      giant_weapon: 3,
      split_strike: 3,
      crit_lifesteal: 3,
      chain_lightning: 3,
      crit_rate: 3,
      explosive_kills: 3,
      kinetic_shield: 3,
      max_hp: 3,
      hp_regen: 3,
      damage_reduction: 3,
      revive: 3,
      low_gravity: 3,
      extra_jump: 3,
      cooldown_reduction: 3,
      magnet: 3,
      xp_gold_gain: 3,
    });
    expect(system.modifiers.weaponScaleMult).toBeCloseTo(2.35, 6);
    expect(system.modifiers.weaponKnockbackMult).toBeCloseTo(2.35, 6);
    expect(system.modifiers.splitStrikeCount).toBe(3);
    expect(system.modifiers.splitStrikeDmgRatio).toBeCloseTo(0.75, 6);
    expect(system.modifiers.critLifestealRatio).toBeCloseTo(0.45, 6);
    expect(system.modifiers.chainLightningTargets).toBe(3);
    expect(system.modifiers.chainLightningDamage).toBe(26);
    expect(system.modifiers.chainLightningRangeM).toBeCloseTo(6.5, 6);
    expect(system.modifiers.bonusCritChance).toBeCloseTo(0.45, 6);
    expect(system.modifiers.explosiveKillDamage).toBe(42);
    expect(system.modifiers.explosiveKillRadiusM).toBeCloseTo(4.8, 6);
    expect(system.modifiers.explosiveKillImpulse).toBe(28);
    expect(system.modifiers.kineticShieldStacks).toBe(3);
    expect(system.modifiers.kineticShieldCooldownSec).toBeCloseTo(4.5, 6);
    expect(system.modifiers.kineticShieldReflectImpulse).toBe(30);
    expect(system.modifiers.maxHpBonusFraction).toBeCloseTo(0.9, 6);
    expect(system.modifiers.hpRegenPerSec).toBeCloseTo(6.0, 6);
    expect(system.modifiers.damageReduction).toBeCloseTo(0.45, 6);
    expect(system.modifiers.damageReduction).toBeLessThanOrEqual(MAX_DAMAGE_REDUCTION);
    expect(system.modifiers.reviveStacks).toBe(3);
    expect(system.modifiers.reviveHpFraction).toBeCloseTo(0.75, 6);
    expect(system.modifiers.gravityScale).toBeCloseTo(0.5, 6);
    expect(system.modifiers.extraJumps).toBe(3);
    expect(system.modifiers.cooldownMult).toBeCloseTo(0.512, 6);
    expect(system.modifiers.swingSpeedMult).toBeCloseTo(1.36, 6);
    expect(system.modifiers.magnetRadiusM).toBeCloseTo(12.0, 6);
    expect(system.modifiers.magnetSpeedMps).toBeCloseTo(12.0, 6);
    expect(system.modifiers.xpGoldMultiplier).toBeCloseTo(2.5, 6);
  });

  it('maintains zero-allocation reference stability for modifiers, offeredCards, and stacks across drafts and reset()', () => {
    const system = new UpgradeSystem({ rng: () => 0 });
    const modifiersRef = system.modifiers;
    const offeredRef = system.getOfferedCards();
    const stacksRef = system.getAllStacks();

    const firstOffer = system.openDraft();
    expect(firstOffer).toBe(offeredRef);
    expect(system.modifiers).toBe(modifiersRef);
    expect(system.getAllStacks()).toBe(stacksRef);

    let rerolled = false;
    system.requestReroll((ok) => {
      rerolled = ok;
    });
    expect(rerolled).toBe(true);
    expect(system.getOfferedCards()).toBe(offeredRef);
    expect(system.modifiers).toBe(modifiersRef);

    const picked = system.pickCard(0);
    expect(picked).not.toBeNull();
    expect(system.modifiers).toBe(modifiersRef);
    expect(system.getOfferedCards()).toBe(offeredRef);
    expect(system.getAllStacks()).toBe(stacksRef);

    system.reset();
    expect(system.modifiers).toBe(modifiersRef);
    expect(system.getOfferedCards()).toBe(offeredRef);
    expect(system.getAllStacks()).toBe(stacksRef);
    expect(system.getTotalStacksTaken()).toBe(0);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(0);
    expect(system.modifiers.weaponScaleMult).toBe(1);
    expect(system.modifiers.gravityScale).toBe(1);
  });

  it('enforces Defense pity rule after 3 consecutive non-Defense drafts and preserves guarantee on reroll without double-counting streak', () => {
    // rng = 0 always selects from the earliest indices (offense cards 0..5) during normal drafts
    const system = new UpgradeSystem({ rng: () => 0 });

    const countDefense = (cards: readonly UpgradeCardId[]): number =>
      cards.filter((id) => UPGRADE_CARD_BY_ID[id].category === 'defense').length;

    // Draft 1: 0 Defense -> streak = 1
    const d1 = system.openDraft();
    expect(countDefense(d1)).toBe(0);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(1);
    // Reroll on Draft 1 with rng=0 still selects offense cards (fresh cards 3..5) -> streak must remain 1, NOT 2
    let d1Rerolled = false;
    system.requestReroll((ok) => {
      d1Rerolled = ok;
    });
    expect(d1Rerolled).toBe(true);
    expect(countDefense(system.getOfferedCards())).toBe(0);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(1);
    system.pickCard(0);

    // Draft 2: 0 Defense -> streak = 2
    const d2 = system.openDraft();
    expect(countDefense(d2)).toBe(0);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(2);
    system.pickCard(0);

    // Draft 3: 0 Defense -> streak = 3
    const d3 = system.openDraft();
    expect(countDefense(d3)).toBe(0);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(3);
    system.pickCard(0);

    // Draft 4: Pity triggers -> must guarantee >= 1 Defense card and reset streak to 0
    const d4 = system.openDraft();
    expect(countDefense(d4)).toBeGreaterThanOrEqual(1);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(0);

    // Reroll on Draft 4: pity guarantee MUST persist in the rerolled offer and streak stays 0
    const beforeReroll = [...d4];
    let d4Rerolled = false;
    system.requestReroll((ok) => {
      d4Rerolled = ok;
    });
    expect(d4Rerolled).toBe(true);
    const afterReroll = system.getOfferedCards();
    expect(afterReroll).toHaveLength(3);
    expect(afterReroll).not.toEqual(beforeReroll);
    expect(countDefense(afterReroll)).toBeGreaterThanOrEqual(1);
    expect(system.getConsecutiveNoDefenseDrafts()).toBe(0);
    system.pickCard(0);
  });

  it('handles Rewarded Reroll cap (max 1 per draft), fresh-card preference, and RewardedRerollPort granted/denied/stale callbacks', () => {
    // 1. Default immediate grant port
    const immediateSystem = new UpgradeSystem({ rng: createSequenceRng([0, 0, 0, 0.5], 0.2) });
    expect(immediateSystem.canReroll()).toBe(false);
    expect(immediateSystem.getRerollsRemaining()).toBe(0);

    const initialOffer = [...immediateSystem.openDraft()];
    expect(immediateSystem.canReroll()).toBe(true);
    expect(immediateSystem.getRerollsRemaining()).toBe(1);

    let firstCallback: boolean | undefined;
    immediateSystem.requestReroll((ok) => {
      firstCallback = ok;
    });
    expect(firstCallback).toBe(true);
    expect(immediateSystem.canReroll()).toBe(false);
    expect(immediateSystem.getRerollsRemaining()).toBe(0);

    const rerolledOffer = [...immediateSystem.getOfferedCards()];
    expect(rerolledOffer).toHaveLength(3);
    expect(new Set(rerolledOffer).size).toBe(3);
    // With > 6 eligible cards, reroll produces completely fresh cards
    for (const cardId of rerolledOffer) {
      expect(initialOffer).not.toContain(cardId);
    }

    // Second reroll in the same draft must be rejected
    let secondCallback: boolean | undefined;
    immediateSystem.requestReroll((ok) => {
      secondCallback = ok;
    });
    expect(secondCallback).toBe(false);
    expect(immediateSystem.getOfferedCards()).toEqual(rerolledOffer);

    // 2. Denied RewardedRerollPort keeps original cards and preserves reroll availability
    const deniedPort: RewardedRerollPort = {
      requestRewardedReroll: vi.fn((_onGranted, onDenied) => {
        onDenied?.();
      }),
    };
    const deniedSystem = new UpgradeSystem({ rng: () => 0, rerollPort: deniedPort });
    const deniedInitial = [...deniedSystem.openDraft()];
    let deniedResult: boolean | undefined;
    deniedSystem.requestReroll((ok) => {
      deniedResult = ok;
    });
    expect(deniedResult).toBe(false);
    expect(deniedPort.requestRewardedReroll).toHaveBeenCalledTimes(1);
    expect(deniedSystem.getOfferedCards()).toEqual(deniedInitial);
    expect(deniedSystem.canReroll()).toBe(true);
    expect(deniedSystem.getRerollsRemaining()).toBe(1);

    // 3. Deferred port whose grant arrives AFTER player already picked a card ignores stale callback
    let pendingGrant: (() => void) | null = null;
    const deferredPort: RewardedRerollPort = {
      requestRewardedReroll(onGranted) {
        pendingGrant = onGranted;
      },
    };
    const deferredSystem = new UpgradeSystem({ rng: () => 0, rerollPort: deferredPort });
    deferredSystem.openDraft();
    let deferredResult: boolean | undefined;
    deferredSystem.requestReroll((ok) => {
      deferredResult = ok;
    });
    expect(pendingGrant).not.toBeNull();
    // Pick card before async ad grant resolves
    expect(deferredSystem.pickCard(0)).not.toBeNull();
    expect(deferredSystem.isDraftOpen()).toBe(false);

    // Resolve stale grant -> must report false and leave draft closed
    pendingGrant!();
    expect(deferredResult).toBe(false);
    expect(deferredSystem.isDraftOpen()).toBe(false);
    expect(deferredSystem.getOfferedCards()).toEqual([]);
  });
});
