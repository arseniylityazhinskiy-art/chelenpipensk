/**
 * Проверка уже опубликованного адреса игры (этап C4, бесплатный вариант
 * «домашний компьютер + Tailscale Funnel»).
 *
 * Скрипт ничего не меняет: он делает несколько запросов к публичному адресу
 * и сверяет ожидаемые ответы. Секреты не нужны, cookies не отправляются.
 *
 * Использование:
 *   PUBLIC_URL=https://game-host.example-tailnet.ts.net npm run host:check
 *   node scripts/host/check-public-url.ts --url https://…
 *
 * Код возврата 0 — все проверки прошли, 1 — есть проблемы.
 */

export type DeploymentCheck = {
  name: string;
  ok: boolean;
  detail: string;
  hint?: string;
};

export type CheckOptions = {
  publicUrl: string;
  fetchImpl?: typeof fetch;
  allowHttp?: boolean;
  timeoutMs?: number;
};

const EXPECTED_TITLE = "НАШИ ЛЮДИ";
const DEFAULT_TIMEOUT_MS = 15_000;

export function normalizePublicUrl(value: string): URL {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("адрес не задан: укажите PUBLIC_URL или --url");
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`адрес не похож на URL: ${trimmed}`);
  }

  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error(
      `адрес должен быть без пути: Mini App открывается от корня (${url.origin})`,
    );
  }
  if (url.search || url.hash) {
    throw new Error("адрес не должен содержать параметры и якорь");
  }
  if (url.username || url.password) {
    throw new Error("адрес не должен содержать логин и пароль");
  }

  return new URL(url.origin);
}

function describe(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

async function request(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  return fetchImpl(url, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function checkPublicUrl(options: CheckOptions): Promise<DeploymentCheck[]> {
  const url = normalizePublicUrl(options.publicUrl);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const origin = url.origin;
  const checks: DeploymentCheck[] = [];

  if (url.protocol !== "https:" && options.allowHttp !== true) {
    checks.push({
      name: "адрес использует HTTPS",
      ok: false,
      detail: `адрес начинается с ${url.protocol}`,
      hint: "Telegram не открывает Mini App по http; для локальной проверки добавьте --allow-http",
    });
  } else {
    checks.push({
      name: "адрес использует HTTPS",
      ok: true,
      detail: origin,
    });
  }

  const page = await (async () => {
    try {
      const response = await request(fetchImpl, `${origin}/`, { method: "GET" }, timeoutMs);
      const body = await response.text();
      return { response, body, error: undefined };
    } catch (error) {
      return { response: undefined, body: "", error: describe(error) };
    }
  })();

  if (!page.response) {
    checks.push({
      name: "главная страница отвечает",
      ok: false,
      detail: `запрос не выполнен: ${page.error}`,
      hint: "Проверьте, что приложение запущено и Funnel включён (tailscale funnel status)",
    });
    return checks;
  }

  checks.push({
    name: "главная страница отвечает",
    ok: page.response.status === 200,
    detail: `GET / → ${page.response.status}`,
    ...(page.response.status === 200
      ? {}
      : { hint: "Ожидался ответ 200 от запущенного приложения Next.js" }),
  });

  checks.push({
    name: "отдаётся интерфейс игры",
    ok: page.body.includes(EXPECTED_TITLE),
    detail: page.body.includes(EXPECTED_TITLE)
      ? `в HTML есть заголовок «${EXPECTED_TITLE}»`
      : "в HTML нет ожидаемого заголовка",
    ...(page.body.includes(EXPECTED_TITLE)
      ? {}
      : { hint: "Проверьте, что запрос попал в игру, а не на страницу-заглушку туннеля" }),
  });

  const dbCheck = await (async () => {
    try {
      const response = await request(
        fetchImpl,
        `${origin}/api/db-check`,
        { method: "GET" },
        timeoutMs,
      );
      const text = await response.text();
      return { status: response.status, text, error: undefined };
    } catch (error) {
      return { status: 0, text: "", error: describe(error) };
    }
  })();

  let databaseOk = false;
  let databaseDetail = `GET /api/db-check → ${dbCheck.status}`;
  if (dbCheck.error) {
    databaseDetail = `запрос не выполнен: ${dbCheck.error}`;
  } else if (dbCheck.status === 200 && dbCheck.text.includes('"ok":true')) {
    databaseOk = true;
    databaseDetail = "база данных доступна";
  }
  checks.push({
    name: "приложение видит базу данных",
    ok: databaseOk,
    detail: databaseDetail,
    ...(databaseOk
      ? {}
      : {
          hint:
            "Ответ 503 означает, что PostgreSQL недоступен: проверьте, что сервер запущен, " +
            "переменные PG* заданы и миграции применены (npm run db:deploy)",
        }),
  });

  const me = await (async () => {
    try {
      const response = await request(
        fetchImpl,
        `${origin}/api/auth/me`,
        { method: "GET" },
        timeoutMs,
      );
      return { status: response.status, error: undefined };
    } catch (error) {
      return { status: 0, error: describe(error) };
    }
  })();

  checks.push({
    name: "закрытый API не отдаёт данные без сессии",
    ok: me.status === 401,
    detail: me.error ? `запрос не выполнен: ${me.error}` : `GET /api/auth/me → ${me.status}`,
    ...(me.status === 401
      ? {}
      : { hint: "Ожидался ответ 401: без cookie сессии игрок не должен определяться" }),
  });

  const postChecks = await (async () => {
    const results: DeploymentCheck[] = [];
    const probes: Array<{ name: string; origin?: string; hint: string }> = [
      {
        name: "POST без Origin отклоняется",
        hint: "Ответ не 403 означает отключённую проверку Origin: сверьте APP_ORIGIN с публичным адресом",
      },
      {
        name: "POST с чужим Origin отклоняется",
        origin: "https://example.invalid",
        hint: "Ответ не 403 означает, что проверка Origin принимает посторонние сайты",
      },
    ];

    for (const probe of probes) {
      try {
        const response = await request(
          fetchImpl,
          `${origin}/api/auth/logout`,
          {
            method: "POST",
            // Cookies намеренно не отправляются: проверка Origin должна
            // отклонить запрос до обработчика, сессии пользователей не затрагиваются.
            headers: probe.origin ? { Origin: probe.origin } : {},
          },
          timeoutMs,
        );
        results.push({
          name: probe.name,
          ok: response.status === 403,
          detail: `POST /api/auth/logout → ${response.status}`,
          ...(response.status === 403 ? {} : { hint: probe.hint }),
        });
      } catch (error) {
        results.push({
          name: probe.name,
          ok: false,
          detail: `запрос не выполнен: ${describe(error)}`,
        });
      }
    }

    return results;
  })();

  checks.push(...postChecks);
  return checks;
}

function readArguments(argv: string[]): { url?: string; allowHttp: boolean } {
  let url: string | undefined;
  let allowHttp = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--url") {
      url = argv[index + 1];
      index += 1;
    } else if (argument.startsWith("--url=")) {
      url = argument.slice("--url=".length);
    } else if (argument === "--allow-http") {
      allowHttp = true;
    } else if (argument === "--help" || argument === "-h") {
      console.log(
        [
          "Использование: PUBLIC_URL=https://… node scripts/host/check-public-url.ts [--url URL] [--allow-http]",
          "",
          "Проверяет, что опубликованный адрес отдаёт игру, видит базу данных,",
          "и что Origin-политика API включена. Ничего не изменяет.",
        ].join("\n"),
      );
      process.exit(0);
    }
  }

  return { url: url ?? process.env.PUBLIC_URL, allowHttp };
}

async function main(): Promise<void> {
  const { url, allowHttp } = readArguments(process.argv.slice(2));

  if (!url) {
    console.error("Укажите публичный адрес: PUBLIC_URL=https://… или --url https://…");
    process.exit(1);
  }

  let checks: DeploymentCheck[];
  try {
    checks = await checkPublicUrl({ publicUrl: url, allowHttp });
  } catch (error) {
    console.error(`Проверка не запущена: ${describe(error)}`);
    process.exit(1);
  }

  console.log(`Проверка публичного адреса: ${url}`);
  for (const check of checks) {
    console.log(`${check.ok ? "OK  " : "FAIL"} ${check.name}: ${check.detail}`);
    if (!check.ok && check.hint) console.log(`     подсказка: ${check.hint}`);
  }

  const failed = checks.filter((check) => !check.ok);
  if (failed.length > 0) {
    console.error(`Проверок не пройдено: ${failed.length} из ${checks.length}`);
    process.exit(1);
  }

  console.log(`Все проверки пройдены: ${checks.length} из ${checks.length}`);
}

const entryPoint = process.argv[1] ?? "";
if (entryPoint.endsWith("check-public-url.ts") || entryPoint.endsWith("check-public-url.js")) {
  void main();
}
