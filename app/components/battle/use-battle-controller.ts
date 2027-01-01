"use client";

import type { RulesVersion } from "@/lib/battle/v11/cards";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useComputerPlayback } from "./computer-playback";
import { useTelegramAuth } from "@/app/components/telegram-auth-provider";
import * as api from "@/lib/battle-client/api";
import { readInvite, inviteLabels } from "@/lib/battle-client/invite";
import { nextPollDelay, shouldPoll } from "@/lib/battle-client/poll";
import { toggleRosterCard } from "@/lib/battle-client/roster";
import type {
  BattleActionKind,
  BattleMode,
  BattleStats,
  BattleView,
  DeckCard,

} from "@/lib/battle-client/types";

/**
 * Состояние боевых экранов.
 *
 * Вся работа с сервером — здесь: восстановление текущего боя, создание PvE/PvP,
 * автоподбор, присоединение по ссылке, ход и отказ. Логика боя не дублируется:
 * контроллер хранит ровно тот `BattleView`, который вернул сервер, и никогда не
 * увеличивает `turnNo` сам.
 */
export type TeamIntent =
  | { kind: "pve" }
  | { kind: "pvpFriend" }
  | { kind: "pvpCreate" }
  | { kind: "pvpFind" }
  | { kind: "pvpJoin"; battleId: string };

export type BattleController = ReturnType<typeof useBattleController>;

export function useBattleController() {
  const { status: authStatus, retry, player } = useTelegramAuth();

  const [battle, setBattle] = useState<BattleView | null>(null);
  const { playback, play, skip } = useComputerPlayback(battle);
  const [stats, setStats] = useState<BattleStats | null>(null);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [intent, setIntent] = useState<TeamIntent | null>(null);
  const [deck, setDeck] = useState<{ cards: DeckCard[]; count: number } | null>(null);
  const [deckLoading, setDeckLoading] = useState(false);
  const [deckError, setDeckError] = useState<string | null>(null);
  const [selected, setSelected] = useState<DeckCard[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const [inviteId, setInviteId] = useState<string | null>(null);
  const [lastTeam, setLastTeam] = useState<string[]>([]);
  const account = player?.telegramId;
  const loadVersion = useRef(0);
  useEffect(() => {
    if (!account || !battle || !["active", "finished"].includes(battle.status)) return;
    const own = battle.you.side === 0 ? battle.teams.a : battle.teams.b;
    if (own.length !== 3) return;
    const ids = own.map(card => card.cardId);
    try {
      const key = "last-lineup:" + account;
      const value = JSON.stringify(ids);
      if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    } catch { /* Storage is optional. */ }
  }, [battle, account]);

  const busyRef = useRef(false);
  const revision = useRef(0);
  const [needsSync,setNeedsSync] = useState(false);
  const knownIds = useRef(new Set<string>());

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const applyBattle = useCallback((next: BattleView, options: { resetDismiss?: boolean } = {}) => {
    // Новый бой (другой id) всегда показываем, даже если итог прошлого был закрыт.
    if (next.status === "active" || next.status === "waiting") setInviteId(null);
    const isNew = !knownIds.current.has(next.id);
    knownIds.current.add(next.id);
    setBattle(previous => {
      if (previous?.id === next.id && (previous.turnNo > next.turnNo ||
          (previous.status === "finished" && next.status !== "finished") ||
          (previous.clock && next.clock && previous.clock.serverNow > next.clock.serverNow))) return previous;
      return next;
    });
    if (options.resetDismiss || isNew) setDismissed(false);
  }, []);

  const refreshStats = useCallback(async () => {
    const result = await api.fetchStats();
    if (result.ok) setStats(result.data);
  }, []);

  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    revision.current++;
    setBusy(true);
    const result = await api.fetchCurrentBattle();
    busyRef.current = false;
    setBusy(false);
    if (result.ok) {
      if (result.data.battle) applyBattle(result.data.battle);
      else setBattle(null);
      setNeedsSync(false);
      setActionError(null);
      setHint(null);
      setLoadError(null);
    } else {
      setLoadError(result.error.info.message);
    }
  }, [applyBattle]);

  // Восстановление после перезагрузки: сервер пересобирает бой из журнала решений.
  useEffect(() => {
    if (authStatus !== "authenticated") return;
    let active = true;
    void api.fetchCurrentBattle().then((result) => {
      if (!active) return;
      if (result.ok) {
        if (result.data.battle) applyBattle(result.data.battle);
        setLoadError(null);
      } else {
        setLoadError(result.error.info.message);
      }
      setInitialLoaded(true);
    });
    void Promise.resolve().then(refreshStats);
    return () => {
      active = false;
    };
  }, [authStatus, applyBattle, refreshStats]);

  // Приглашение из ссылки: `?battle=<id>` или Telegram `startapp=battle_<id>`.
  useEffect(() => {
    const id = readInvite();
    if (!id) return;
    let active = true;
    // Разбор адресной строки не должен менять состояние во время первого рендера.
    void Promise.resolve().then(() => {
      if (active) setInviteId(id);
    });
    return () => {
      active = false;
    };
  }, []);

  const [inviteRules, setInviteRules] = useState<RulesVersion>();
  const [inviteMessage, setInviteMessage] = useState("");
  useEffect(() => {
    if (!inviteId || authStatus !== "authenticated") return;
    const controller = new AbortController();
    fetch("/api/battle/" + inviteId + "/join", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        const { state, rules }: { state: keyof typeof inviteLabels; rules?: RulesVersion } = await response.json();
        if (!controller.signal.aborted) {
          setInviteRules(rules);
          setInviteMessage(inviteLabels[state]);
        }
      }).catch(() => {
        if (!controller.signal.aborted) setInviteMessage("Не удалось проверить вызов. Обнови страницу.");
      });
    return () => controller.abort();
  }, [inviteId, authStatus, actionError]);

  const loadDeck = useCallback(async () => {
    const version = ++loadVersion.current;
    setDeckLoading(true);
    setDeck(null);
    setDeckError(null);
    setLastTeam([]);
    try {
      const response = await fetch("/api/game/profile", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("collection");
      const data = await response.json();
      if (version !== loadVersion.current) return;
      if (!account || data.player.telegramId !== account) throw new Error("account");
      const cards: DeckCard[] = data.collection.cards.filter((c: DeckCard) => (c.quantity ?? 0) > 0);
      setDeck({ cards, count: cards.length });
      setSelected(previous => previous.flatMap(c => cards.filter(d => d.id === c.id && !d.restRemaining)));
      try {
        const ids = JSON.parse(localStorage.getItem("last-lineup:" + account) ?? "null");
        if (Array.isArray(ids) && ids.length === 3 && ids.every(id => typeof id === "string")) setLastTeam(ids);
      } catch { /* Missing local history never blocks manual selection. */ }
    } catch {
      if (version === loadVersion.current) setDeckError("Коллекция сейчас недоступна. Попробуй загрузить ещё раз.");
    } finally {
      if (version === loadVersion.current) setDeckLoading(false);
    }
  }, [account]);

  const openTeam = useCallback(
    (nextIntent: TeamIntent) => {
      setSelected([]);
      setIntent(nextIntent);
      setActionError(null);
      setHint(null);
      void loadDeck();
    },
    [loadDeck],
  );

  const finishTurn = useCallback(
    async (next: BattleView) => {
      applyBattle(next, { resetDismiss: true });
      if (next.status === "finished") {
        void refreshStats();
        // Опыт в шапке/профиле обновляем через провайдер авторизации.
        void retry();
      }
    },
    [applyBattle, refreshStats, retry],
  );

  const startBattle = useCallback(
    async (mode: BattleMode, cards: string[], privateMatch = false) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setActionError(null);
      const result = await api.createBattle(mode, cards, privateMatch);
      busyRef.current = false;
      setBusy(false);
      if (result.ok) {
        setIntent(null);
        play(result.data, 0);
        await finishTurn(result.data.battle);
        return;
      }
      if (result.error.code === "invalid-team") void loadDeck();
      setActionError(result.error.info.message);
      if (result.error.info.hint) setHint(result.error.info.hint);
      if (result.error.info.refresh) void refresh();
    },
    [finishTurn, refresh, play, loadDeck],
  );

  const confirmTeam = useCallback(async () => {
    if (!intent || busyRef.current) return;
    const cards = selected.map((card) => card.id);
    if (cards.length !== 3) return;

    if (intent.kind === "pve" || intent.kind === "pvpCreate" || intent.kind === "pvpFriend") {
      await startBattle(intent.kind === "pve" ? "pve" : "pvp", cards, intent.kind === "pvpFriend");
      return;
    }

    setBusy(true);
    setActionError(null);
    busyRef.current = true;
    const result =
      intent.kind === "pvpJoin"
        ? await api.joinBattle(cards, intent.battleId)
        : await api.findOpponent(cards);
    busyRef.current = false;
    setBusy(false);

    if (result.ok) {
      setIntent(null);
      setInviteId(null);
      await finishTurn(result.data.battle);
      return;
    }
    if (intent.kind === "pvpJoin" && result.error.status === 404) {
      setInviteMessage("");
      setIntent(null);
    }
    if (result.error.code === "invalid-team") void loadDeck();
    setActionError(result.error.info.message);
    if (result.error.info.hint) setHint(result.error.info.hint);
    if (result.error.info.refresh) void refresh();
  }, [intent, selected, startBattle, finishTurn, refresh, loadDeck]);

  const move = useCallback(
    async (kind: BattleActionKind, target?: string, allyTarget?: string) => {
      if (!battle || busyRef.current || needsSync || playback) return;
      busyRef.current = true;
      revision.current++;
      setBusy(true);
      setActionError(null);
      setHint(null);
      const lost = () => {
        setNeedsSync(true);
        setActionError("Не удалось проверить ход. Обнови бой перед следующим действием.");
      };
      try {
        const result = await api.submitMove(battle.id, {
          turn: battle.turnNo, kind, target, allyTarget, requestId: api.newRequestId(),
        });
        if (result.ok) {
          play(result.data, battle.turnNo + 1);
          await finishTurn(result.data.battle);
          return;
        }
        const {info} = result.error;
        if (info.refresh || info.retryable) {
          const fresh = await api.fetchBattle(battle.id);
          if (!fresh.ok) {
            lost();
            return;
          }
          await finishTurn(fresh.data.battle);
          if (info.retryable) {
            setHint("Ответ не получен. Бой обновлён с сервера. Проверь очередь и ОД.");
            return;
          }
        }
        setActionError(info.message);
        setHint(info.hint);
      } catch {
        lost();
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [battle, finishTurn, needsSync, playback, play],
  );

  const resign = useCallback(async () => {
    if (!battle || busyRef.current) return;
    setBusy(true);
    setActionError(null);
    const result = await api.resignBattle(battle.id, battle.status === "waiting");
    setBusy(false);
    if (result.ok) {
      await finishTurn(result.data.battle);
      return;
    }
    setActionError(result.error.info.message);
  }, [battle, finishTurn]);

  const again = useCallback(async () => {
    if (!battle) return;
    if (battle.isPrivate) {
      openTeam({kind:"pvpFriend"});
      return;
    }
    openTeam({ kind: battle.mode === "pve" ? "pve" : "pvpCreate" });
  }, [battle, openTeam]);

  // Поллинг PvP: ожидание соперника и его ходы приходят сами.
  const pollKey = !playback && battle && shouldPoll(battle.status) ? `${battle.id}:${battle.status}` : null;
  const pollStatus = battle?.status ?? null;
  useEffect(() => {
    if (!pollKey || !pollStatus) return;
    let cancelled = false;
    let failures = 0;
    let reading = false;
    let timer: number | undefined;

    const schedule = (delay: number | null) => {
      if (cancelled || delay === null) return;
      timer = window.setTimeout(() => void tick(), delay);
    };

    const tick = async () => {
      if (cancelled || reading) return;
      if (busyRef.current || document.hidden) {
        schedule(nextPollDelay(pollStatus, failures, document.hidden));
        return;
      }
      const started = revision.current;
      reading = true;
      const result = await api.fetchCurrentBattle();
      reading = false;
      if (cancelled) return;
      if (busyRef.current || started !== revision.current) {
        schedule(nextPollDelay(pollStatus, failures, document.hidden));
        return;
      }
      if (result.ok) {
        failures = 0;
        const next = result.data.battle;
        if (next && needsSync) {
          setNeedsSync(false);
          setActionError(null);
          setHint("Связь восстановлена. Проверь очередь и ОД.");
        }
        if (next?.status === "finished") await finishTurn(next);
        else if (next) applyBattle(next);
        schedule(nextPollDelay(next?.status ?? null, 0, document.hidden));
      } else {
        failures += 1;
        schedule(nextPollDelay(pollStatus, failures, document.hidden));
      }
    };

    schedule(nextPollDelay(pollStatus, 0));
    const onVisible = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      void tick();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [pollKey, pollStatus, applyBattle, finishTurn, needsSync]);

  const toggleCard = useCallback((card: DeckCard) => {
    setSelected((previous) => toggleRosterCard(previous, card));
    setActionError(null);
  }, []);

  // Пока идёт проверка входа или первый запрос, экран показывает загрузку.
  const loading = authStatus === "checking" || (authStatus === "authenticated" && !initialLoaded);

  const screen = useMemo(() => {
    if (loading) return "loading" as const;
    if (intent) return "team" as const;
    if (playback) return "battle" as const;
    if (battle && (battle.status === "waiting" || battle.status === "active")) return "battle" as const;
    if (!inviteId && battle && !dismissed && battle.status !== "waiting" && battle.status !== "active") return "result" as const;
    return "hub" as const;
  }, [loading, intent, battle, dismissed, inviteId, playback]);

  const clearBattle = useCallback(() => {
    setDismissed(true);
    setActionError(null);
    setHint(null);
  }, []);

  return {
    authStatus,
    battle: playback?.view ?? battle,
    playback,
    skip,
    stats,
    screen,
    loading,
    busy: busy || !!playback,
    needsSync,
    loadError,
    actionError,
    hint,
    intent,
    deck,
    deckLoading,
    deckError,
    selected,
    inviteRules,
    inviteMessage,
    inviteId,
    lastTeam,
    refresh,
    refreshStats,
    loadDeck,
    openTeam,
    confirmTeam,
    move,
    resign,
    again,
    toggleCard,
    setSelected,
    clearBattle,
    showResult: () => setDismissed(false),
    clearInvite: () => setInviteId(null),
    dismissError: () => setActionError(null),
    cancelTeam: () => {
      setIntent(null);
      setActionError(null);
      setHint(null);
    },
    reloadDeck: () => {
      setDeck(null);
      void loadDeck();
    },
  };
}
