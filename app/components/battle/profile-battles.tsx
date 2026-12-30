"use client";

import { useCallback, useEffect, useState } from "react";
import { useTelegramAuth } from "@/app/components/telegram-auth-provider";
import { fetchHistory, fetchStats } from "@/lib/battle-client/api";
import { RecordView } from "../social";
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
  const [history, setHistory] = useState<BattleHistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [statsResult, historyResult] = await Promise.all([fetchStats(), fetchHistory()]);
    setLoading(false);
    setStats(statsResult.ok ? statsResult.data : null);
    setHistory(historyResult.ok ? historyResult.data.battles : null);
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

  return <RecordView stats={loading ? null : stats} history={loading ? null : history}
    error={error} onRetry={load} onOpenBattle={onOpenBattle}/>;
}
