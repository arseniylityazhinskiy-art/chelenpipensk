"use client";

import { telegramAuthErrorInfo } from "@/lib/auth/telegram-auth-errors";
import { useTelegramAuth } from "./telegram-auth-provider";

export function TelegramAuthPanel() {
  const { status, player, errorCode, retry, logout } = useTelegramAuth();

  if (status === "checking") return <p className="muted">Проверяем сессию…</p>;

  if (status === "authenticated" && player) {
    return (
      <div>
        <p><strong>{player.displayName}</strong></p>
        {player.username && <p className="muted">@{player.username}</p>}
        <p className="muted">Telegram ID: {player.telegramId}</p>
        <p className="muted">Игровые наборы и коллекция загружаются отдельно с сервера. Жетоны пока не заведены в схеме игры.</p>
        <p className="muted">Опыт: {player.xp}</p>
        <button className="btn" type="button" onClick={() => void logout()}>
          Выйти
        </button>
      </div>
    );
  }

  if (status === "signed-out") {
    return <p className="muted">Вы вышли из аккаунта. Чтобы войти снова, заново откройте игру в Telegram.</p>;
  }

  if (status === "telegram-required") {
    return (
      <div>
        <p className="muted">Открой игру внутри Telegram Mini App, чтобы войти.</p>
        <button className="btn" type="button" onClick={() => void retry()}>
          Проверить снова
        </button>
      </div>
    );
  }

  const error = telegramAuthErrorInfo(errorCode);

  return (
    <div>
      <p className="muted">{error.message}</p>
      {error.hint && <p className="muted">{error.hint}</p>}
      {error.canRetry && (
        <button className="btn" type="button" onClick={() => void retry()}>
          Повторить
        </button>
      )}
    </div>
  );
}
