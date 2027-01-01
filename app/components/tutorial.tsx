"use client";

import { basicDamage } from "@/lib/battle/v11/cards";
import {useEffect, useRef, useState} from "react";
import {readInvite} from "@/lib/battle-client/invite";
import {activeFighter, cardOf, DEFENSE_REDUCTION, EFFECT_TURNS, effectiveAtk, effectiveSpd, OD_PER_TURN} from "@/lib/battle/v11/engine";
import {initialLesson, lessonCards, restoreLesson, trainingBattle, type Lesson} from "@/lib/game/training";
import {CardFace, CardStat} from "./card-face";
import {SealedPack} from "./pack-stage";
import s from "./tutorial.module.css";

type Props = {account?:string; home:boolean; profile:boolean};
const endpoint = "/api/game/tutorial";

async function check(account:string) {
  const response = await fetch(endpoint,{cache:"no-store"});
  if (!response.ok) throw Error();
  const state = await response.json();
  if (state.account !== account || typeof state.busy !== "boolean") throw Error();
  return state;
}

// Mount once per authenticated profile. Without an account the preview stays offline.
export function Tutorial({account,home,profile}:Props) {
  const key = account ? "practice.v1."+account : null;
  const [lesson,setLesson] = useState<Lesson|null>(null);
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [failure,setFailure] = useState(false);
  const [confirm,setConfirm] = useState(false);
  const checked = useRef(false);
  const request = useRef(0);
  useEffect(()=>()=>{request.current++;},[home,profile]);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(()=>{
    if (!account || !key || !home || checked.current || readInvite()) return;
    let current = true;
    void check(account).then(state=>{
      if (!current || readInvite()) return;
      checked.current = true;
      if (state.busy) return;
      // A manually started replay may resume on refresh in this tab only.
      if (!state.pending) {
        try {
          const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
          if (entry?.type !== "reload" || !sessionStorage.getItem(key)) return;
        } catch { return; }
      }
      let stored = null;
      try { stored = localStorage.getItem(key); } catch {}
      setLesson(restoreLesson(stored));
    }).catch(()=>{}); // If availability is unknown, never cover the game.
    return ()=>{current=false;};
  },[home,key,account]);

  const open = !!lesson;
  useEffect(()=>{
    const el=dialog.current;
    if (!open || !el) return;
    el.showModal();
    return ()=>el.close();
  },[open]);
  useEffect(()=>{
    title.current?.focus({preventScroll:true});
    dialog.current?.scrollTo(0,0);
  },[lesson?.step,confirm]);

  function advance(next:Lesson) {
    setLesson(next);
    if (key) {
      try {localStorage.setItem(key,JSON.stringify(next));} catch {}
    }
  }

  async function replay() {
    const revision=++request.current;
    setNotice("");
    setBusy(true);
    try {
      const state = account ? await check(account) : null;
      if (revision !== request.current) return;
      if (state?.busy) {
        setNotice("Сначала закончи бой или отмени вызов на арене.");
        return;
      }
      checked.current=true;
      if (key) {
        try {sessionStorage.setItem(key,"replay");} catch {}
      }
      advance(initialLesson);
    } catch {
      setNotice("Не удалось проверить арену. Попробуй ещё раз.");
    } finally {setBusy(false);}
  }

  async function exit() {
    if (busy) return;
    setBusy(true);
    try {
      if (account) {
        const response = await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({account,status:lesson?.step==="result"?"completed":"skipped"})});
        if (!response.ok) throw Error();
      }
      if (key) {
        try {localStorage.removeItem(key);} catch {}
      }
      closeLesson();
    } catch {setFailure(true);}
    finally {setBusy(false);}
  }

  function closeLesson() {
    if (key) {
      try {sessionStorage.removeItem(key);} catch {}
    }
    setLesson(null);
    setConfirm(false);
    setFailure(false);
  }

  const step=lesson?.step;
  const stage=step==="pack"||step==="reveal"?1:step==="team"?2:3;
  return <>
    {(profile || (!account && home)) && <div className={s.launch}>
      <button disabled={busy} onClick={replay}>{account?"Повторить обучение":"Пройти обучение"}</button>
      {notice && <p role="status">{notice}</p>}
    </div>}
    {lesson && <dialog ref={dialog} className={s.lesson} aria-labelledby="lesson-title"
      onCancel={e=>{e.preventDefault();if(!busy)setConfirm(!confirm);}}>
      <header><strong>Тренировка · {stage}/3</strong>
        {!confirm && !failure && <button disabled={busy} onClick={()=>setConfirm(true)}>Пропустить</button>}
      </header>
      <progress max={3} value={stage} aria-label="Этап обучения"/>
      <h2 tabIndex={-1} id="lesson-title" ref={title}>{failure?"Нет связи с игрой":confirm?"Выйти из обучения?":
        stage===1?"Первый набор":stage===2?"Собери тройку":step==="result"?"Итог тренировки":"Твой первый бой"}</h2>
      {failure ? <>
        <p role="alert">Статус не сохранён. Обучение может открыться снова.</p>
        <button disabled={busy} onClick={exit}>Повторить сохранение</button>
        <button disabled={busy} onClick={closeLesson}>Закрыть без сохранения</button>
      </> : confirm ? <>
        <p>В профиле можно начать заново. Реальные карты и наборы останутся у тебя.</p>
        <button className={s.primary} onClick={()=>setConfirm(false)} disabled={busy}>Продолжить обучение</button>
        <button onClick={exit} disabled={busy}>Выйти из обучения</button>
      </> : <div key={step} className={s.stage}>
        {step==="pack" ? <>
          <p>В наборе одна карта. Попробуй открыть учебный набор. Все твои стартовые наборы останутся у тебя.</p>
          <SealedPack/>
          <button className={s.primary} onClick={()=>advance({...lesson,step:"reveal"})}>Открыть учебный набор</button>
        </> : step==="reveal" ? <>
          <div className={s.reward}><CardFace mode="detail" id={lessonCards[0]}/></div>
          <p>«{cardOf(lessonCards[0]).name}» — учебная карта. Сердце показывает здоровье, меч — урон обычного удара, молния — скорость.</p>
          <button className={s.primary} onClick={()=>advance({...lesson,step:"team"})}>Собрать команду</button>
        </> : step==="team" ? <>
          <p>К новой карте добавили двух союзников. Выбери всех троих. Повторное нажатие снимает выбор.</p>
          {lessonCards.map(id=>{
            const card=cardOf(id);
            const chosen=lesson.team.includes(id);
            return <button className={s.pick} key={id} aria-pressed={chosen}
              onClick={()=>advance({...lesson,team:chosen?lesson.team.filter(c=>c!==id):[...lesson.team,id]})}>
              <CardFace mode="portrait" id={id}/>
              <span>{card.characterName}<span className={s.stats}><CardStat stat="HP" value={card.hp}/>
                <CardStat stat="ATK" value={basicDamage(card.atk)}/><CardStat stat="SPD" value={card.spd}/></span></span>
              <b aria-hidden>{chosen?"✓":"+"}</b>
            </button>;
          })}
          <p role="status">В команде {lesson.team.length} из 3</p>
          <button disabled={lesson.team.length!==3} className={s.primary}
            onClick={()=>advance({...lesson,step:"ability"})}>Начать тренировку</button>
        </> : <Practice lesson={lesson} advance={advance}/>}
        {step==="result" && <button className={s.primary} disabled={busy} onClick={exit}>Завершить обучение</button>}
        <small>Учебные карты · без трат, опыта и наград</small>
      </div>}
    </dialog>}
  </>;
}

function Practice({lesson,advance}:{lesson:Lesson;advance:(value:Lesson)=>void}) {
  const {step}=lesson;
  const state=trainingBattle(lesson);
  const actor=activeFighter(state);
  const card=cardOf(lessonCards[0]);
  const [speed,burn]=card.ability.steps;
  const sides=[1,0] as const;
  return <>
    <strong role="status">{step==="result"?state.winner===0?"Победа":state.winner===1?"Поражение":"Ничья":
      step==="finish"?"Защита включена":actor?.characterName+" · "+state.od+" ОД"}</strong>
    {step==="ability" && <p>Победи всех троих. У бойца {OD_PER_TURN} очка действия на ход. «{card.name}» ускорит команду и подожжёт врагов. Перезарядка — {card.ability.cooldown} хода этого бойца.</p>}
    {step==="attack" && <p>Скорость +{speed.value}, огонь наносит {burn.value} урона в начале хода цели. Оба эффекта длятся {EFFECT_TURNS} хода цели. Выбери врага для атаки за 1 ОД.</p>}
    {step==="defend" && <p>Удар прошёл. Потрать последнее очко на защиту. Она уменьшает следующее попадание на {DEFENSE_REDUCTION*100}% и снимается.</p>}
    {step==="finish" && <p>Ход закончен. Остальные ходы пройдут автоматически. Обе команды будут атаковать.</p>}
    {step==="result" && <p>Раунд {state.round}. У соперника не осталось бойцов. Теперь открой настоящие наборы и выбери трёх бойцов из коллекции. Повторить урок можно в профиле.</p>}
    {sides.map(side=><section key={side}>
      <small>{side?"Соперник":"Твоя команда"}</small>
      <div className={s.line}>{Object.values(state.fighters).filter(f=>f.side===side).map(f=>{
        const target=side===1 && step==="attack" && f.alive;
        const content=<>
          <CardFace mode="portrait" id={f.cardId}/>
          <b>{f.characterName.split(" ")[0]}</b>
          <CardStat stat="HP" value={f.hp} max={f.maxHp}/>
          {f.alive && <span className={s.stats}><CardStat stat="ATK" value={basicDamage(effectiveAtk(f))}/><CardStat stat="SPD" value={effectiveSpd(f)}/></span>}
          <small>{!f.alive?"Выбыл":f.defending?"Защита":f.effects.map(e=>e.id==="burn"?"Огонь":"Скорость").join(" ")}</small>
        </>;
        return target?<button key={f.uid} aria-label={"Атаковать · "+f.characterName+", здоровье "+f.hp+" из "+f.maxHp}
          onClick={()=>advance({...lesson,step:"defend",target:f.uid})}>{content}</button>:
          <div key={f.uid} data-active={actor?.uid===f.uid && step!=="finish"}>{content}</div>;
      })}</div>
    </section>)}
    {step==="ability" && <button className={s.primary} onClick={()=>advance({...lesson,step:"attack"})}>Способность · {card.ability.cost} ОД</button>}
    {step==="defend" && <button className={s.primary} onClick={()=>advance({...lesson,step:"finish"})}>Защита · 1 ОД</button>}
    {step==="finish" && <button className={s.primary} onClick={()=>advance({...lesson,step:"result"})}>Разыграть оставшиеся ходы</button>}
  </>;
}
