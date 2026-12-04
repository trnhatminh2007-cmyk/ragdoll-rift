export const STRINGS = {
  TITLE: 'Ragdoll Rift',
  CONTROLS_HINT_DESKTOP:
    'WASD / Arrows: Move & Jump  |  Mouse / Drag: Aim & Swing  |  R: Reset',
  CONTROLS_HINT_MOBILE: 'Left Pad: Move  |  Right Pad: Drag & Release to Swing',
  HUD_FPS: 'FPS',
  HUD_WAVE: 'Wave 1 (Prototype)',
  HUD_STRESS_MODE: 'Stress Test (10 Ragdolls)',
  HUD_DUMMIES_KNOCKED: 'Dummies Knocked',
  AUDIO_PROMPT: 'Tap / Click to enable audio',

  // Week 3: Combat HUD, Weapons, Enemies, Supplies & Overlays (EN-only ASCII)
  HUD_HP_LABEL: 'HP:',
  HUD_WAVE_PREFIX: 'Wave ',
  HUD_ENEMIES_LEFT: 'Enemies:',
  HUD_WEAPON_LABEL: 'Weapon:',
  HUD_WAVE_CLEAR: 'Wave Clear!',
  WEAPON_KNIGHT_SWORD: 'Knight Sword',
  WEAPON_WAR_HAMMER: 'War Hammer',
  WEAPON_LONG_SPEAR: 'Long Spear',
  ENEMY_SLIME: 'Slime',
  ENEMY_BAT: 'Bat',
  ENEMY_MUMMY: 'Mummy',
  ENEMY_GOLEM_SMALL: 'Small Golem',
  BOSS_GOLEM: 'Large Golem',
  BOSS_DRAGON: 'Mini Dragon',
  SUPPLY_APPLE: 'Healing Apple',
  SUPPLY_BOMB: 'Shockwave Bomb',
  OVERLAY_VICTORY_TITLE: 'VICTORY!',
  OVERLAY_GAME_OVER_TITLE: 'GAME OVER',
  OVERLAY_WAVE_REACHED: 'Wave Reached',
  OVERLAY_DEFEATED: 'Enemies Defeated',
  OVERLAY_RESTART_HINT: 'Press R to Restart',
  OVERLAY_RESTART_BUTTON: 'Restart',
  CONTROLS_HINT_COMBAT_DESKTOP:
    'WASD / Arrows: Move & Jump  |  Mouse: Aim & Swing  |  1-3: Weapons  |  R: Restart',

  // Week 4: Audio HUD, Wave 10 Stress & Crit Popups (EN-only ASCII)
  HUD_MUTE_ON: 'Audio: OFF [M]',
  HUD_MUTE_OFF: 'Audio: ON [M]',
  HUD_STRESS_WAVE10_MODE: 'Wave 10 Stress (8 Enemies + Boss)',
  CRIT_POPUP_PREFIX: 'CRIT ',
} as const;
