"use client";

import { useEffect } from "react";
import { TelegramAuthPanel } from "@/app/components/telegram-auth-panel";
import { BattleArena } from "./battle-arena";
import { BattleResult } from "./battle-result";
import { TeamPicker } from "./team-picker";
import { WaitingPanel } from "./waiting-panel";
import { battleStyles } from "./battle-styles";
import { useBattleController, type TeamIntent } from "./use-battle-controller";
import { modeLabel, statusLabel } from "@/lib/battle-client/view-model";

type BattlePanelProps = {
  /** Вернуться на главную (кнопка «В игру»). */
  onExit: () => void;
  /** Перейти к существующему экрану «Моя колода». */
  onOpenDeck: () => void;
};

const INTENT_TITLE: Record<TeamIntent["kind"], { title: string; subtitle: string; confirm: string }> = {
  pve: {
    title: "PvE · против ИИ",
    subtitle: "Собери тройку и начинай: ИИ ответит сразу, ожидания нет.",
    confirm: "Начать бой",
  },
  pvpCreate: {
    title: "PvP · создать вызов",
    subtitle: "Собери тройку и отправь ссылку другу — он встанет в пару.",
    confirm: "Создать вызов",
  },
  pvpFind: {
    title: "PvP · поиск соперника",
    subtitle: "Собери тройку и мы найдём того, кто уже ждёт бой.",
    confirm: "Найти соперника",
  },
  pvpJoin: {
    title: "PvP · принято приглашение",
    subtitle: "Собери тройку и присоединяйся к вызову друга.",
    confirm: "Присоединиться",
  },
};

/**
 * Экран «Битва»: хаб режимов, подготовка состава, ожидание PvP, арена и итог.
 * Заменяет заглушку «Арена готовится» и не трогает остальные игровые экраны.
 */
export function BattlePanel({ onExit, onOpenDeck }: BattlePanelProps) {
  const controller = useBattleController();

  const {
    authStatus,
    battle,
    stats,
    screen,
    busy,
    loadError,
    actionError,
    hint,
    intent,
    deck,
    deckLoading,
    deckError,
    selected,
    inviteId,
    refresh,
    openTeam,
    confirmTeam,
    move,
    resign,
    again,
    toggleCard,
    clearBattle,
    showResult,
    clearInvite,
    cancelTeam,
    reloadDeck,
  } = controller;

  // Ссылку из адресной строки убираем после разбора: обновление страницы не
  // должно снова предлагать принять уже принятое приглашение.
  useEffect(() => {
    if (!inviteId || typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("battle")) {
      url.searchParams.delete("battle");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, [inviteId]);

  if (authStatus !== "authenticated") {
    return (
      <section className="panel">
        <style>{battleStyles}</style>
        <div className="empty">
          <strong>Войди через Telegram</strong>
          Бои доступны авторизованному игроку: сервер считает ходы и награды только по твоему аккаунту.
          <div style={{ marginTop: 14 }}>
            <TelegramAuthPanel />
          </div>
        </div>
      </section>
    );
  }

  if (screen === "loading") {
    return (
      <section className="panel">
        <style>{battleStyles}</style>
        <div className="empty">Проверяем, нет ли незавершённого боя…</div>
      </section>
    );
  }

  if (loadError && !battle) {
    return (
      <section className="panel">
        <style>{battleStyles}</style>
        <div className="empty" role="status">
          <strong>Арена недоступна</strong>
          {loadError}
          <div style={{ marginTop: 12 }}>
            <button type="button" className="bt-btn" onClick={() => void refresh()}>
              Повторить
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (screen === "team" && intent) {
    const copy = INTENT_TITLE[intent.kind];
    return (
      <section className="panel">
        <style>{battleStyles}</style>
        <TeamPicker
          title={copy.title}
          subtitle={copy.subtitle}
          deck={deck}
          loading={deckLoading}
          error={deckError}
          selected={selected}
          busy={busy}
          actionError={actionError}
          confirmLabel={copy.confirm}
          deckMinimum={intent.kind === "pve" ? 3 : 6}
          onToggle={toggleCard}
          onConfirm={() => void confirmTeam()}
          onCancel={cancelTeam}
          onReload={reloadDeck}
          onOpenDeck={onOpenDeck}
        />
      </section>
    );
  }

  if (screen === "battle" && battle) {
    return (
      <section className="panel">
        <style>{battleStyles}</style>
        {battle.status === "waiting" ? (
          <WaitingPanel
            view={battle}
            busy={busy}
            error={actionError}
            onCancel={() => void resign()}
            onRefresh={() => void refresh()}
          />
        ) : (
          <BattleArena
            view={battle}
            busy={busy}
            error={actionError}
            hint={hint}
            onMove={(action, target) => void move(action, target)}
            onResign={() => void resign()}
            onRefresh={() => void refresh()}
          />
        )}
      </section>
    );
  }

  if (screen === "result" && battle) {
    return (
      <section className="panel">
        <style>{battleStyles}</style>
        <BattleResult
          view={battle}
          stats={stats}
          busy={busy}
          onAgain={() => void again()}
          onHub={clearBattle}
          onHome={onExit}
        />
      </section>
    );
  }

  const modeCopy = battle ? statusLabel(battle.status) : null;

  return (
    <section className="panel">
      <style>{battleStyles}</style>
      <div className="bt">
        <div className="bt-card">
          <div className="bt-title">
            <div>
              <div className="bt-kicker">Арена</div>
              <h2>Выбери бой</h2>
            </div>
            {stats && (
              <div className="bt-row">
                <span className="bt-effect">Опыт: {stats.xp}</span>
                <span className="bt-effect">
                  Сегодня: {stats.xpToday}/{stats.dailyCap}
                </span>
              </div>
            )}
          </div>
          <p className="bt-muted" style={{ margin: "6px 0 0", fontSize: 12 }}>
            Оба режима идут по одним правилам и одному движку. Незавершённый бой может быть только один.
          </p>
        </div>

        {inviteId && (
          <div className="bt-guest">
            <div className="bt-kicker">Приглашение</div>
            <b>Тебя вызывают на PvP-бой</b>
            <small className="bt-muted">
              Собери тройку и присоединяйся — состав соперника увидишь уже в бою.
            </small>
            <div className="bt-row">
              <button
                type="button"
                className="bt-btn primary"
                onClick={() => openTeam({ kind: "pvpJoin", battleId: inviteId })}
              >
                Принять вызов
              </button>
              <button type="button" className="bt-btn ghost" onClick={clearInvite}>
                Скрыть
              </button>
            </div>
          </div>
        )}

        {battle && (battle.status === "finished" || battle.status === "abandoned" || battle.status === "expired") && (
          <div className="bt-banner info">
            <div>
              <b>Последний бой · {modeLabel(battle.mode)}</b>
              <small>{modeCopy}</small>
            </div>
            <div className="bt-row">
              <button type="button" className="bt-btn" onClick={showResult} disabled={busy}>
                Итог боя
              </button>
              <button type="button" className="bt-btn primary" onClick={() => void again()} disabled={busy}>
                Ещё бой
              </button>
            </div>
          </div>
        )}

        <div className="bt-modes">
          <button type="button" className="bt-mode" onClick={() => openTeam({ kind: "pve" })} disabled={busy}>
            <span className="bt-emoji">🤖</span>
            <b>Против ИИ</b>
            <small>Моментальный PvE-бой: сервер отвечает ходами ИИ сразу, ожидания нет.</small>
          </button>

          <div className="bt-mode" style={{ cursor: "default" }}>
            <span className="bt-emoji">👥</span>
            <b>PvP с другом</b>
            <small>Создай вызов и отправь ссылку или найди того, кто уже ждёт соперника.</small>
            <div className="bt-row" style={{ marginTop: 6 }}>
              <button
                type="button"
                className="bt-btn primary"
                onClick={() => openTeam({ kind: "pvpCreate" })}
                disabled={busy}
              >
                Создать вызов
              </button>
              <button
                type="button"
                className="bt-btn"
                onClick={() => openTeam({ kind: "pvpFind" })}
                disabled={busy}
              >
                Найти соперника
              </button>
            </div>
          </div>
        </div>

        {actionError && (
          <div className="bt-error" role="alert">
            <span>{actionError}</span>
            {hint && <small>{hint}</small>}
          </div>
        )}

        {lastTeamHint(controller.lastTeam) && (
          <div className="bt-card tight">
            <div className="bt-kicker">Прошлый состав</div>
            <small className="bt-muted">
              Бой можно повторить тем же составом из экрана итога — карты берутся из твоей колоды.
            </small>
            <div className="bt-row" style={{ marginTop: 8 }}>
              <button type="button" className="bt-btn ghost" onClick={onOpenDeck}>
                Моя колода
              </button>
            </div>
          </div>
        )}

        <div className="bt-card tight">
          <div className="bt-kicker">Как это работает</div>
          <ul className="bt-muted" style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12, lineHeight: 1.7 }}>
            <li>Считает только сервер: урон, эффекты, очерёдность и награды.</li>
            <li>Опыт за бой: победа 30, ничья 25, поражение 20, дневной потолок 300 XP (UTC).</li>
            <li>Ожидание соперника PvP — 10 минут, затем вызов истекает без награды.</li>
            <li>Наборы, коллекция и крафт боем не затрагиваются.</li>
          </ul>
        </div>

        {loadError && (
          <small className="bt-muted" role="status">
            {loadError}
          </small>
        )}
      </div>
    </section>
  );
}

function lastTeamHint(team: string[]): boolean {
  return team.length === 3;
}
