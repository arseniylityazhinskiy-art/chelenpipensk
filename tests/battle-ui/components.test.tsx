import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { FighterCard } from "@/app/components/battle/fighter-card";
import { BattleLog } from "@/app/components/battle/battle-log";
import { BattleResult } from "@/app/components/battle/battle-result";
import { TeamPicker } from "@/app/components/battle/team-picker";
import { WaitingPanel } from "@/app/components/battle/waiting-panel";
import { arenaModel } from "@/lib/battle-client/view-model";
import type { BattleStats, DeckCard, DeckSnapshot } from "@/lib/battle-client/types";
import { finishedView, makeView } from "../battle-client/fixtures";

/**
 * Разметка боевых компонентов.
 *
 * Проверяем то, что игрок реально увидит и нажмёт: подписи, состояния кнопок,
 * доступность (aria) и честные сообщения об отсутствии награды. Логика уже
 * покрыта unit-тестами модулей, здесь — представление.
 */
const fighterModel = arenaModel(makeView()).mine[0]!;

const deckCard = (id: string, name: string, rarity = "rare"): DeckCard => ({
  id,
  name,
  characterId: "anton_mosalev",
  characterName: "Антон Мосалев",
  rarity,
  rarityName: "Редкая",
});

const deck: DeckSnapshot = {
  count: 2,
  minimumSize: 15,
  isReady: false,
  cards: [deckCard("C001", "Панч"), deckCard("C002", "Рефлекс", "epic")],
};

const stats: BattleStats = {
  xp: 130,
  xpToday: 60,
  dailyCap: 300,
  battles: { total: 3, wins: 2, losses: 1, draws: 0, pve: 2, pvp: 1, unfinished: 0 },
};

describe("карточка бойца", () => {
  it("показывает HP, щит, роль и перезарядку", () => {
    const html = renderToStaticMarkup(<FighterCard fighter={{ ...fighterModel, shield: 4, cooldown: 2 }} />);

    expect(html).toContain("20");
    expect(html).toContain("/24");
    expect(html).toContain("🛡 4");
    expect(html).toContain("Перезарядка 2");
    expect(html).toContain("Штурмовик");
    expect(html).toContain('role="progressbar"');
  });

  it("подписывает эффекты и выбывание", () => {
    const html = renderToStaticMarkup(
      <FighterCard
        fighter={{
          ...fighterModel,
          alive: false,
          hp: 0,
          effects: [{ id: "defenseUp", name: "Защита ↑", description: "…", kind: "buff", turns: 2 }],
        }}
      />,
    );

    expect(html).toContain("Выбыл");
    expect(html).toContain("Защита ↑");
    expect(html).toContain("Осталось ходов: 2");
  });

  it("делает цель кнопкой с доступным состоянием", () => {
    const html = renderToStaticMarkup(<FighterCard fighter={fighterModel} targetable chosen onSelect={() => {}} />);

    expect(html).toContain("<button");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Выбрать целью");
  });
});

describe("журнал боя", () => {
  it("показывает записи в обратном порядке и объявляет их скринридеру", () => {
    const html = renderToStaticMarkup(
      <BattleLog
        entries={[
          {
            turnNo: 1,
            round: 1,
            side: 0,
            actorUid: "0-0",
            actorName: "Боец 0-0",
            action: "basic",
            targetUid: "1-0",
            damage: [{ uid: "1-0", hpFrom: 20, hpTo: 13, shieldFrom: 0, shieldTo: 0 }],
            effects: [],
            deaths: [],
          },
          {
            turnNo: 2,
            round: 1,
            side: 1,
            actorUid: "1-0",
            actorName: "Боец 1-0",
            action: "basic",
            targetUid: "0-0",
            damage: [{ uid: "0-0", hpFrom: 20, hpTo: 15, shieldFrom: 0, shieldTo: 0 }],
            effects: [],
            deaths: [],
          },
        ]}
        names={{ "0-0": "Антон", "1-0": "Тимур" }}
      />,
    );

    expect(html).toContain('aria-live="polite"');
    expect(html.indexOf("Боец 1-0")).toBeLessThan(html.indexOf("Боец 0-0"));
    expect(html).toContain("−5 HP");
    expect(html).toContain("→ Тимур");
  });

  it("сообщает, что бой только начался", () => {
    const html = renderToStaticMarkup(<BattleLog entries={[]} names={{}} />);
    expect(html).toContain("первый ход ещё впереди");
  });
});

describe("итог боя", () => {
  it("показывает победу и начисленный опыт", () => {
    const html = renderToStaticMarkup(
      <BattleResult
        view={finishedView()}
        stats={stats}
        busy={false}
        onAgain={() => {}}
        onHub={() => {}}
        onHome={() => {}}
      />,
    );

    expect(html).toContain("ПОБЕДА");
    expect(html).toContain("+30 XP");
    expect(html).toContain("Опыт за сегодня: 60 / 300");
    expect(html).toContain("Ещё бой");
  });

  it("честно объясняет бой без награды", () => {
    const html = renderToStaticMarkup(
      <BattleResult
        view={finishedView({ reward: null })}
        stats={stats}
        busy={false}
        onAgain={() => {}}
        onHub={() => {}}
        onHome={() => {}}
      />,
    );

    expect(html).toContain("Без опыта");
    expect(html).toContain("Дневной лимит 300 XP");
  });
});

describe("выбор состава", () => {
  it("показывает слоты, колоду и блокирует кнопку до готовности", () => {
    const html = renderToStaticMarkup(
      <TeamPicker
        title="PvE · против ИИ"
        subtitle="Собери тройку"
        deck={deck}
        loading={false}
        error={null}
        selected={[]}
        busy={false}
        actionError={null}
        confirmLabel="Начать бой"
        onToggle={() => {}}
        onConfirm={() => {}}
        onCancel={() => {}}
        onReload={() => {}}
        onOpenDeck={() => {}}
      />,
    );

    expect(html).toContain("Свободный слот");
    expect(html).toContain("Панч");
    expect(html).toContain("Редкая");
    expect(html).toContain("Нужно ровно 3 карты");
    expect(html).toContain("disabled");
  });

  it("предлагает собрать колоду, если карт нет", () => {
    const html = renderToStaticMarkup(
      <TeamPicker
        title="PvP"
        subtitle="…"
        deck={{ ...deck, count: 0, cards: [] }}
        loading={false}
        error={null}
        selected={[]}
        busy={false}
        actionError={null}
        confirmLabel="Создать вызов"
        onToggle={() => {}}
        onConfirm={() => {}}
        onCancel={() => {}}
        onReload={() => {}}
        onOpenDeck={() => {}}
      />,
    );

    expect(html).toContain("В колоде пока нет карт");
    expect(html).toContain("Собрать колоду");
  });
});

describe("ожидание соперника", () => {
  it("объясняет, что делать, и даёт отменить вызов", () => {
    const html = renderToStaticMarkup(
      <WaitingPanel
        view={makeView({ status: "waiting", turn: null, teams: { a: makeView().teams.a, b: [] } })}
        busy={false}
        error={null}
        onCancel={() => {}}
        onRefresh={() => {}}
      />,
    );

    expect(html).toContain("Ждём соперника");
    expect(html).toContain("Отменить вызов");
    expect(html).toContain("Скопировать ссылку");
  });
});
