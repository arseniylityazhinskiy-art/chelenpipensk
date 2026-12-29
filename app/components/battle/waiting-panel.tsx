"use client";

import { CardFace } from "@/app/components/card-face";

import { useEffect, useState } from "react";
import { remainingLabel } from "@/lib/battle-client/view-model";
import { buildBattleInviteLink, buildTelegramShareLink } from "@/lib/battle-client/invite";
import type { BattleView } from "@/lib/battle-client/types";

type WaitingPanelProps = {
  view: BattleView;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onRefresh: () => void;
};

/** Ожидание соперника в PvP: таймер, ссылка-приглашение и понятная отмена. */
export function WaitingPanel({ view, busy, error, onCancel, onRefresh }: WaitingPanelProps) {
  const [now, setNow] = useState(() => Date.now());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = remainingLabel(view.expiresAt, now);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const invite = origin ? buildBattleInviteLink(origin, view.id) : "";
  const share = invite ? buildTelegramShareLink(invite) : "";

  const copy = async () => {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="bt">
      <div className="bt-card">
        <div className="bt-title">
          <div>
            <div className="bt-kicker">PvP · вызов создан</div>
            <h2>Ждём соперника</h2>
          </div>
          {remaining && <span className="bt-timer">{remaining}</span>}
        </div>

        <p className="bt-muted" style={{ lineHeight: 1.6 }}>
          Отправь ссылку другу — он откроет игру, выберет состав и встанет в пару. Если никто не
          присоединится, вызов истечёт сам, и ты снова сможешь начать бой.
        </p>

        {error && (
          <div className="bt-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="bt-row">
          <button type="button" className="bt-btn primary" onClick={() => void copy()} disabled={!invite}>
            {copied ? "Ссылка скопирована" : "Скопировать ссылку"}
          </button>
          {share && (
            <a className="bt-btn" href={share} target="_blank" rel="noreferrer">
              Поделиться в Telegram
            </a>
          )}
          <button type="button" className="bt-btn ghost" onClick={onRefresh} disabled={busy}>
            Проверить соперника
          </button>
          <button type="button" className="bt-btn danger" onClick={onCancel} disabled={busy}>
            Отменить вызов
          </button>
        </div>

        {invite && (
          <p className="bt-muted" style={{ marginBottom: 0, fontSize: 11, wordBreak: "break-all" }}>
            {invite}
          </p>
        )}
      </div>

      <div className="bt-card tight">
        <div className="bt-kicker">Твой состав</div>
        <div className="bt-slots" style={{ marginTop: 8 }}>
          {[...view.teams.a, ...view.teams.b].map((fighter) => (
            <span className="bt-effect buff" key={fighter.uid}>
              <CardFace id={fighter.cardId} mode="portrait" />
              {fighter.name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
