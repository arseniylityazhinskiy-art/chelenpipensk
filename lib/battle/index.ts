/**
 * Боевая система «ЧленПипенск» v3 внутри приложения.
 *
 * Точка входа для серверного кода и тестов. Утверждённые правила боя взяты из
 * tools/battle-sim-v3 без изменений, карты и редкости — из lib/catalog.json 1.5.
 */
export * from "./catalog-cards";
export * from "./config";
export * from "./engine";
export * from "./catalog";
export * from "./session";
export * from "./opponent";
// Серверная служба (./service) и HTTP-обвязка (./http) намеренно не
// реэкспортируются: они обращаются к базе и не должны попасть в клиентский бандл.
