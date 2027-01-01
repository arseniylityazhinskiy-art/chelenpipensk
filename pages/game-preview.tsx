import { Friends, Profile, RecordView } from "@/app/components/social";
import type { BattleHistoryEntry } from "@/lib/battle-client/types";
import { DeckEditor, RestNote, type DeckFilters } from "@/app/components/battle/deck-editor";
import { TEAM_SIZE, toggleRosterCard } from "@/lib/battle-client/roster";
import { DECK_MINIMUM_SIZE, DECK_MAXIMUM_SIZE, isDeckReady } from "@/lib/game/deck-rules";
import { DemoPacks, useSectionMotion } from "@/app/components/pack-stage";
import pack from "@/app/components/pack-stage.module.css";
import { CollectionCatalog } from "@/app/components/collection-catalog";
import { CopyCount, Crafting, CraftStatus } from "@/app/components/crafting";
import { CollectionHeader, RarityGuide, BattleHall, type Mode } from "@/app/components/game-sections";
import sections from "@/app/components/game-sections.module.css";
import { Tutorial } from "@/app/components/tutorial";
import { GameHeader, GameHome, GameNavigation, type Screen } from "@/app/components/game-menu";
import Head from "next/head";
import type { GetServerSideProps } from "next";
import { useState } from "react";
import { AbilityCard } from "@/app/components/ability-card";
import { CardFace } from "@/app/components/card-face";
import { inviteLabels } from "@/lib/battle-client/invite";
import { TeamPicker } from "@/app/components/battle/team-picker";
import { BattleArena } from "@/app/components/battle/battle-arena";
import { battleStyles } from "@/app/components/battle/battle-styles";
import { BattleResult } from "@/app/components/battle/battle-result";
import { useComputerPlayback } from "@/app/components/battle/computer-playback";
import { computerExample, localView, resultExample } from "@/app/components/preview/local-match";
import { cards } from "@/lib/characters";
import { createBattle, applyAction } from "@/lib/battle/v11/engine";
import type { BattleState } from "@/lib/battle/v11/types";
import type { DeckCard } from "@/lib/battle-client/types";
import css from "@/app/components/preview/demo.module.css";

// Pages Router deliberately avoids mounting the Telegram provider in app/layout.
export const getServerSideProps: GetServerSideProps = async ({res}) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") {
    return { notFound: true };
  }
  return { props: {} };
};

const pool = cards.filter(c => ["C005","C008","C011","C017","C022","C029","C034","C038"].includes(c.id));
const demoRest = (id:string) => id==="C005" ? 2 : id==="C008" ? 1 : 0;

const scenes = [
  {name:"Две цели · ожидание", teamA:["C065","C009","C026"]},
  {name:"Огонь и скорость", teamA:["C005","C010","C026"]},
  {name:"Яд и ослабление", teamA:["C043","C002","C021"]},
  {name:"Лечение и щит", teamA:["C074","C002","C026"], wounded:true},
];

function practice(scene:typeof scenes[number]) {
  const state = createBattle({
    seed:"practice", teamA:scene.teamA, teamB:[scene.wounded?"C065":"C011","C006","C036"],
  });
  if (scene.wounded) {
    const actor = state.activeUid!;
    applyAction(state,actor,{kind:"attack",target:"0-1"});
    if (state.activeUid===actor) applyAction(state,actor,{kind:"pass"});
  }
  return state;
}

export default function GamePreview() {
  const [returnDeck,setReturnDeck] = useState<DeckFilters>();
  const [team, setTeam] = useState<DeckCard[]>([]);
  const [inventory,setInventory] = useState(()=>pool.map((card,i)=>({...card,quantity:i===1?3:1})));
  const [rosterCards, setRosterCards] = useState(()=>pool.slice(0,DECK_MINIMUM_SIZE));
  const deck = {
    cards:rosterCards.map((card,index)=>({...card,position:index+1,restRemaining:demoRest(card.id)})), collection:inventory.map(c=>({...c,restRemaining:demoRest(c.id)})),
    count:rosterCards.length, minimumSize:DECK_MINIMUM_SIZE, maximumSize:DECK_MAXIMUM_SIZE,
    isReady:isDeckReady(rosterCards.length),
  };
  const [example, setExample] = useState<"pve" | "pvp" | "timeout" | "loss" | "draw" | null>(null);
  const [match, setMatch] = useState<BattleState | null>(null);
  const [screen, setScreen] = useState<Screen>("home");
  const content = useSectionMotion(screen);
  const [packs,setPacks] = useState(3);
  const [detail, setDetail] = useState<typeof cards[number] | null>(null);
  const [sample,setAlbum] = useState(()=>pool.map((card,i)=>({...card,quantity:i===0?2:1})));
  const album=returnDeck ? inventory : sample;
  const [error, setError] = useState<string | null>(null);
  const [tab,setTab] = useState<"owned"|"catalog">("owned");
  const [host,setHost] = useState<string[]>([]);
  const [invitation,setInvitation] = useState<keyof typeof inviteLabels | "choose">("own");
  const [mode,setMode] = useState<Mode | null>(null);
  const [computer, setComputer] = useState<ReturnType<typeof localView> | null>(null);
  const { playback, play, skip } = useComputerPlayback(computer);
  function showComputer() {
    navigate("battle");
    const payload = computerExample();
    setComputer(payload.battle);
    play(payload, payload.computerSteps[0].turnNo);
  }
  function navigate(next: Screen, filters?: DeckFilters) {
    setReturnDeck(filters);
    skip();
    setComputer(null);
    setScreen(next);
    setMode(null);
    setHost([]);
    setInvitation("own");
    setDetail(null);
    setMatch(null);
    setExample(null);
    setError(null);
    window.scrollTo(0,0);
  }
  const report = match?.status === "finished" ? localView(match) : null;
  if (report && example) {
    report.mode = example === "pve" ? "pve" : "pvp";
    report.packReward = example === "pve" ? 1 : example === "pvp" ? 2 : 0;
    if (example === "timeout" && report.summary) report.summary.endedBy = "timeout";
  }
  const collection = () => navigate("collection");
  const roster = () => navigate("battle");
  function renderCard(card:typeof cards[number],quantity:number) {
    return <button key={card.id} onClick={()=>{setDetail(card);window.scrollTo(0,0);}}>
      <CardFace id={card.id}/>
      <strong>{card.name}</strong><br/>{card.characterName} · {card.rarityName}
      <CopyCount quantity={quantity}/><RestNote remaining={demoRest(card.id)}/>
    </button>;
  }
  return <main className={css.demo} lang="ru">
    <Head>
      <title>Карточки · Тестовая игра</title>
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    </Head>
    <style>{battleStyles}</style>
    <GameHeader accountLabel="Профиль · демо" onOpen={navigate} />
    <div className={css.banner}>Тестовый режим · Без аккаунта, сохранения и наград</div>
    <Tutorial home={screen==="home"} profile={screen==="profile"}/>
    <div ref={content}>
    {computer ? <>
      <div className={css.tabs}>
        <button onClick={showComputer}>Повторить показ</button>
        <button onClick={()=>navigate("home")}>На главную</button>
      </div>
      <p>Ходы ИИ · Вы пропустили ход. Следите за подсветкой целей.</p>
      {playback ? <BattleArena view={playback.view} playback={playback} onSkip={skip}
        busy hint={null} error={null} onMove={()=>{}} onRefresh={skip} onResign={roster}/>
        : <BattleResult demo view={computer} stats={null} busy={false}
            onAgain={showComputer} onHub={roster} onHome={()=>navigate("home")}/>}
    </> : screen === "home" ? <><div className={css.tabs}>
      <button onClick={showComputer}>Ходы ИИ</button>
      <button onClick={roster}>Состав и бой</button>
    </div><GameHome packCount={packs} preview onOpen={navigate} /><RarityGuide /></> : <>
      <div className={css.tabs} role="group" aria-label="Режимы демо">
        <button aria-pressed={screen === "collection"} onClick={collection}>Коллекция</button>
        <button aria-pressed={screen === "battle"} onClick={roster}>Состав и бой</button>
      </div>
    {screen==="collection" && returnDeck && <button onClick={()=>navigate("team",returnDeck)}>← К колоде</button>}
    {screen==="team" ? <>
      <h2>Моя колода · демо</h2>
      <p>Изменения действуют до перезагрузки. Удалённая карта покидает и тестовую тройку.</p>
      <DeckEditor deck={deck} initial={returnDeck} onCollection={filters=>navigate("collection",filters)} onBattle={roster} onChange={(method,id)=>{
        const card=inventory.find(c=>c.id===id && c.quantity>0);
        if (!card) return;
        if (method==="DELETE") {
          setRosterCards(current=>current.filter(c=>c.id!==id));
          setTeam(current=>current.filter(c=>c.id!==id));
        } else {
          setRosterCards(current=>current.some(c=>c.id===id) ? current : [...current,card]);
        }
      }}/>
    </> : screen==="packs" ? <DemoPacks onReveal={()=>setPacks(n=>Math.max(0,n-1))}/>
    : screen==="friends" ? <Friends demo onOpenBattle={roster}/>
    : screen==="profile" ? <DemoRecord onBattle={roster}/>
    : match ? report ?
      <BattleResult demo view={report} stats={null} busy={false}
        onAgain={()=>{roster();setMode("pve");}} onHub={roster} onHome={()=>navigate("home")}/>
    : <>
      <p aria-live="polite">Вы играете за обе стороны. Сейчас ходит состав {match.activeUid && match.fighters[match.activeUid].side ? "Б" : "А"}.</p>
      <BattleArena view={localView(match)} busy={false} hint={null} error={error}
        onMove={async (kind,target,allyTarget) => {
          if (!match.activeUid) return;
          try {
            const next = structuredClone(match);
            applyAction(next, match.activeUid, kind === "attack" ? {kind,target:target!}
              : kind === "ability" ? {kind,target,allyTarget} : {kind});
            // Only the demo simulates transport latency. Ignore abandoned scenes.
            setError(null);
            await new Promise(resolve=>window.setTimeout(resolve,match.fighters["0-0"].cardId==="C065" ? 1400 : 380));
            setMatch(current=>current===match ? next : current);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Ход недоступен");
          }
        }}
        onRefresh={() => setError(null)} onResign={roster} />
    </> : screen === "battle" ? !mode ?
      <section className={sections.hall}>
        <div className={css.tabs}><button onClick={showComputer}>Ходы ИИ</button><button onClick={()=>navigate("team")}>Моя колода</button></div>
        <BattleHall preview busy={false} onChoose={setMode} />
        <div className={pack.stock}>
          <h3>Финал боя · демо</h3>
          <p>Тестовые бои за состав А. Без аккаунта, опыта и наград.</p>
          {(["pve","pvp","loss","draw","timeout"] as const).map(outcome=>
            <button key={outcome} onClick={()=>{
              setExample(outcome);
              setMatch(resultExample(outcome === "draw" || outcome === "loss" ? outcome : "win"));
              window.scrollTo(0,0);
            }}>{{pve:"Победа PvE",pvp:"Победа PvP",loss:"Поражение",draw:"Ничья",timeout:"Таймаут соперника"}[outcome]}</button>
          )}
          <h3>Практика эффектов</h3>
          <p>Выбери сцену и нажми «Способность». Для лечения выбери раненого союзника.</p>
          {scenes.map(scene=><button key={scene.name} onClick={()=>{
            setMatch(practice(scene));
            window.scrollTo(0,0);
          }}>{scene.name}</button>)}
        </div>
      </section>
    : mode==="pvpFriend" && host.length && invitation !== "choose" ?
      <section className={sections.hall}>
        <div className={pack.stock}>
          <h3 role="status">{inviteLabels[invitation]}</h3>
          <p>Демо · 10 минут на принятие. Ссылки и сообщения не отправляются.</p>
          {invitation==="own" && <button onClick={()=>setInvitation("open")}>Открыть как друг</button>}
          {invitation==="open" && <button onClick={()=>setInvitation("choose")}>Выбрать тройку</button>}
          {(["expired","cancelled","taken"] as const).map(state=>
            <button key={state} onClick={()=>setInvitation(state)}>{inviteLabels[state]}</button>)}
          <button onClick={()=>setInvitation("own")}>К приглашению</button>
          <button onClick={roster}>На арену</button>
        </div>
      </section>
    : <TeamPicker title={mode==="pvpFriend" ? host.length ? "Тройка друга · демо" : "Вызов по ссылке · демо" : mode === "pve" ? "Против ИИ · демо" : mode === "pvpCreate" ? "Создать вызов · демо" : "Найти соперника · демо"} subtitle="Выберите троих из тестовой колоды. Вы управляете обеими командами."
      deck={deck} loading={false} error={null} selected={team} busy={false} actionError={null}
      confirmLabel={mode==="pvpFriend" ? host.length ? "Принять бой" : "Вызвать друга" : "Начать бой"} deckMinimum={mode==="pve" ? TEAM_SIZE : deck.minimumSize}
      onToggle={card => setTeam(current => toggleRosterCard(current,card))}
      onConfirm={() => {
        const ids = team.map(c=>c.id);
        if (mode==="pvpFriend" && !host.length) {
          setHost(ids);
          setTeam([]);
          window.scrollTo(0,0);
          return;
        }
        setMatch(createBattle({
          seed: "card-preview", teamA: host.length ? host : ids, teamB: host.length ? ids : ["C041","C054","C075"],
        }));
      }}
      onCancel={roster} onReload={roster} onOpenDeck={()=>navigate("team")} />
    : detail ? <article>
      <AbilityCard key={detail.id} id={detail.id} />
      <h2>{detail.name}</h2>
      <CraftStatus id={detail.id} quantity={album.find(c=>c.id===detail.id)?.quantity ?? 0} onReturn={()=>setDetail(null)}/>
      <p>{detail.characterName} · {detail.rarityName}</p>
      <button onClick={()=>navigate("collection",returnDeck)}>К коллекции</button>
    </article> : <section className={sections.collection}>
      {returnDeck ? <p>Демо колоды · изменения до перезагрузки</p> : <>
      <div className={sections.controls}>
        <p>Демо коллекции · Изменения только на этом экране, без наград.</p>
        <button disabled={album.length===cards.length} onClick={()=>{
          const next=cards.find(c=>!album.some(item=>item.id===c.id));
          if (next) setAlbum([...album,{...next,quantity:1}]);
          setTab("catalog");
        }}>Раскрыть карту</button>{" "}
        <button onClick={()=>{setTab("catalog");setAlbum([]);}}>Пустая</button>{" "}
        <button onClick={()=>{setTab("catalog");setAlbum(cards.map(c=>({...c,quantity:1})));}}>Полная</button>{" "}
        <button onClick={()=>{setTab("catalog");setAlbum(pool.map((c,i)=>({...c,quantity:i===0?2:1})));}}>Смешанная</button>
      </div>
      <div className={sections.controls}>
        <button onClick={()=>{setTab("catalog");setAlbum(cards.slice(0,8).map((c,i)=>({...c,quantity:[3,4,3,3,6,2,0,1][i]})));}}>
          Демо крафта · 4 редкости
        </button>
      </div>
      </>}
      <Crafting demo stock={album} exchange={(source,reward)=>{
        const updated=album.map(c=>c.id===source ? {...c,quantity:c.quantity-3} :
          c.id===reward ? {...c,quantity:c.quantity+1} : c);
        if (!updated.some(c=>c.id===reward)) updated.push({...cards.find(c=>c.id===reward)!,quantity:1});
        if (!returnDeck) return setAlbum(updated);
        setInventory(updated);
        if (updated.some(c=>c.id===source && c.quantity===0)) {
          setRosterCards(current=>current.filter(c=>c.id!==source));
          setTeam(current=>current.filter(c=>c.id!==source));
        }
      }}/>
      <CollectionHeader stats={{totalCards:album.reduce((n,c)=>n+c.quantity,0),uniqueCards:album.filter(c=>c.quantity>0).length,progress:album.length}} tab={tab}
        onTab={setTab} />
      {tab==="catalog" ?
        <CollectionCatalog key={album.length} gridClass={css.grid} stock={album.map(c=>({...c,discovered:true}))}
          onFilter={()=>setDetail(null)} renderCard={renderCard}/> :
        <section className={css.grid}>
          {!album.some(c=>c.quantity>0) && <p>Нет карт в наличии</p>}
          {album.filter(c=>c.quantity>0).map(c=>renderCard(c,c.quantity))}
        </section>}
    </section>}
    </>}
    </div>
    <GameNavigation screen={screen} onOpen={navigate} />
  </main>;
}

const sample: BattleHistoryEntry[] = Array.from({length:12},(_,i)=>{
  const date = new Date(Date.UTC(2026,0,20-i,12)).toISOString();
  const outcome = (["win_a","win_b","draw"] as const)[i%3];
  return {
    id:String(i), side:0, mode:i%2?"pvp":"pve", status:"finished", outcome,
    opponent:i%2?"ИскательницаЗабытыхСозвездий":null, createdAt:date, finishedAt:date,
    summary:i===1 ? {winner:outcome, rounds:3, actions:9, endedBy:"timeout", deaths:0, hpLeft:[44,51]} : null
  };
});

function DemoRecord({onBattle}:{onBattle:()=>void}) {
  const [state,setState]=useState("Матчи");
  const empty=state==="Пусто";
  const ready=empty || state==="Матчи";
  const count=empty?0:sample.length;
  return <Profile person={{displayName:"Хранитель Северных Ворот"}}>
    <small>Демо · Вымышленные матчи и XP. Ничего не начисляется.</small>
    <div role="group" aria-label="Примеры профиля">
      {["Матчи","Пусто","Загрузка","Ошибка"].map(label=>
        <button key={label} aria-pressed={state===label} onClick={()=>setState(label)}>{label}</button>)}
    </div>
    <RecordView key={state} onOpenBattle={onBattle} onRetry={()=>setState("Матчи")}
      error={state==="Ошибка"?"Демо · Не удалось загрузить профиль":null}
      stats={ready?{xp:empty?0:840,xpToday:empty?0:315,levelPacks:empty?0:6,
        battles:{total:count,wins:count/3,losses:count/3,draws:count/3,pve:count/2,pvp:count/2,unfinished:0}}:null}
      history={ready?(empty?[]:sample):null}/>
  </Profile>;
}
