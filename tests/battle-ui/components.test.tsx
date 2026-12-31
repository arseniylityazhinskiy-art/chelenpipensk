import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BattleArena } from "@/app/components/battle/battle-arena";
import { BattleResult } from "@/app/components/battle/battle-result";
import { FighterCard } from "@/app/components/battle/fighter-card";
import { TeamPicker } from "@/app/components/battle/team-picker";
import { ability, fighter, finishedView, makeView } from "../battle-client/fixtures";
import type { DeckSnapshot } from "@/lib/battle-client/types";

/**
 * Новый боевой экран показывает утверждённое состояние v1.1: HP, ATK/SPD,
 * ОД, стоимость и КД способности, эффекты, щиты и защиту. Расчётов в
 * компонентах нет — проверяется отрисовка серверных данных.
 */

const deck: DeckSnapshot = {
  count: 6,
  minimumSize: 6,
  maximumSize: 10,
  isReady: true,
  cards: [
    { id: "C005", name: "Пламя", characterId: "anton", characterName: "Антон", rarity: "common", rarityName: "Обычная" },
    { id: "C016", name: "Щит", characterId: "boris", characterName: "Борис", rarity: "common", rarityName: "Обычная" },
    { id: "C006", name: "Яд", characterId: "vera", characterName: "Вера", rarity: "uncommon", rarityName: "Необычная" },
  ],
};

describe("карточка бойца", () => {
  it("показывает HP, текущие ATK/SPD, щит, защиту и эффекты", () => {
    const html = renderToStaticMarkup(
      <FighterCard
        fighter={fighter("0-0", {
          hp: 12,
          maxHp: 24,
          shield: 4,
          defending: true,
          atk: 8,
          spd: 3,
          effects: [{ id: "burn", value: 2, turns: 2 }],
          ability: ability({ remaining: 2, ready: false }),
        })}
        acting
      />,
    );

    for (const [stat, value] of [["HP", "12/24"], ["ATK", "8"], ["SPD", "3"]]) {
      expect(html).toContain(`data-stat="${stat}"`);
      expect(html).toContain(`</svg><b>${value}</b>`);
    }
    expect(html).toContain('aria-label="Атака: 8"');
    expect(html).toContain('aria-label="Скорость: 3"');
    expect(html).toContain("ATK 8");
    expect(html).toContain("SPD 3");
    expect(html).toContain('aria-label="Щит: 4"');
    expect(html).toContain('data-tone="burn"');
    expect(html).toContain("Горение 2 · 2 х.");
    expect(html).toContain("Защита");
    expect(html).toContain("Горение");
    expect(html).toContain("КД способности 2");
    expect(html).toContain("acting");
  });
});

describe("арена", () => {
  it("показывает ОД, очередь и действия со стоимостью", () => {
    const html = renderToStaticMarkup(
      <BattleArena
        view={makeView()}
        busy={false}
        error={null}
        hint={null}
        onMove={() => {}}
        onResign={() => {}}
        onRefresh={() => {}}
      />,
    );

    expect(html).toContain("Раунд 2");
    expect(html).toContain("ОД 2");
    expect(html).toContain("Атака · 1 ОД");
    expect(html).toContain("Защита · 1 ОД");
    expect(html).toContain("Пропустить");
    expect(html).toContain("1 ОД");
    expect(html).toContain("Боец 1-0");
    // Допустимые цели приходят с сервера и рисуются отдельными кнопками.
    expect((html.match(/bt-target/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it("не показывает кнопки хода, если ходит соперник", () => {
    const view = makeView({
      turn: {
        actorUid: "1-0",
        side: 1,
        round: 1,
        od: 2,
        canAttack: true,
        ability: ability(),
        targets: { enemy: ["0-0"], ally: [] },
      },
    });
    const html = renderToStaticMarkup(
      <BattleArena view={view} busy={false} error={null} hint={null} onMove={() => {}} onResign={() => {}} onRefresh={() => {}} />,
    );

    expect(html).toContain("Ход соперника");
    expect(html).toContain("disabled");
  });
});

describe("итог и подготовка состава", () => {
  it("показывает победу и начисленный опыт", () => {
    const html = renderToStaticMarkup(
      <BattleResult view={finishedView()} stats={null} busy={false} onAgain={() => {}} onHub={() => {}} onHome={() => {}} />,
    );

    expect(html).toContain("Победа");
    expect(html).toContain("+30 XP");
    expect(html).toContain("Раундов: 7");
  });

  it("предупреждает о короткой колоде для PvP", () => {
    const html = renderToStaticMarkup(
      <TeamPicker
        title="PvP"
        subtitle="Собери тройку"
        deck={{ ...deck, count: 3 }}
        loading={false}
        error={null}
        selected={[]}
        busy={false}
        actionError={null}
        confirmLabel="Создать вызов"
        deckMinimum={6}
        onToggle={() => {}}
        onConfirm={() => {}}
        onCancel={() => {}}
        onReload={() => {}}
        onOpenDeck={() => {}}
      />,
    );

    expect(html).toContain("минимум 6");
    expect(html).toContain("0/3");
  });
});
