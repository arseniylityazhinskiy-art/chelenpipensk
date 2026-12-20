/**
 * Проверка интерфейса в настоящем DOM (необязательная).
 *
 * Нужен happy-dom — он не входит в зависимости репозитория, чтобы не трогать основное приложение:
 *   npm i happy-dom --no-save
 *   node tools/battle-prototype/ui-check.mjs
 *
 * Скрипт загружает собранный dist/app.js, проходит экран выбора команды, играет 8 боёв подряд
 * и проверяет, что бой всегда завершается, очки сбрасываются и ошибок в консоли нет.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

let Window;
try {
  ({ Window } = await import("happy-dom"));
} catch {
  process.stdout.write("happy-dom не установлен — проверка интерфейса пропущена.\n");
  process.stdout.write("Установить: npm i happy-dom --no-save\n");
  process.exit(0);
}

const html = readFileSync(resolve(here, "index.html"), "utf8");
const bundle = readFileSync(resolve(here, "dist/app.js"), "utf8");

const window = new Window({ url: "http://localhost/" });
const { document } = window;
document.write(html);
window.setTimeout = (fn) => {
  fn();
  return 0;
};
window.requestAnimationFrame = (fn) => {
  fn(0);
  return 0;
};
for (const key of ["window", "document", "requestAnimationFrame", "HTMLElement", "Event"]) {
  Object.defineProperty(globalThis, key, {
    value: key === "window" ? window : window[key],
    configurable: true,
    writable: true,
  });
}
const errors = [];
window.addEventListener("error", (event) => errors.push(String(event.error ?? event.message)));
new Function("window", "document", "requestAnimationFrame", bundle)(window, document, window.requestAnimationFrame);

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const check = (message) => process.stdout.write(`  ok: ${message}\n`);

assert(document.getElementById("app").innerHTML.includes("ЧленПипенск"), "экран сборки не отрисовался");
check(`${document.querySelectorAll("[data-char]").length} карточек персонажей на экране сборки`);

document.getElementById("btn-random").click();
document.getElementById("btn-start").click();
assert(document.querySelectorAll(".card").length === 6, "на поле не 6 карточек");
check(`боевой экран: ${document.querySelector(".pool-value").textContent.trim()} очков`);

/** Играет текущий бой до результата: способность при наличии очков, цель — самый слабый враг. */
function playBattle(label) {
  let lastActions = -1;
  let stuck = 0;
  for (let guard = 0; guard < 800; guard++) {
    if (document.querySelector(".result")) break;
    const actions = globalThis.window.battlePrototype?.state?.session?.battle?.actions ?? -2;
    if (actions === lastActions) stuck += 1;
    else {
      stuck = 0;
      lastActions = actions;
    }
    if (stuck === 30) throw new Error(`${label}: интерфейс не реагирует на клики`);

    const buttons = [...document.querySelectorAll("[data-action]")];
    if (buttons.length === 0) continue;
    const special = buttons[1];
    (special && !special.disabled ? special : buttons[0]).click();
    const targetable = [...document.querySelectorAll(".card.targetable")];
    if (targetable.length === 0) continue;
    const weakest = targetable
      .map((card) => ({ card, hp: Number((card.querySelector(".hp-text")?.textContent ?? "0").split("/")[0].trim()) }))
      .sort((a, b) => a.hp - b.hp)[0];
    weakest.card.click();
  }
  const result = document.querySelector(".result");
  assert(result, `${label}: бой не завершился`);
  return result;
}

let wins = 0;
for (let battle = 1; battle <= 8; battle++) {
  const result = playBattle(`бой ${battle}`);
  const title = result.querySelector("h2").textContent.trim();
  if (title === "Победа") wins += 1;
  if (battle === 1) check(`первый бой: ${title}, ${document.querySelectorAll(".log-line").length} строк журнала`);
  if (battle < 8) {
    document.getElementById("btn-again").click();
    assert(document.querySelector(".battle"), "«Ещё бой» не начал новый бой");
    assert(document.querySelector(".pool-value").textContent.includes("30"), "очки не сбросились к старту");
  }
}
check(`8 боёв подряд: побед ${wins}, поражений ${8 - wins}`);

document.getElementById("btn-team").click();
assert(document.querySelector(".setup"), "не вернулись к выбору команды");
check("возврат к выбору команды работает");
assert(errors.length === 0, `ошибки в консоли: ${errors.join("; ")}`);
check("ошибок в консоли нет");
