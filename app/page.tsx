"use client";

import { CardFace } from "@/app/components/card-face";

import { useEffect, useMemo, useRef, useState } from "react";
import { initialCharacters, rarities, cards } from "@/lib/characters";
import { TelegramAuthPanel } from "@/app/components/telegram-auth-panel";
import { CardRarityLabel, getRarityColor } from "@/app/components/card-rarity-label";
import { BattlePanel } from "@/app/components/battle/battle-panel";
import { ProfileBattles } from "@/app/components/battle/profile-battles";
import { useTelegramAuth } from "@/app/components/telegram-auth-provider";
import { GameHeader, GameHome, GameNavigation, type Screen } from "@/app/components/game-menu";

type GameSnapshot = {
  packCount: number;
  collection: { totalCards: number; uniqueCards: number; progress: number; cards: (typeof cards[number] & { quantity: number })[] };
};
type DeckSnapshot = {
  deckId: string;
  catalogVersion: string;
  count: number;
  minimumSize: number;
  isReady: boolean;
  cards: ((typeof cards[number]) & { position: number; ownedQuantity: number })[];
  collection: ((typeof cards[number]) & { quantity: number })[];
};
const EMPTY_OWNED_CARDS: GameSnapshot["collection"]["cards"] = [];

const rarityColors: Record<string, string> = {
  "Обычная": "#A5ABB8",
  "Необычная": "#55B985",
  "Редкая": "#438FE8",
  "Эпическая": "#B65CEB",
  "Легендарная": "#E5B33D",
};

const styles = `
:root { color-scheme: dark; }
* { box-sizing: border-box; }
.game { min-height:100vh; background:#111522; color:#f5f6fb; font-family:Inter,Arial,sans-serif; padding:24px 18px 100px; }
.wrap { max-width:1100px; margin:0 auto; }
.muted { color:#aab2c5; }
.section-head { display:flex;justify-content:space-between;align-items:end;gap:12px;margin:28px 0 14px; }
.kicker { color:#aab2c5;font-size:10px;letter-spacing:.18em;text-transform:uppercase; }
h2 { font-size:23px;margin:6px 0 0; }
.panel { background:#1b2132;border:1px solid #353b50;border-radius:18px;padding:20px;margin-top:18px; }
.panel-head { display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap; }
.btn { border:1px solid #515970;background:#252b40;color:#f5f6fb;border-radius:11px;padding:10px 14px;cursor:pointer;font-weight:650; }
.btn:hover { border-color:#e5b33d; }
.btn.primary { background:linear-gradient(100deg,#e5c15c,#d99b42);color:#171a27;border:0; }
.filters { display:flex;gap:8px;flex-wrap:wrap;margin:16px 0; }
.chip { border:1px solid #414960;background:#202638;color:#cbd1df;border-radius:30px;padding:8px 12px;cursor:pointer;font-size:12px; }
.chip.active { background:#e5b33d;color:#171a27;border-color:#e5b33d;font-weight:700; }
.search { width:100%;max-width:320px;background:#111522;border:1px solid #414960;border-radius:10px;padding:11px 13px;color:white; }
.people { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px; }
.person { display:flex;align-items:center;gap:11px;background:#252b40;border:1px solid #353b50;border-radius:12px;padding:12px; }
.player-avatar { width:38px;height:38px;border-radius:12px;background:#45405f;color:#f5d88b;display:grid;place-items:center;font-weight:800;flex:none; }
.person small { display:block;color:#aab2c5;margin-top:4px; }
.empty { text-align:center;padding:34px 16px;color:#aab2c5; }
.empty strong { display:block;color:#f5f6fb;font-size:18px;margin-bottom:8px; }
.detail-title { display:flex;align-items:center;gap:12px; }
.rarity-dot { width:9px;height:9px;border-radius:50%;display:inline-block;margin-right:6px; }
.btn,.game-card,.chip { touch-action:manipulation; }

.card-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
}
  @keyframes revealAppear {
  from {
    opacity: 0;
    transform: scale(0.65) rotateY(25deg);
  }
  to {
    opacity: 1;
    transform: scale(1) rotateY(0);
  }
}

@keyframes cardGlow {
  0%, 100% {
    box-shadow: 0 0 12px var(--rarity-color);
  }
  50% {
    box-shadow: 0 0 32px var(--rarity-color);
  }
}

.reveal-card {
  animation: revealAppear 0.65s ease-out both,
             cardGlow 2s ease-in-out infinite;
  transform-style: preserve-3d;
}

.reveal-epic {
  animation: revealAppear 0.65s ease-out both,
             cardGlow 1.5s ease-in-out infinite;
}

.reveal-legendary {
  animation: revealAppear 0.9s ease-out both,
             cardGlow 1s ease-in-out infinite;
}

@media (prefers-reduced-motion: reduce) {
  .reveal-card,
  .reveal-epic,
  .reveal-legendary {
    animation: none;
  }
}

.game-card {
  min-width:0; overflow-wrap:anywhere;
  background: #252b40;
  border: 1px solid var(--rarity-color);
  border-radius: 15px;
  padding: 14px;
  cursor: pointer;
  text-align: left;
  color: #f5f6fb;
  transition: .2s;
}

.game-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 25px #0005;
}

.game-card.selected {
  box-shadow: 0 0 0 2px var(--rarity-color);
}

.game-card .rarity {
  color: var(--rarity-color);
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
}

@media(max-width:380px) {
  .card-grid { gap:6px; }
  .game-card, .game .card-ability { padding:6px; }
  .game-card .btn { max-width:100%; padding-inline:4px; white-space:normal; }
}
@media(max-width:315px) { .game .card-grid { grid-template-columns:1fr; } }
.card-ability { scroll-margin-top:100px; overflow-wrap:anywhere; }

.game-card h3 {
  font-size: 14px;
  margin: 8px 0;
}

.game-card small {
  color: #aab2c5;
}

.card-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 16px;
}

.card-stats div {
  background: #252b40;
  border-radius: 9px;
  padding: 10px 5px;
  text-align: center;
}

.card-stats b {
  display: block;
  color: #e5b33d;
  font-size: 17px;
}

.card-stats small {
  color: #aab2c5;
  font-size: 10px;
}

.card-ability {
  background: #252b40;
  border: 1px solid #414960;
  border-radius: 12px;
  padding: 16px;
  margin-top: 16px;
  line-height: 1.5;
}

@media(max-width:760px) {
  .card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media(max-width:760px){.people{grid-template-columns:1fr}.section-head{align-items:start}.game{padding-left:13px;padding-right:13px}}

@media(max-width:600px){
  .game{min-height:var(--tg-viewport-stable-height,100dvh);width:100%;min-width:0;padding:14px 12px calc(88px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}
  .wrap{width:100%;min-width:0}
}
`;

export default function Home() {
  const { status: authStatus, player } = useTelegramAuth();
  const [screen, setScreen] = useState<Screen>("home");
  const [rarityFilter, setRarityFilter] = useState("Все");
  const [search, setSearch] = useState("");
  const [selectedCharacter, setSelectedCharacter] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [gameSnapshot, setGameSnapshot] = useState<GameSnapshot | null>(null);
  const [gameError, setGameError] = useState<string | null>(null);
  const [deckSnapshot, setDeckSnapshot] = useState<DeckSnapshot | null>(null);
  const [deckError, setDeckError] = useState<string | null>(null);
  const [deckBusyCardId, setDeckBusyCardId] = useState<string | null>(null);
  const [deckReloadKey, setDeckReloadKey] = useState(0);
  const [isOpeningPack, setIsOpeningPack] = useState(false);
  const pendingRequestId = useRef<string | null>(null);
  const visibleSnapshot = authStatus === "authenticated" ? gameSnapshot : null;
  const packCount = visibleSnapshot?.packCount ?? 0;
  const ownedCollection = visibleSnapshot?.collection.cards.filter((card) => card.quantity > 0) ?? EMPTY_OWNED_CARDS;
  const [revealedCardId, setRevealedCardId] = useState<string | null>(null);
  const [collectionTab, setCollectionTab] = useState<"owned" | "catalog">("owned");
  const [collectionSort, setCollectionSort] = useState("rarity_desc");
  const refreshGameData = async () => {
    const response = await fetch("/api/game/profile", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error("Не удалось загрузить игровой профиль с сервера.");
    const data = await response.json() as GameSnapshot;
    setGameSnapshot(data);
    setGameError(null);
  };
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    let active = true;
    void fetch("/api/game/profile", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не удалось загрузить игровой профиль с сервера.");
        return await response.json() as GameSnapshot;
      })
      .then((data) => { if (active) { setGameSnapshot(data); setGameError(null); } })
      .catch(() => { if (active) setGameError("Серверные данные игры сейчас недоступны."); });
    return () => { active = false; };
  }, [authStatus]);
  useEffect(() => {
    if (authStatus !== "authenticated" || screen !== "team") return;
    let active = true;
    void fetch("/api/game/deck", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Не удалось загрузить колоду с сервера.");
        return await response.json() as DeckSnapshot;
      })
      .then((data) => { if (active) { setDeckSnapshot(data); setDeckError(null); } })
      .catch(() => { if (active) setDeckError("Колода сейчас недоступна. Попробуй загрузить раздел ещё раз."); });
    return () => { active = false; };
  }, [authStatus, screen, deckReloadKey]);
  const filteredCharacters = useMemo(() => {
    return initialCharacters.filter((name) =>
      name.toLowerCase().includes(search.toLowerCase())
    );
  }, [search]);
  const selectedCharacterCards = useMemo(() => {
  if (!selectedCharacter) return [];

  return cards.filter(
    (card) => card.characterName === selectedCharacter
  );
}, [selectedCharacter]);
const ownedCards = ownedCollection;
const filteredOwnedCards = useMemo(() => {
  if (rarityFilter === "Все") return ownedCards;

  return ownedCards.filter(
    card => card.rarityName === rarityFilter
  );
}, [ownedCards, rarityFilter]);
const sortedOwnedCards = useMemo(() => {
  const rarityOrder: Record<string, number> = {
    common: 1,
    uncommon: 2,
    rare: 3,
    epic: 4,
    legendary: 5,
  };

  return [...filteredOwnedCards].sort((a, b) => {
    if (collectionSort === "rarity_asc") {
      return rarityOrder[a.rarity] - rarityOrder[b.rarity];
    }

    if (collectionSort === "quantity") {
      return b.quantity - a.quantity;
    }

    return rarityOrder[b.rarity] - rarityOrder[a.rarity];
  });
}, [filteredOwnedCards, collectionSort]);
const selectedCard = cards.find(
  (card) => card.id === selectedCardId
) ?? null;
const handleOpenPack = async () => {
  if (packCount <= 0 || isOpeningPack || authStatus !== "authenticated") return;
  pendingRequestId.current ??= crypto.randomUUID();
  setIsOpeningPack(true);
  setGameError(null);
  try {
    const response = await fetch("/api/game/packs/open", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: pendingRequestId.current }),
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 409) pendingRequestId.current = null;
      if (response.status === 409) {
        // Сервер различает пустой кошелёк и зарезервированный requestId кодами.
        const code = await response
          .json()
          .then((body: unknown) => (body && typeof body === "object" ? (body as { code?: unknown }).code : undefined))
          .catch(() => undefined);
        throw new Error(code === "reserved-request-id" ? "Повторите открытие набора." : "Наборы закончились.");
      }
      throw new Error("Не удалось открыть набор.");
    }
    const result = await response.json() as { card: { id: string }; packCount: number };
    pendingRequestId.current = null;
    setRevealedCardId(result.card.id);
    await refreshGameData();
  } catch (error) {
    setGameError(error instanceof Error ? error.message : "Не удалось открыть набор.");
  } finally {
    setIsOpeningPack(false);
  }
};
  const changeDeckCard = async (method: "POST" | "DELETE", cardId: string) => {
    if (authStatus !== "authenticated" || deckBusyCardId) return;
    setDeckBusyCardId(cardId);
    setDeckError(null);
    try {
      const response = await fetch("/api/game/deck/cards", {
        method,
        credentials: "same-origin",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId }),
      });
      const data = await response.json() as DeckSnapshot & { code?: string; error?: string };
      if (!response.ok) {
        const messages: Record<string, string> = {
          "not-owned": "Этой карточки нет в твоей коллекции.",
          "character-limit": "В колоде уже две версии этого персонажа.",
          "rarity-limit": "В колоде уже максимум карт этой редкости.",
          "deck-full": "В колоде не может быть больше десяти карт.",
          "invalid-card": "Карточка не входит в утверждённый каталог.",
          "not-in-deck": "Карточка уже отсутствует в колоде.",
        };
        throw new Error(messages[data.code ?? ""] ?? data.error ?? "Не удалось изменить колоду.");
      }
      setDeckSnapshot(data);
    } catch (error) {
      setDeckError(error instanceof Error ? error.message : "Не удалось изменить колоду.");
      try {
        const latest = await fetch("/api/game/deck", { credentials: "same-origin", cache: "no-store" });
        if (latest.ok) setDeckSnapshot(await latest.json() as DeckSnapshot);
      } catch { /* Keep the original action error visible. */ }
    } finally {
      setDeckBusyCardId(null);
    }
  };
  const openScreen = (next: Screen) => {
    setScreen(next);
    setSelectedCharacter(null);
    if (next === "team") { setDeckSnapshot(null); setDeckError(null); setDeckReloadKey((key) => key + 1); }
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  const title: Record<Screen, string> = {
    home: "Главная",
    collection: "Коллекция",
    packs: "Наборы",
    team: "Моя колода",
    battle: "Битва",
    friends: "Друзья",
    profile: "Профиль",
  };
  const accountLabel = authStatus === "authenticated"
    ? "Профиль · авторизован"
    : authStatus === "checking"
      ? "Профиль · проверка"
      : authStatus === "error"
        ? "Профиль · ошибка входа"
        : "Профиль · войти в Telegram";

  return (
    <main className="game">
      <style>{styles}</style>
      <div className="wrap">
        <GameHeader accountLabel={accountLabel} onOpen={openScreen} />
        {screen === "home" && <GameHome onOpen={openScreen} />}

        {screen !== "home" && (
          <>
            <div className="section-head">
              <div><div className="kicker">ЧЛЕНПИПЕНСК</div><h2>{title[screen]}</h2></div>
              <button className="btn" onClick={() => openScreen("home")}>← На главную</button>
            </div>

            
{screen === "collection" && (
  <section className="panel">
    <div className="panel-head">
      <div>
        <h2>Коллекция</h2>
        <span className="muted">
          {visibleSnapshot ? `Карточек: ${visibleSnapshot.collection.totalCards} · уникальных: ${visibleSnapshot.collection.progress}/80` : "Данные загружаются с сервера"}
        </span>
        {gameError && <p className="muted" role="status">{gameError}</p>}
      </div>
    </div>

    <div className="filters">
      <button
        className={`chip ${collectionTab === "owned" ? "active" : ""}`}
        onClick={() => {
          setCollectionTab("owned");
          setSelectedCharacter(null);
          setSelectedCardId(null);
        }}
      >
        Мои карточки
      </button>

      <button
        className={`chip ${collectionTab === "catalog" ? "active" : ""}`}
        onClick={() => {
          setCollectionTab("catalog");
          setSelectedCharacter(null);
          setSelectedCardId(null);
        }}
      >
        Каталог
      </button>
    </div>

    {collectionTab === "owned" ? (
      <>
        {ownedCards.length === 0 ? (
          <div className="empty">
            <strong>Коллекция пока пуста</strong>
            Карточки выпадают из наборов: открой первый набор, чтобы получить бойцов.
            <p>
              <button className="btn primary" onClick={() => openScreen("packs")}>
                Открыть наборы
              </button>{" "}
              <button
                className="btn"
                onClick={() => {
                  setCollectionTab("catalog");
                  setSelectedCardId(null);
                }}
              >
                Посмотреть каталог
              </button>
            </p>
          </div>
        ) : (
          <>
            <div className="panel-head">
              <b>Мои карточки</b>
              <span className="muted">{ownedCards.length} видов</span>
            </div>
            <div className="filters">
  {["Все", ...rarities.map((r: any) => r.name)].map(r => (
    <button
      key={r}
      className={`chip ${rarityFilter === r ? "active" : ""}`}
      onClick={() => setRarityFilter(r)}
    >
      {r}
    </button>
  ))}
</div>
<div style={{ marginTop: 14, marginBottom: 14 }}>
  <label className="muted" style={{ marginRight: 10 }}>
    Сортировка:
  </label>

  <select
    className="search"
    value={collectionSort}
    onChange={e => setCollectionSort(e.target.value)}
    style={{ maxWidth: 280 }}
  >
    <option value="rarity_desc">От легендарных к обычным</option>
    <option value="rarity_asc">От обычных к легендарным</option>
    <option value="quantity">По количеству карточек</option>
  </select>
</div>

            <div className="card-grid">
              {sortedOwnedCards.map(card => {
                const color = getRarityColor(card.rarity);

                return (
                  <button
                    key={card.id}
                    className={`game-card ${selectedCardId === card.id ? "selected" : ""}`}
                    style={{ borderColor: color }}
                    aria-pressed={selectedCardId === card.id}
                    onClick={() => {
                      setSelectedCardId(card.id);
                      requestAnimationFrame(() => document.getElementById("card-detail")?.focus());
                    }}
                  >
                    <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
                    <CardFace id={card.id} />
                    <h3>{card.name}</h3>
                    <small>{card.characterName}</small>
                    <p><b>Количество: {card.quantity}</b></p>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </>
    ) : (
      <>
        {selectedCharacter ? (
          <>
            <div className="panel-head">
              <div className="detail-title">
                <div className="player-avatar">
                  {selectedCharacter.split(" ").map(p => p[0]).slice(0, 2).join("")}
                </div>
                <div>
                  <h2>{selectedCharacter}</h2>
                  <span className="muted">Пять вариантов редкости</span>
                </div>
              </div>

              <button
                className="btn"
                onClick={() => {
                  setSelectedCharacter(null);
                  setSelectedCardId(null);
                }}
              >
                Назад к списку
              </button>
            </div>

            <div className="card-grid">
              {selectedCharacterCards.map(card => {
                const color = getRarityColor(card.rarity);

                return (
                  <button
                    key={card.id}
                    className={`game-card ${selectedCardId === card.id ? "selected" : ""}`}
                    style={{ borderColor: color }}
                    aria-pressed={selectedCardId === card.id}
                    onClick={() => {
                      setSelectedCardId(card.id);
                      requestAnimationFrame(() => document.getElementById("card-detail")?.focus());
                    }}
                  >
                    <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
                    <CardFace id={card.id} />
                    <h3>{card.name}</h3>
                    <small>{card.characterName}</small>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="panel-head">
              <div>
                <b>Персонажи</b>
                <div className="muted">Список героев игрового мира</div>
              </div>
              <input
                className="search"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Найти персонажа..."
              />
            </div>

            <div className="people">
              {filteredCharacters.map(name => (
                <button
                  className="person"
                  key={name}
                  onClick={() => {
                    setSelectedCharacter(name);
                    setSelectedCardId(null);
                  }}
                  style={{ textAlign: "left", color: "inherit", cursor: "pointer" }}
                >
                  <div className="player-avatar">
                    {name.split(" ").map(p => p[0]).slice(0, 2).join("")}
                  </div>
                  <div>
                    <b>{name}</b>
                    <small>Открыть карточки персонажа →</small>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </>
    )}

    {selectedCard && (
      <div className="card-ability" id="card-detail" tabIndex={-1}>
        <CardFace id={selectedCard.id} mode="detail" />
        <div className="panel-head">
          <h2>{selectedCard.name}</h2>
          <span>{selectedCard.rarityName}</span>
        </div>

        <div className="card-stats">
          <div><b>{selectedCard.stats.hp}</b><small>HP</small></div>
          <div><b>{selectedCard.stats.attack}</b><small>Атака</small></div>
          <div><b>{selectedCard.stats.speed}</b><small>Скорость</small></div>
        </div>

        <div style={{ marginTop: 16 }}>
          <b>В коллекции: {
            ownedCollection.find(item => item.id === selectedCard.id)?.quantity ?? 0
          } шт.</b>
        </div>

        <div style={{ marginTop: 18 }}>
          <b>Способность · {selectedCard.ability.category}</b>
          <p>{selectedCard.ability.text}</p>
          <small className="muted">
            {selectedCard.ability.cost} ОД · КД {selectedCard.ability.cooldown} собственных хода
          </small>
        </div>
      </div>
    )}
  </section>
)}


            {screen === "packs" && (
  <section className="panel">
    <div className="panel-head">
      <div>
        <h2>Наборы карточек</h2>
        <span className="muted">Твой запас наборов</span>
      </div>
      <b>{packCount} шт.</b>
    </div>

    <p className="muted">Наборы и коллекция хранятся на сервере. Результат выбирается сервером и сохраняется в истории.</p>

    <div className="empty">
      <strong>{authStatus !== "authenticated" ? "Войди через Telegram, чтобы получить игровые данные" : visibleSnapshot ? `У тебя ${packCount} наборов` : "Загружаем серверный баланс…"}</strong>
      Наборы позволяют получать случайные карточки пяти уровней редкости.
      {gameError && <p role="status" className="muted">{gameError}</p>}

      <div style={{ marginTop: 10 }}>
        <button
          className="btn"
          disabled={authStatus !== "authenticated" || !visibleSnapshot || packCount <= 0 || isOpeningPack}
          onClick={() => void handleOpenPack()}
        >
          {isOpeningPack ? "Открываем…" : "Открыть набор"}
        </button>
      </div>
    </div>
  </section>
)}

{revealedCardId && (() => {
  const card = cards.find(item => item.id === revealedCardId);

  if (!card) return null;

  const color = getRarityColor(card.rarity);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        overflowY: "auto",
        paddingBlock: "calc(20px + max(env(safe-area-inset-top), var(--tg-content-safe-area-inset-top, 0px))) calc(20px + max(env(safe-area-inset-bottom), var(--tg-safe-area-inset-bottom, 0px)))",
        background: "#080b13eF",
        display: "grid",
        placeItems: "center",
        paddingInline: 20,
      }}
    >
      <div
        className="panel"
        style={{
          width: "100%",
          maxWidth: 420,
          textAlign: "center",
          borderColor: color,
        }}
      >
        <div className="kicker">НАБОР ОТКРЫТ</div>
        <h2>Новая карточка!</h2>

        <div
          className={`game-card reveal-card ${
  card.rarity === "epic"
    ? "reveal-epic"
    : card.rarity === "legendary"
      ? "reveal-legendary"
      : ""
}`}
          style={{
  borderColor: color,
  margin: "20px auto",
  maxWidth: 280,
  cursor: "default",
  ["--rarity-color" as any]: color,
}}
        >
          <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
          <CardFace id={card.id} mode="detail" />
          <h3>{card.name}</h3>
          <small>{card.characterName}</small>
        </div>

        <button
          className="btn"
          onClick={() => setRevealedCardId(null)}
        >
          Забрать карточку
        </button>
      </div>
    </div>
  );
})()}

            {screen === "team" && (
              <section className="panel">
                {authStatus !== "authenticated" ? (
                  <div className="empty"><strong>Войди через Telegram</strong>Редактирование колоды доступно авторизованному игроку.</div>
                ) : deckError && !deckSnapshot ? (
                  <div className="empty" role="status">{deckError}<button className="btn" onClick={() => setDeckReloadKey((key) => key + 1)}>Загрузить снова</button></div>
                ) : !deckSnapshot ? (
                  <div className="empty">Загружаем колоду с сервера…</div>
                ) : (
                  <>
                    <div className="panel-head">
                      <div><h2>Моя колода</h2><span className="muted">{deckSnapshot.count} карточек · минимум {deckSnapshot.minimumSize}</span></div>
                      <strong className={deckSnapshot.isReady ? "chip active" : "chip"}>
                        {deckSnapshot.isReady ? "Готова к бою" : `Черновик · нужно ещё ${deckSnapshot.minimumSize - deckSnapshot.count}`}
                      </strong>
                    </div>
                    {deckError && <p className="muted" role="status">{deckError}</p>}
                    <h3>Состав колоды</h3>
                    {deckSnapshot.cards.length === 0 ? <p className="muted">В колоде пока нет карточек.</p> : (
                      <div className="card-grid">
                        {deckSnapshot.cards.map((card) => (
                          <article className="game-card" key={card.id} style={{ borderColor: getRarityColor(card.rarity), ["--rarity-color" as any]: getRarityColor(card.rarity) }}>
                            <CardRarityLabel rarityId={card.rarity} label={card.rarityName} suffix={` · #${card.position}`} />
                            <CardFace id={card.id} /><h3>{card.name}</h3><small>{card.characterName}</small>
                            <button className="btn" disabled={deckBusyCardId !== null} onClick={() => void changeDeckCard("DELETE", card.id)}>Удалить</button>
                          </article>
                        ))}
                      </div>
                    )}
                    <h3 style={{ marginTop: 24 }}>Мои карточки</h3>
                    {deckSnapshot.collection.length === 0 ? <p className="muted">Сначала получи карточки, открывая наборы.</p> : (
                      <div className="card-grid">
                        {deckSnapshot.collection.map((card) => {
                          const sameCharacterRarity = deckSnapshot.cards.some((entry) => entry.characterId === card.characterId && entry.rarity === card.rarity);
                          const alreadyInDeck = deckSnapshot.cards.some((entry) => entry.id === card.id);
                          const disabled = deckBusyCardId !== null || sameCharacterRarity || alreadyInDeck || card.quantity < 1;
                          return (
                            <article className="game-card" key={card.id} style={{ borderColor: getRarityColor(card.rarity), ["--rarity-color" as any]: getRarityColor(card.rarity) }}>
                              <CardRarityLabel rarityId={card.rarity} label={card.rarityName} />
                              <CardFace id={card.id} /><h3>{card.name}</h3><small>{card.characterName}</small>
                              <p className="muted">В коллекции: {card.quantity}</p>
                              {sameCharacterRarity && <small className="muted">Персонаж этой редкости уже добавлен.</small>}
                              <button className="btn" disabled={disabled} onClick={() => void changeDeckCard("POST", card.id)}>
                                {deckBusyCardId === card.id ? "Сохраняем…" : alreadyInDeck ? "Уже в колоде" : "Добавить"}
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}
            {screen === "battle" && (
              <BattlePanel onExit={() => openScreen("home")} onOpenDeck={() => openScreen("team")} />
            )}
            {screen === "friends" && <section className="panel"><div className="empty"><strong>Раздел в разработке</strong>Здесь появятся друзья и приглашения. Пока соперника можно позвать ссылкой из боя.</div></section>}
            {screen === "profile" && (
              <section className="panel">
                <div className="empty">
                  <strong>Профиль игрока</strong>
                  <TelegramAuthPanel />
                  {player && visibleSnapshot && (
                    <div className="muted" style={{ marginTop: 14 }}>
                      <p>Наборы: {visibleSnapshot.packCount}</p>
                      <p>Коллекция: {visibleSnapshot.collection.totalCards} карточек, {visibleSnapshot.collection.progress}/80 уникальных</p>
                    </div>
                  )}
                  <ProfileBattles onOpenBattle={() => openScreen("battle")} />
                </div>
              </section>
            )}
          </>
        )}

        <section className="panel" style={{marginTop:28}}>
          <div className="kicker">СИСТЕМА РЕДКОСТИ</div><h2>Охота за легендами</h2>
          <div className="filters">
            {rarities.map((r: any) => <span className="chip" key={r.name}><i className="rarity-dot" style={{background:rarityColors[r.name] || r.color}} />{r.name} · {r.dropChance}%</span>)}
          </div>
          <small className="muted">Шансы выпадения по утверждённым правилам.</small>
        </section>
      </div>

      <GameNavigation screen={screen} onOpen={openScreen} />
    </main>
  );
}
