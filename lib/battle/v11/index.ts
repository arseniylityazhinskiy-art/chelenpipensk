/**
 * Публичная точка входа боевой системы v1.1.
 *
 * Движок чистый: состояние боя — обычный объект (BattleState), действия
 * применяются функцией applyAction. Сервис, API и интерфейс работают только
 * через этот модуль; конфигурация v3 сюда не подключается.
 */
export * from "./types";
export { CARDS_V11, CARD_V11_BY_ID } from "./cards";
export {
  OD_PER_TURN,
  MAX_ROUNDS,
  DEFENSE_REDUCTION,
  EFFECT_TURNS,
  POISON_MAX_STACKS,
  TEAM_SIZE,
  MAX_VERSIONS_PER_CHARACTER,
  BattleRuleError,
  createBattle,
  applyAction,
  effectiveAtk,
  effectiveSpd,
  cardOf,
  aliveFighters,
  allFighters,
  fighterByUid,
  activeFighter,
  abilityState,
  abilityReady,
  abilityTargetKind,
  canAttack,
  legalTargets,
  summary,
} from "./engine";
export type { BattleRuleCode, CreateBattleInput, HitResult } from "./engine";
export { chooseAiAction, playAiTurn } from "./ai";
export { replayBattle } from "./session";
export type { ReplayInput, ReplayResult, StoredAction } from "./session";
