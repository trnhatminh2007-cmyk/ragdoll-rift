import './ui/arcade-theme.css';
import { GameSessionController } from './app/GameSessionController';

/**
 * Ragdoll Rift entry point.
 *
 * The match lifecycle lives in `GameSessionController`; the fixed-step loop in
 * `CombatLoop`; the per-frame event buffers in `CombatBuffers`. This file only
 * boots the app.
 */
async function bootstrap(): Promise<void> {
  const mountElement = document.getElementById('app');
  if (mountElement === null) {
    return;
  }
  const session = new GameSessionController(mountElement);
  await session.start();
}

void bootstrap();
