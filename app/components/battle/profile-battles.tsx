"use client";

import { useCallback, useEffect, useState } from "react";
import { useTelegramAuth } from "@/app/components/telegram-auth-provider";
import { fetchHistory, fetchStats } from "@/lib/battle-client/api";
import { historyRows } from "@/lib/battle-client/view-model";
import { battleStyles } from "./battle-styles";
import type { BattleHistoryEntry, BattleStats } from "@/lib/battle-client/types";

type ProfileBattlesProps = {
  onOpenBattle: () => void;
};

/**
 * Боевой блок профиля: общий опыт, статистика по всей истории и последние матчи.
 * Данные приходят из `GET /api/battle/stats` и `GET /api/battle/history`;
 * наборы, коллекция и жетоны остаются в своих блоках без изменений.
 */
export function ProfileBattles({ onOpenBattle }: ProfileBattlesProps) {
  const { status: authStatus } = useTelegramAuth();
  const [stats, setStats] = useState<BattleStats | null>(null);
  const [history, setHistory] = useState<BattleHistoryEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [statsResult, historyResult] = await Promise.all([fetchStats(), fetchHistory()]);
    setLoading(false);
    if (statsResult.ok) setStats(statsResult.data);
    if (historyResult.ok) setHistory(historyResult.data.battles);
    const message = !statsResult.ok
      ? statsResult.error.info.message
      : !historyResult.ok
        ? historyResult.error.info.message
        : null;
    setError(message);
  }, []);

  useEffect(() => {
    if (authStatus !== "authenticated") return;
    // Запрос стартует в микрозадаче: эффект не меняет состояние синхронно.
    void Promise.resolve().then(load);
  }, [authStatus, load]);

  if (authStatus !== "authenticated") return null;

  if (loading && !stats) {
    return <p className="muted">Загружаем боевую статистику…</p>;
  }

  if (error && !stats) {
    return (
      <div role="status" className="muted">
        {error}
        <div style={{ marginTop: 10 }}>
          <button type="button" className="btn" onClick={() => void load()}>
            Повторить
          </button>
        </div>
      </div>
    );
  }

  if (!stats) return null;

  const rows = historyRows(history.slice(0, 10));
  const xpLeft = Math.max(0, stats.dailyCap - stats.xpToday);
  const xpPct = stats.dailyCap > 0 ? Math.min(100, Math.round((stats.xpToday / stats.dailyCap) * 100)) : 0;

  return (
    <div style={{ marginTop: 18, textAlign: "left" }}>
      <style>{battleStyles}</style>
      <div className="panel-head">
        <div>
          <div className="kicker">БОЕВОЙ ПРОФИЛЬ</div>
          <h2 style={{ margin: "4px 0 0" }}>{stats.xp} XP</h2>
        </div>
        <button type="button" className="btn primary" onClick={onOpenBattle}>
          На арену
        </button>
      </div>

      <div className="bt-hp" style={{ marginTop: 10 }} role="progressbar" aria-valuenow={stats.xpToday} aria-valuemin={0} aria-valuemax={stats.dailyCap} aria-label="Опыт за сегодня">
        <i style={{ width: `${xpPct}%` }} />
      </div>
      <small className="muted">
        Сегодня: {stats.xpToday} / {stats.dailyCap} XP (UTC) · до лимита {xpLeft}
      </small>

      <div className="bt-stats">
        <div className="bt-stat">
          <b>{stats.battles.total}</b>
          <small>боёв</small>
        </div>
        <div className="bt-stat">
          <b>{stats.battles.wins}</b>
          <small>побед</small>
        </div>
        <div className="bt-stat">
          <b>{stats.battles.losses}</b>
          <small>поражений</small>
        </div>
        <div className="bt-stat">
          <b>{stats.battles.draws}</b>
          <small>ничьих</small>
        </div>
      </div>

      <small className="muted" style={{ display: "block", marginTop: 8 }}>
        PvE: {stats.battles.pve} · PvP: {stats.battles.pvp}
        {stats.battles.unfinished > 0 ? " · есть незавершённый бой" : ""}
      </small>

      <h3 style={{ marginTop: 18 }}>Последние матчи</h3>
      {rows.length === 0 ? (
        <p className="muted">Пока нет матчей — самое время начать первый бой.</p>
      ) : (
        <div className="bt-history">
          {rows.map((row) => (
            <div className="bt-history-row" key={row.id}>
              <span>
                <span className={`t ${row.tone}`}>{row.title}</span>{" "}
                <span className="muted">
                  {row.modeLabel} · {row.opponent}
                </span>
              </span>
              <span className="muted">{row.statusLabel === "Бой завершён" ? row.dateLabel : row.statusLabel}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
