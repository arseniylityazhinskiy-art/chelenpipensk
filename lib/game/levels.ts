// players.xp is a non-negative PostgreSQL integer. Even the next threshold
// above its maximum remains exactly representable in JavaScript.
export function threshold(level: number) {
  if (!Number.isInteger(level) || level < 1 || level > 10000) throw new RangeError("Invalid level");
  return 25 * (level - 1) * (level + 2);
}

export function levelOf(xp: number) {
  if (!Number.isInteger(xp) || xp < 0 || xp > 2147483647) throw new RangeError("Invalid XP");
  let low = 1, high = 10000;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (threshold(mid) <= xp) low = mid;
    else high = mid;
  }
  return low;
}

export function levelPacks(level: number) {
  return level < 2 ? 0 : level % 5 === 0 ? 3 : 1;
}

export function levelInfo(xp: number) {
  const level = levelOf(xp);
  const milestone = level - level % 5;
  const titles = ["Новобранец", "Боец арены", "Ветеран арены", "Мастер арены", "Легенда арены"];
  return {
    level, milestone, title: titles[Math.min(milestone / 5, 4)],
    start: threshold(level), next: threshold(level + 1), reward: levelPacks(level + 1),
  };
}
