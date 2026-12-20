/**
 * Headless-проверка прототипа: полный бой без браузера.
 * Проверяет, что интерфейсные вызовы (startBattleWith / actForPlayer) доводят бой до конца,
 * что очки команды не превышают потолок и что ресурсная модель C работает.
 *
 * Запуск: node --experimental-strip-types tools/battle-prototype/smoke.mjs
 */
import { CHARACTERS, RULES } from "../battle-sim-v3/config.ts";
import { prototypeState, startBattleWith, actForPlayer, playerTurn } from "./src/app.ts";

const rarity = "legendary";
let checked = 0;
let wins = 0;
let losses = 0;
let maximumPoints = 0;
let minActions = Infinity;
let maxActions = 0;

for (let battleIndex = 0; battleIndex < 40; battleIndex++) {
  const picked = [];
  const roles = {};
  for (const character of CHARACTERS) {
    if (picked.length >= RULES.teamSize) break;
    if ((roles[character.role] ?? 0) >= RULES.maxPerRole) continue;
    if ((battleIndex + CHARACTERS.indexOf(character)) % 3 !== 0) continue;
    roles[character.role] = (roles[character.role] ?? 0) + 1;
    picked.push(character.id);
  }
  while (picked.length < RULES.teamSize) {
    const candidate = CHARACTERS[(picked.length * 5 + battleIndex) % CHARACTERS.length];
    if (picked.includes(candidate.id)) break;
    if ((roles[candidate.role] ?? 0) >= RULES.maxPerRole) {
      picked.push(...CHARACTERS.filter((c) => !picked.includes(c.id) && (roles[c.role] ?? 0) < RULES.maxPerRole).slice(0, 1).map((c) => c.id));
      break;
    }
    roles[candidate.role] = (roles[candidate.role] ?? 0) + 1;
    picked.push(candidate.id);
  }
  if (picked.length !== RULES.teamSize) continue;

  startBattleWith(picked.map((id) => ({ characterId: id, cardId: `v3:${id}:${rarity}` })));

  let guard = 0;
  while (prototypeState.phase !== "over" && guard++ < 300) {
    const turn = playerTurn();
    if (!turn) break;
    const battle = prototypeState.session.battle;
    maximumPoints = Math.max(maximumPoints, battle.points[0], battle.points[1]);
    const enemies = battle.teams[1].filter((fighter) => fighter.alive);
    const useSpecial = turn.canSpecial && Math.random() < 0.6;
    const ok = actForPlayer(useSpecial, enemies[Math.floor(Math.random() * enemies.length)]?.uid);
    if (!ok && useSpecial) {
      if (!actForPlayer(false, enemies[0]?.uid)) throw new Error("Не удалось выполнить ни способность, ни базовую атаку");
    }
  }
  if (prototypeState.phase !== "over") throw new Error("Бой не завершился за 300 шагов");
  const outcome = prototypeState.session.battle;
  if (outcome.winner === null) throw new Error("У боя нет победителя");
  if (outcome.winner === 0) wins += 1;
  if (outcome.winner === 1) losses += 1;
  minActions = Math.min(minActions, outcome.actions);
  maxActions = Math.max(maxActions, outcome.actions);
  checked += 1;
}

if (checked < 10) throw new Error(`Проверено слишком мало боёв: ${checked}`);
if (maximumPoints > RULES.resource.pointsCap) throw new Error(`Очки превысили потолок: ${maximumPoints}`);

process.stdout.write(
  `Прототип: ${checked} боёв, побед ${wins}, поражений ${losses}, действий ${minActions}–${maxActions}, максимум очков ${maximumPoints}/${RULES.resource.pointsCap}\n`,
);
