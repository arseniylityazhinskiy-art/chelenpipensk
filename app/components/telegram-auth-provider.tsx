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
  retry: () => Promise<void>;
  logout: () => Promise<void>;
};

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

  if (!loginResponse.ok) throw new Error("Telegram sign-in failed.");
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

  const refresh = useCallback(async () => {
    setStatus("checking");
    try {
      const result = await getBootstrapResult();
      setPlayer(result.player);
      setStatus(result.player ? "authenticated" : result.signedOut ? "signed-out" : "telegram-required");
    } catch {
      setStatus("error");
    }
  }, []);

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
        setPlayer(result.player);
        setStatus(result.player ? "authenticated" : result.signedOut ? "signed-out" : "telegram-required");
      })
      .catch(() => {
        if (active) setStatus("error");
      });

    return () => {
      active = false;
    };
  }, []);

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
      setPlayer(null);
      setStatus("signed-out");
    } catch {
      setStatus("error");
    }
  }, []);

  return (
    <TelegramAuthContext.Provider value={{ status, player, retry: refresh, logout }}>
      {children}
    </TelegramAuthContext.Provider>
  );
}

export function useTelegramAuth() {
  const context = useContext(TelegramAuthContext);
  if (!context) throw new Error("useTelegramAuth must be used inside TelegramAuthProvider.");
  return context;
}
