"use client";

import { CardFace } from "@/app/components/card-face";

import { useEffect, useMemo, useRef, useState } from "react";
import { initialCharacters, rarities, cards } from "@/lib/characters";
import { TelegramAuthPanel } from "@/app/components/telegram-auth-panel";
import { CardRarityLabel, getRarityColor } from "@/app/components/card-rarity-label";
import { BattlePanel } from "@/app/components/battle/battle-panel";
import { ProfileBattles } from "@/app/components/battle/profile-battles";
import { useTelegramAuth } from "@/app/components/telegram-auth-provider";
type Screen = "home" | "collection" | "packs" | "team" | "battle" | "friends" | "profile";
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

const navItems: { id: Screen; label: string; icon: string }[] = [
  { id: "home", label: "Главная", icon: "⌂" },
  { id: "collection", label: "Карты", icon: "▤" },
  { id: "battle", label: "Битва", icon: "⚔" },
  { id: "friends", label: "Друзья", icon: "♧" },
];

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
.top { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:10px 0 22px; border-bottom:1px solid #30364a; }
.account-button { border:1px solid #41465a; border-radius:12px; padding:9px 13px; background:#252b40; color:#f5f6fb; cursor:pointer; font-weight:650; }
.account-button:hover,.account-button:focus-visible { border-color:#e5b33d; outline:none; }
.brand { display:flex; align-items:center; gap:12px; }
.logo { width:42px;height:42px;border-radius:13px;background:linear-gradient(135deg,#e5b33d,#b65ceb);display:grid;place-items:center;color:#151827;font-weight:900; }
.brand b { display:block;letter-spacing:.08em;font-size:14px; }
.brand small,.muted { color:#aab2c5; }
.balance { border:1px solid #41465a;border-radius:12px;padding:9px 13px;color:#aab2c5;font-size:12px; }
.balance strong { color:#e5b33d;margin-left:9px;font-size:16px; }
.hero { display:grid;grid-template-columns:1.2fr .8fr;gap:26px;align-items:center;padding:42px 12px 38px;border-bottom:1px solid #30364a; }
.pill { display:inline-block;border:1px solid #41465a;border-radius:30px;padding:7px 11px;color:#aab2c5;font-size:10px;letter-spacing:.12em; }
.hero h1 { font-size:clamp(34px,6vw,64px);line-height:1.02;letter-spacing:-.05em;margin:18px 0; }
.gold { color:#e5b33d; }
.hero p { max-width:480px;color:#aab2c5;line-height:1.6; }
.hero-art { min-height:210px;display:grid;place-items:center;position:relative; }
.sample { width:155px;height:210px;border:1px solid #9273b5;border-radius:18px;background:linear-gradient(145deg,#28233e,#151827);transform:rotate(9deg);box-shadow:0 20px 60px #0008;display:flex;flex-direction:column;align-items:center;justify-content:space-around;padding:18px; }
.sample .sample-question { width:76px;height:76px;border:1px solid #9273b5;border-radius:50%;display:grid;place-items:center;color:#e5b33d;font-size:42px; }
.sample small { color:#c7a6e8;letter-spacing:.15em;font-size:9px; }
.section-head { display:flex;justify-content:space-between;align-items:end;gap:12px;margin:28px 0 14px; }
.kicker { color:#aab2c5;font-size:10px;letter-spacing:.18em;text-transform:uppercase; }
h2 { font-size:23px;margin:6px 0 0; }
.grid { display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px; }
.tile { text-align:left;min-height:120px;padding:17px;border-radius:16px;border:1px solid #353b50;background:#252b40;color:#f5f6fb;cursor:pointer;transition:.15s; }
.tile:hover,.tile:focus-visible { border-color:#e5b33d;transform:translateY(-2px);outline:none; }
.tile-icon { color:#e5b33d;font-size:22px;margin-bottom:16px; }
.tile b { display:block;margin-bottom:5px; }
.tile small { color:#aab2c5; }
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
.bottom { position:fixed;bottom:0;left:0;right:0;background:#171d2bF2;border-top:1px solid #353b50;backdrop-filter:blur(12px);padding:10px 12px;z-index:5; }
.bottom-inner { max-width:620px;margin:0 auto;display:grid;grid-template-columns:repeat(4,1fr);gap:8px; }
.nav { background:transparent;border:0;color:#aab2c5;padding:8px 4px;border-radius:10px;cursor:pointer;font-size:12px; }
.nav span { display:block;font-size:20px;margin-bottom:4px; }
.nav.active { color:#e5b33d;background:#282d40; }
.detail-title { display:flex;align-items:center;gap:12px; }
.rarity-dot { width:9px;height:9px;border-radius:50%;display:inline-block;margin-right:6px; }
.btn,.nav,.tile,.game-card,.account-button,.chip { touch-action:manipulation; }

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

@media(max-width:760px){.hero{grid-template-columns:1fr;padding-top:30px}.hero-art{display:none}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.people{grid-template-columns:1fr}.section-head{align-items:start}.game{padding-left:13px;padding-right:13px}}

@media(max-width:600px){
  .game{min-height:var(--tg-viewport-stable-height,100dvh);width:100%;min-width:0;padding:14px 12px calc(88px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}
  .wrap{width:100%;min-width:0}
  .top{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:stretch;gap:8px;padding:8px 0 14px}
  .brand{grid-column:1/-1;min-width:0}
  .brand>div{min-width:0}
  .brand small{display:block;max-width:100%;overflow-wrap:anywhere}
  .balance,.account-button{width:100%;min-width:0;min-height:44px;padding:8px;display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:clamp(10px,2.7vw,12px);line-height:1.2;overflow-wrap:anywhere}
  .balance strong{min-width:0;margin-left:0;font-size:12px;text-align:right;overflow-wrap:anywhere}
  .account-button{text-align:center}
  .bottom{padding-left:max(8px,env(safe-area-inset-left,0px));padding-right:max(8px,env(safe-area-inset-right,0px));padding-bottom:calc(10px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}
  .bottom-inner{width:100%;min-width:0;gap:4px}
  .nav{min-width:0;padding:8px 2px;font-size:11px}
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
    window.scrollTo({ top: 0, behavior: "smooth" });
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
        <header className="top">
          <div className="brand">
            <div className="logo">НЛ</div>
            <div><b>ЧЛЕНПИПЕНСК</b><small>Карточная вселенная вашей компании</small></div>
          </div>
          <div className="balance">ЖЕТОНЫ <strong>не заведены</strong></div>
          <button
            className="account-button"
            type="button"
            onClick={() => openScreen("profile")}
            aria-label={accountLabel}
          >
            {accountLabel}
          </button>
        </header>

        {screen === "home" && (
          <>
            <section className="hero">
              <div>
                <h1>Собери своих.<br /><span className="gold">Победи всех.</span></h1>
                <p>Открывай карточки друзей, собирай команду и докажи, кто здесь настоящая легенда.</p>
                <button className="btn primary" onClick={() => openScreen("packs")}>Открыть наборы ↗</button>
              </div>
              <div className="hero-art"><div className="sample"><small>✦ ЭПИЧЕСКАЯ</small><div className="sample-question">?</div><b>ТВОЙ ДРУГ</b><small>КОЛЛЕКЦИОННАЯ КАРТА</small></div></div>
            </section>
            <div className="section-head"><div><div className="kicker">ТВОЯ ИГРА</div><h2>Игровое меню</h2></div></div>
            <section className="grid">
              <button className="tile" onClick={() => openScreen("collection")}><div className="tile-icon">▤</div><b>Коллекция</b><small>Все твои карточки</small></button>
              <button className="tile" onClick={() => openScreen("packs")}><div className="tile-icon">✦</div><b>Открыть набор</b><small>Новые персонажи</small></button>
              <button className="tile" onClick={() => openScreen("battle")}><div className="tile-icon">⚔</div><b>Дуэли</b><small>Вызвать друга на бой</small></button>
              <button className="tile" onClick={() => openScreen("team")}><div className="tile-icon">♜</div><b>Моя колода</b><small>Собрать состав</small></button>
            </section>
            <div className="section-head"><div><div className="kicker">СТАРТОВЫЙ СОСТАВ</div><h2>Персонажи игры · {initialCharacters.length}</h2></div><button className="btn" onClick={() => openScreen("collection")}>К карточкам</button></div>
            <section className="people">
              {initialCharacters.map((name) => <div className="person" key={name}><div className="player-avatar">{name.split(" ").map(p => p[0]).slice(0,2).join("")}</div><div><b>{name}</b><small>Персонаж игры</small></div></div>)}
            </section>
          </>
        )}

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

      <nav className="bottom"><div className="bottom-inner">
        {navItems.map(item => <button key={item.id} type="button" className={`nav ${screen === item.id ? "active" : ""}`} aria-current={screen === item.id ? "page" : undefined} onClick={() => openScreen(item.id)}><span>{item.icon}</span>{item.label}</button>)}
      </div></nav>
    </main>
  );
}
