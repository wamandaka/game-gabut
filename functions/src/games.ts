/**
 * Re-export registry reducer permainan untuk Cloud Functions.
 *
 * Logikanya berada di `src/services/gameLifecycle.ts` — satu sumber kebenaran
 * yang juga dipakai klien sebagai fallback saat Cloud Functions tidak tersedia.
 */
export {
  applyGameAction,
  createInitialState,
  normalizeAction,
  redactState,
  type AnyGameState,
  type StartGameInput,
} from '../../src/services/gameLifecycle';
