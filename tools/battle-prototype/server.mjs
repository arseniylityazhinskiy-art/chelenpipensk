/**
 * Локальный статический сервер для прототипа. Без зависимостей.
 *
 * Запуск: node tools/battle-prototype/server.mjs [порт]
 * Затем откройте http://localhost:5180
 */
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] ?? process.env.PORT ?? 5180);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const requested = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const fullPath = resolve(join(here, normalize(requested)));
    if (!fullPath.startsWith(resolve(here) + sep)) {
      response.writeHead(403).end("403");
      return;
    }
    const info = await stat(fullPath).catch(() => null);
    if (!info || !info.isFile()) {
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Не найдено: " + requested);
      return;
    }
    response.writeHead(200, {
      "content-type": MIME[extname(fullPath)] ?? "application/octet-stream",
      "cache-control": "no-cache",
    });
    createReadStream(fullPath).pipe(response);
  } catch (error) {
    response.writeHead(500, { "content-type": "text/plain; charset=utf-8" }).end("Ошибка сервера: " + String(error));
  }
});

server.listen(port, "0.0.0.0", () => {
  process.stdout.write(`Прототип боя запущен: http://localhost:${port}\n`);
  process.stdout.write("Остановить: Ctrl+C\n");
});
