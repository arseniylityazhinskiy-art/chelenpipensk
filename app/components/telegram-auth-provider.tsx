"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { isSignedOutInitData, rememberSignedOutInitData } from "@/lib/auth/client-logout-guard";
import {
  readTelegramAuthErrorCode,
  type TelegramAuthErrorCode,
} from "@/lib/auth/telegram-auth-errors";

export type PublicPlayer = {
  telegramId: string;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  xp: number;
};

type AuthStatus = "checking" | "authenticated" | "telegram-required" | "signed-out" | "error";
type BootstrapResult = { player: PublicPlayer } | { player: null; signedOut?: boolean };

type TelegramAuthContextValue = {
  status: AuthStatus;
  player: PublicPlayer | null;
  /** Код ошибки входа из ответа сервера; `null` — неизвестная ошибка. */
  errorCode: TelegramAuthErrorCode | null;
  retry: () => Promise<void>;
  logout: () => Promise<void>;
};

/**
 * Ошибка входа с кодом от сервера.
 *
 * Автоматических повторов нет: повтор запускается только действием
 * пользователя, поэтому «бесконечной» серии запросов с просроченной initData
 * возникнуть не может.
 */
class TelegramAuthFailure extends Error {
  readonly code: TelegramAuthErrorCode | null;

  constructor(code: TelegramAuthErrorCode | null) {
    super(code ? `Telegram sign-in failed: ${code}.` : "Telegram sign-in failed.");
    this.name = "TelegramAuthFailure";
    this.code = code;
  }
}

const TelegramAuthContext = createContext<TelegramAuthContextValue | null>(null);
let bootstrapPromise: Promise<BootstrapResult> | null = null;

function readInitData(): string {
  const telegramWindow = window as Window & {
    Telegram?: { WebApp?: { initData?: string } };
  };
  const initData = telegramWindow.Telegram?.WebApp?.initData;
  return typeof initData === "string" ? initData : "";
}

async function parsePlayerResponse(response: Response): Promise<PublicPlayer> {
  const body = (await response.json()) as { player?: PublicPlayer };
  if (
    !body.player ||
    typeof body.player.displayName !== "string" ||
    typeof body.player.telegramId !== "string"
  ) {
    throw new Error("Invalid player response.");
  }
  return body.player;
}

async function performBootstrap(): Promise<BootstrapResult> {
  const sessionResponse = await fetch("/api/auth/me", {
    credentials: "same-origin",
    cache: "no-store",
  });

  if (sessionResponse.ok) return { player: await parsePlayerResponse(sessionResponse) };
  if (sessionResponse.status !== 401) throw new Error("Unable to check the current session.");

  const initData = readInitData();
  if (!initData) return { player: null };
  let signedOutInitData = false;
  try {
    signedOutInitData = await isSignedOutInitData(initData, window.sessionStorage);
  } catch {
    signedOutInitData = await isSignedOutInitData(initData);
  }
  if (signedOutInitData) {
    return { player: null, signedOut: true };
  }

  const loginResponse = await fetch("/api/auth/telegram", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initData }),
  });

  if (!loginResponse.ok) {
    let code: TelegramAuthErrorCode | null = null;
    try {
      code = readTelegramAuthErrorCode(await loginResponse.json());
    } catch {
      code = null;
    }
    throw new TelegramAuthFailure(code);
  }
  return { player: await parsePlayerResponse(loginResponse) };
}

function getBootstrapResult(): Promise<BootstrapResult> {
  if (!bootstrapPromise) {
    const currentPromise = performBootstrap().finally(() => {
      if (bootstrapPromise === currentPromise) bootstrapPromise = null;
    });
    bootstrapPromise = currentPromise;
  }
  return bootstrapPromise;
}

export function TelegramAuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("checking");
  const [player, setPlayer] = useState<PublicPlayer | null>(null);
  const [errorCode, setErrorCode] = useState<TelegramAuthErrorCode | null>(null);

  const applyResult = useCallback((result: BootstrapResult) => {
    setErrorCode(null);
    setPlayer(result.player);
    setStatus(result.player ? "authenticated" : result.signedOut ? "signed-out" : "telegram-required");
  }, []);

  // Ошибка не должна сбрасывать уже авторизованного пользователя.
  const applyFailure = useCallback((error: unknown) => {
    setErrorCode(error instanceof TelegramAuthFailure ? error.code : null);
    setStatus((current) => (current === "authenticated" ? current : "error"));
  }, []);

  const refresh = useCallback(async () => {
    setStatus((current) => (current === "authenticated" ? current : "checking"));
    try {
      applyResult(await getBootstrapResult());
    } catch (error) {
      applyFailure(error);
    }
  }, [applyResult, applyFailure]);

  useEffect(() => {
    let active = true;
    const telegramWindow = window as Window & {
      Telegram?: {
        WebApp?: {
          ready?: () => void;
          expand?: () => void;
        };
      };
    };
    const webApp = telegramWindow.Telegram?.WebApp;
    try {
      webApp?.ready?.();
      webApp?.expand?.();
    } catch {
      // The app remains usable in browsers or older Telegram WebView versions.
    }

    void getBootstrapResult()
      .then((result) => {
        if (!active) return;
        applyResult(result);
      })
      .catch((error: unknown) => {
        if (active) applyFailure(error);
      });

    return () => {
      active = false;
    };
  }, [applyResult, applyFailure]);

  const logout = useCallback(async () => {
    setStatus("checking");
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Logout failed.");
      const initData = readInitData();
      try {
        await rememberSignedOutInitData(initData, window.sessionStorage);
      } catch {
        await rememberSignedOutInitData(initData);
      }
      setErrorCode(null);
      setPlayer(null);
      setStatus("signed-out");
    } catch {
      setStatus("error");
    }
  }, []);

  return (
    <TelegramAuthContext.Provider value={{ status, player, errorCode, retry: refresh, logout }}>
      {children}
    </TelegramAuthContext.Provider>
  );
}

export function useTelegramAuth() {
  const context = useContext(TelegramAuthContext);
  if (!context) throw new Error("useTelegramAuth must be used inside TelegramAuthProvider.");
  return context;
}
