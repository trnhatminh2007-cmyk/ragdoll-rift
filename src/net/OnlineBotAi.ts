import { BotAi } from '../gameplay/BotAi';

export type { BotDifficulty } from '../gameplay/BotAi';

/**
 * Online quick-match fallback controller. It is the shared duel bot in
 * `src/gameplay/BotAi.ts` with the default `normal` difficulty, kept as the
 * public name the net layer already imports.
 */
export { BotAi as OnlineBotAi };
