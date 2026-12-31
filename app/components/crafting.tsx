"use client";

import { useRef, useState } from "react";
import { cards } from "@/lib/characters";
import { craftCost, craftOptions } from "@/lib/game/craft-rules";
import { CardFace } from "./card-face";
import { Reveal } from "./pack-stage";
import { getRarityColor } from "./card-rarity-label";
import s from "./crafting.module.css";

type Stock = { id: string; quantity: number };
type Pending = { requestId: string; cardId: string };
type Props = { stock: Stock[] } & (
  | { demo: true; exchange: (source: string, reward: string) => void }
  | { demo?: false; account: string; refresh: () => Promise<void> }
);

export function Crafting(props: Props) {
  const storageKey = props.demo ? null : "craft.pending." + props.account;
  const [pending, setPending] = useState<Pending | null>(() => {
    if (!storageKey || typeof window === "undefined") return null;
    try {
      const attempt = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      return attempt?.requestId && craftOptions(attempt.cardId).length ? attempt : null;
    } catch { return null; }
  });
  const [choice, choose] = useState("");
  const [reward, show] = useState("");
  const [error, warn] = useState("");
  const [busy, setBusy] = useState(false);
  const guard = useRef(false);
  const [restored] = useState(Boolean(pending));
  const eligible = props.stock.filter(c => c.quantity >= craftCost && craftOptions(c.id).length);
  async function submit(cardId: string) {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    warn("");
    try {
      if (props.demo) {
        const target = craftOptions(cardId)[0].id;
        props.exchange(cardId, target);
        show(target);
        return;
      }
      // Keep the same key across lost responses, navigation and reloads in this tab.
      const attempt = pending ?? { cardId, requestId: crypto.randomUUID() };
      try { sessionStorage.setItem(storageKey!, JSON.stringify(attempt)); }
      catch { warn("Запрос не отправлен. Разреши хранение данных в браузере."); return; }
      setPending(attempt);
      const response = await fetch("/api/game/craft", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(attempt),
      });
      const data = await response.json();
      if (!response.ok && !["invalid-card","insufficient","request-conflict"].includes(data.code)) {
        warn(response.status === 429 ? "Слишком много запросов. Повтори позже." : "Не удалось подтвердить обмен.");
        return;
      }
      if (response.ok && (data.cardId !== cardId || !craftOptions(cardId).some(c=>c.id===data.rewardId))) {
        warn("Проверь результат обмена повторно.");
        return;
      }
      await props.refresh();
      sessionStorage.removeItem(storageKey!);
      setPending(null);
      if (response.ok) show(data.rewardId);
      else warn(data.code === "insufficient" ? "Уже не хватает копий. Коллекция обновлена." : "Обмен отклонён. Проверь карту.");
    } catch {
      warn("Связь прервалась. Повтори тот же запрос для проверки результата.");
    } finally {
      choose("");
      guard.current = false;
      setBusy(false);
    }
  }

  return <details id="collection-craft" tabIndex={-1} open={restored} className={s.forge}>
    <summary>Крафт · 3 → 1 <span>Доступно карт: {eligible.length}</span></summary>
    <p>Три одинаковые карты в обмен на одну случайную следующей редкости. Может выпасть знакомая карта. Легендарные обменять нельзя.</p>
    {props.demo && <p>Демо · фиксированный пример, без сохранения.</p>}
    {error && <p role="alert">{error}</p>}
    {pending ? <div role="status">
      <p>{cards.find(c=>c.id===pending.cardId)?.name} · {busy ? "Проверяем обмен…" : "Результат не подтверждён"}</p>
      <button disabled={busy} onClick={()=>submit(pending.cardId)}>Повторить без двойного списания</button>
    </div> : !eligible.length ? <p>Пока нечего обменять. Собери хотя бы 3 экземпляра одной нелегендарной карты.</p> :
      eligible.map(({id,quantity})=>{
        const card = cards.find(c=>c.id===id)!;
        const next = craftOptions(id)[0];
        return <article key={id} id={"craft-" + id} tabIndex={-1} data-source={id}>
          <div className={s.line}>
            <div><CardFace id={id} mode="portrait"/></div>
            <div><b>{card.name}</b><small>{card.characterName} · ×{quantity}</small></div>
          </div>
          <p><b style={{color:getRarityColor(card.rarity)}}>3 × {card.rarityName}</b> →{" "}
            <b style={{color:getRarityColor(next.rarity)}}>1 × {next.rarityName}</b></p>
          {choice===id ? <>
            <p role="status">Останется: {quantity-craftCost}. {quantity===craftCost &&
              "Карта останется открытой, но уйдёт из колоды. Вызов без нужной карты или с неполной колодой отменится. Для новых боёв снова получи карту."}</p>
            <button disabled={busy} onClick={()=>submit(id)}>Обменять 3 копии</button>
            <button disabled={busy} onClick={()=>choose("")}>Отмена</button>
          </> : <button disabled={busy} onClick={()=>choose(id)}>Выбрать для обмена</button>}
        </article>;
      })}
    {reward && <Reveal id={reward} craft demo={props.demo} onClose={()=>show("")}/>}
  </details>;
}

export function CopyCount({quantity}: {quantity: number}) {
  return <span className={s.count} data-count={quantity}>
    <b aria-label={`Количество экземпляров: ${quantity}`}>×{quantity}</b>
    {quantity === 0 && <span>Нет в наличии</span>}
  </span>;
}

export function CraftStatus({id, quantity, stale, onReturn}: Stock & {stale?: boolean; onReturn?: () => void}) {
  const target = craftOptions(id)[0];
  const missing = craftCost - quantity;

  function goToCraft() {
    onReturn?.();
    // Preview replaces the detail screen with the collection on return.
    requestAnimationFrame(() => {
      const panel = document.getElementById("collection-craft");
      if (!(panel instanceof HTMLDetailsElement)) return;
      panel.open = true;
      const destination = document.getElementById("craft-" + id) ?? panel;
      // Focus the row, never a spend button (including a pending retry).
      destination.focus({preventScroll:true});
      destination.scrollIntoView({block:"center", behavior:"instant"});
    });
  }

  return <section className={s.status} aria-label="Обмен карты" aria-live="polite">
    <strong>Обмен {craftCost} → 1</strong>
    {stale ? <p>Обнови коллекцию, чтобы проверить остаток и доступность обмена.</p> : <>
      <p>Экземпляров: {quantity}{quantity === 0 && " · Нет в наличии"}</p>
      {!target ? <b>Максимальная редкость · обмен недоступен</b> : <>
        <p>Случайная карта · <b style={{color:getRarityColor(target.rarity)}}>{target.rarityName}</b></p>
        {missing > 0 ? <b>Обмен недоступен · не хватает {missing} {missing === 1 ? "копии" : "копий"}</b> :
          <>
            <b>Обмен доступен · останется {quantity - craftCost}</b>
            <button type="button" onClick={goToCraft}>Перейти к обмену</button>
          </>}
      </>}
    </>}
  </section>;
}
