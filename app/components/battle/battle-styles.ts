/**
 * Стили боевых экранов.
 *
 * Отдельная строка CSS, как и в основном экране (`app/page.tsx`): та же палитра
 * и те же радиусы, поэтому арена не выбивается из игры. Подключается только
 * боевыми компонентами, чтобы не раздувать остальные экраны.
 */
export const battleStyles = `
.bt { display:grid; gap:14px; }
.bt-muted { color:#aab2c5; }
.bt-row { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
.bt-kicker { color:#aab2c5; font-size:10px; letter-spacing:.18em; text-transform:uppercase; }
.bt-title { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
.bt-title h2 { margin:0; font-size:21px; }
.bt-card { background:#1b2132; border:1px solid #353b50; border-radius:16px; padding:16px; }
.bt-card.tight { padding:12px; }
.bt-btn { border:1px solid #515970; background:#252b40; color:#f5f6fb; border-radius:11px; padding:11px 14px; cursor:pointer; font-weight:650; font-size:14px; min-height:44px; touch-action:manipulation; }
.bt-btn:hover:not(:disabled) { border-color:#e5b33d; }
.bt-btn:focus-visible { outline:2px solid #e5b33d; outline-offset:2px; }
.bt-btn:disabled { opacity:.45; cursor:not-allowed; }
.bt-btn.primary { background:linear-gradient(100deg,#e5c15c,#d99b42); color:#171a27; border:0; }
.bt-btn.danger { border-color:#7c4350; color:#ffb4b4; }
.bt-btn.ghost { background:transparent; }
.bt-modes { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
.bt-mode { text-align:left; background:#252b40; border:1px solid #353b50; border-radius:16px; padding:16px; color:#f5f6fb; cursor:pointer; min-height:132px; display:grid; gap:6px; align-content:start; }
.bt-mode:hover,.bt-mode:focus-visible { border-color:#e5b33d; outline:none; }
.bt-mode b { font-size:16px; }
.bt-mode small { color:#aab2c5; font-size:12px; line-height:1.45; }
.bt-mode .bt-emoji { font-size:22px; }
.bt-banner { display:flex; gap:12px; align-items:flex-start; justify-content:space-between; border-radius:14px; padding:13px 14px; border:1px solid #41465a; background:#202638; flex-wrap:wrap; }
.bt-banner.info { border-color:#3d5a86; background:#1d2739; }
.bt-banner.success { border-color:#3f7a58; background:#1b2c24; }
.bt-banner.warning { border-color:#7c6550; background:#2c2619; }
.bt-banner b { display:block; margin-bottom:3px; }
.bt-banner small { color:#aab2c5; }
.bt-slots { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; }
.bt-slot { border:1px dashed #41465a; border-radius:14px; min-height:96px; padding:10px; display:grid; gap:4px; align-content:center; text-align:center; color:#aab2c5; font-size:12px; background:#171d2b; }
.bt-slot.filled { border-style:solid; border-color:#9273b5; color:#f5f6fb; text-align:left; align-content:start; background:#252b40; }
.bt-slot b { font-size:13px; line-height:1.25; }
.bt-slot small { color:#aab2c5; font-size:11px; }
.bt-slot-exit { margin-top:6px; background:transparent; border:1px solid #515970; color:#cbd1df; border-radius:8px; padding:4px 8px; font-size:11px; cursor:pointer; }
.bt-deck { display:grid; grid-template-columns:repeat(auto-fill,minmax(148px,1fr)); gap:10px; margin-top:12px; }
.bt-deck-card { text-align:left; border:1px solid var(--rarity-color,#41465a); border-radius:14px; background:#252b40; color:#f5f6fb; padding:10px; cursor:pointer; display:grid; gap:4px; min-height:104px; }
.bt-deck-card:disabled { opacity:.55; cursor:not-allowed; }
.bt-deck-card.selected { box-shadow:0 0 0 2px var(--rarity-color,#e5b33d); }
.bt-deck-card b { font-size:13px; line-height:1.3; }
.bt-deck-card small { color:#aab2c5; font-size:11px; }
.bt-hints { display:grid; gap:4px; font-size:12px; }
.bt-hint { color:#aab2c5; }
.bt-hint.bad { color:#ffb4b4; }
.bt-hint.good { color:#8fe0ac; }
.bt-arena-head { display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
.bt-team-label { display:flex; justify-content:space-between; align-items:center; gap:8px; margin:6px 0; color:#aab2c5; font-size:11px; letter-spacing:.12em; text-transform:uppercase; }
.bt-fighters { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:9px; }
.bt-fighter { border:1px solid #353b50; background:#252b40; border-radius:14px; padding:10px; display:grid; gap:6px; align-content:start; position:relative; }
.bt-fighter.acting { border-color:#e5b33d; box-shadow:0 0 0 1px #e5b33d inset; }
.bt-fighter.target { border-color:#438fe8; }
.bt-fighter.chosen { background:#26344d; border-color:#6cb6ff; }
.bt-fighter.dead { opacity:.42; filter:grayscale(.6); }
.bt-fighter-name { font-size:12px; font-weight:700; line-height:1.25; overflow-wrap:anywhere; }
.bt-fighter-role { font-size:10px; color:#aab2c5; letter-spacing:.06em; text-transform:uppercase; }
.bt-hp { height:7px; border-radius:6px; background:#121723; overflow:hidden; }
.bt-hp > i { display:block; height:100%; background:linear-gradient(90deg,#e5b33d,#8fe0ac); }
.bt-hp.low > i { background:linear-gradient(90deg,#e06a6a,#e5b33d); }
.bt-nums { display:flex; justify-content:space-between; gap:6px; font-size:11px; color:#cbd1df; }
.bt-shield { color:#6cb6ff; }
.bt-effects { display:flex; flex-wrap:wrap; gap:4px; }
.bt-effect { font-size:10px; border-radius:8px; padding:2px 6px; border:1px solid #41465a; color:#cbd1df; }
.bt-effect.buff { border-color:#3f7a58; color:#a8e6bf; }
.bt-effect.debuff { border-color:#7c4350; color:#ffb4b4; }
.bt-actions { display:grid; gap:10px; }
.bt-targets { display:flex; gap:8px; flex-wrap:wrap; }
.bt-target { border:1px solid #41465a; background:#202638; color:#cbd1df; border-radius:10px; padding:9px 11px; font-size:12px; cursor:pointer; min-height:44px; }
.bt-target.on { border-color:#6cb6ff; background:#26344d; color:#fff; }
.bt-target:disabled { opacity:.45; cursor:not-allowed; }
.bt-log { display:grid; gap:6px; max-height:240px; overflow:auto; padding-right:4px; }
.bt-log-row { font-size:12px; color:#cbd1df; display:flex; gap:8px; line-height:1.4; }
.bt-log-row .n { color:#6f7890; min-width:22px; text-align:right; }
.bt-result { text-align:center; display:grid; gap:10px; justify-items:center; padding:22px 16px; }
.bt-result h2 { margin:0; font-size:30px; letter-spacing:.04em; }
.bt-result.win h2 { color:#8fe0ac; }
.bt-result.loss h2 { color:#ffb4b4; }
.bt-result.draw h2 { color:#e5b33d; }
.bt-result .xp { font-size:22px; font-weight:800; color:#e5b33d; }
.bt-result .xp.zero { color:#aab2c5; }
.bt-details { display:flex; gap:10px; flex-wrap:wrap; justify-content:center; font-size:12px; color:#aab2c5; }
.bt-stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; margin-top:10px; }
.bt-stat { background:#252b40; border-radius:11px; padding:10px 6px; text-align:center; }
.bt-stat b { display:block; color:#e5b33d; font-size:17px; }
.bt-stat small { color:#aab2c5; font-size:10px; }
.bt-history { display:grid; gap:6px; margin-top:10px; }
.bt-history-row { display:flex; justify-content:space-between; gap:10px; font-size:12px; background:#202638; border:1px solid #353b50; border-radius:10px; padding:9px 11px; align-items:center; }
.bt-history-row .t { font-weight:700; }
.bt-history-row .t.win { color:#8fe0ac; }
.bt-history-row .t.loss { color:#ffb4b4; }
.bt-history-row .t.draw { color:#e5b33d; }
.bt-error { border:1px solid #7c4350; background:#2c1c22; color:#ffd0d0; border-radius:12px; padding:11px 13px; font-size:13px; display:grid; gap:4px; }
.bt-error small { color:#f0b6b6; }
.bt-timer { font-variant-numeric:tabular-nums; color:#e5b33d; font-weight:700; }
.bt-guest { border:1px dashed #9273b5; border-radius:14px; padding:14px; display:grid; gap:8px; }
.bt-actions-bar { position:sticky; bottom:calc(78px + var(--tg-safe-area-inset-bottom,env(safe-area-inset-bottom,0px))); background:#171d2bf2; backdrop-filter:blur(10px); border:1px solid #353b50; border-radius:14px; padding:10px; }
@media(max-width:600px){
  .bt-modes { grid-template-columns:1fr; }
  .bt-fighters, .bt-slots { gap:4px; }
  .bt-card { padding:8px; }
  .bt-slot, .bt-fighter, .bt-deck-card { padding:4px; }
  .bt-effect { padding:2px; font-size:11px; }
  .bt-nums { flex-wrap:wrap; gap:2px; }
  .bt-slot-exit { padding-inline:0; min-height:36px; }
  .bt-stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .bt-deck { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .bt-title h2 { font-size:19px; }
  .bt-log { max-height:200px; }
}
.bt :is(.bt-fighter,.bt-effect,.bt-slot,.bt-deck-card,.bt-card,.bt-row > *) { min-width:0; overflow-wrap:anywhere; }
.bt :is(.bt-fighter,.bt-slot,.bt-deck-card) { grid-template-columns:minmax(0,1fr); }
.bt button:focus-visible { outline:2px solid white; outline-offset:2px; }

/* Active match only. Keep the playfield and controls in normal scroll flow. */
.bt-arena {
  --brass:#a38351; --gold:#f4d392; --ivory:#f7efdf; --rule:#564934;
  --display:"Card Lora",Georgia,serif;
  color:var(--ivory); font:14px/1.35 "Card Manrope",Arial,sans-serif;
  font-variant-numeric:tabular-nums; gap:8px; min-width:0; grid-template-columns:minmax(0,1fr);
  padding:0 0 max(env(safe-area-inset-bottom,0px),var(--tg-content-safe-area-inset-bottom,0px));
}
.bt-arena * { min-width:0; overflow-wrap:anywhere; box-sizing:border-box; }
.bt-arena svg { flex:none; }
.bt-arena .bt-card {
  padding:10px; border:1px solid var(--rule); border-radius:12px;
  background:linear-gradient(130deg,#26272b,#17191e 65%);
  box-shadow:inset 0 1px #ffffff0d,0 4px 10px #0003;
}
.bt-arena .bt-kicker, .bt-current span {
  color:var(--gold); font:700 11px/1.4 "Card Manrope",Arial,sans-serif;
  text-transform:uppercase; letter-spacing:.07em;
}
.bt-arena .bt-arena-head {
  display:grid; grid-template-columns:auto 1fr auto; align-items:center; gap:10px;
  border-top-color:var(--brass); background:linear-gradient(115deg,#393025,#202125 48%,#191b21);
}
.bt-round { max-width:110px; }
.bt-round h2 { margin:2px 0 0; font:700 19px/1.2 var(--display); }
.bt-current { padding-left:10px; border-left:1px solid #796749; }
.bt-current strong { display:block; font-size:13px; }
.bt-od {
  width:54px; aspect-ratio:1; display:grid; place-items:center; border:1px solid #cead71;
  border-radius:50%; background:radial-gradient(circle at 50% 25%,#57402a,#221b16 76%);
  box-shadow:inset 0 0 0 3px #16171a,inset 0 0 0 4px #8b704a,0 0 14px #d89b421f;
  color:#ffe3aa; font-size:14px; white-space:nowrap;
}
.bt-clock { grid-column:1/-1; border-top:1px solid var(--rule); padding-top:6px; font-size:12px; }
.bt-clock strong { color:var(--gold); }
.bt-clock small { font-size:12px; color:#c7c4bd; }

.bt-arena .bt-field {
  padding:8px; background:
    radial-gradient(ellipse at 50% 0%,#693a302b,transparent 47%),
    radial-gradient(ellipse at 50% 100%,#375a6c38,transparent 48%),
    repeating-linear-gradient(120deg,#ffffff03 0 1px,transparent 1px 5px),#141518;
  box-shadow:inset 0 0 0 3px #101114,inset 0 0 0 4px #b591532b;
}
.bt-arena .bt-team-label { font-size:11px; font-weight:700; letter-spacing:.065em; color:#b7dade; margin:2px 3px 8px; }
.bt-arena .bt-team-label:first-child { color:#efbdaa; }
.bt-arena .bt-team-label span:last-child { letter-spacing:0; text-transform:none; color:#d4c9b5; flex:none; }
.bt-crossing { display:flex; align-items:center; justify-content:center; gap:10px; margin:7px 0 1px; color:var(--gold); }
.bt-crossing::before, .bt-crossing::after { content:""; flex:1; height:1px; background:linear-gradient(90deg,transparent,var(--brass)); }
.bt-crossing::after { transform:scaleX(-1); }
.bt-arena .bt-fighters { gap:6px; }
.bt-arena .bt-fighter {
  background:linear-gradient(#303135,#1d2025); border:1px solid #615849; border-radius:9px;
  padding:4px; gap:4px; text-align:center; color:var(--ivory); font:inherit;
  box-shadow:0 3px 6px #0006,inset 0 1px #ffffff12;
}
.bt-portrait { position:relative; display:block; }
.bt-portrait > span:first-child { border-radius:5px; }
.bt-turn-mark,.bt-aim {
  position:absolute; top:2px; background:#141417ed; line-height:18px; border-radius:5px;
  box-shadow:0 1px 4px #0008; font-weight:bold;
}
.bt-turn-mark { left:2px; padding:0 4px; background:var(--gold); color:#2c2110; font-size:11px; }
.bt-aim { right:2px; width:19px; font-size:18px; color:#ffccb2; }
.bt-arena .bt-fighter.target { cursor:pointer; border-color:#de977b; background:linear-gradient(#452d29,#242125 72%); }
.bt-arena .bt-fighter.target:hover, .bt-arena .bt-fighter.target:focus-visible { border-color:white; box-shadow:0 0 0 1px white; }
.bt-arena .bt-fighter.acting {
  border-color:#ffda86; background:linear-gradient(#534227,#2a241e);
  box-shadow:inset 0 0 0 1px #be934e,0 0 12px #ffbd4c55;
}
.bt-arena .bt-fighter.chosen { border-color:#a7ecdc; box-shadow:inset 0 0 0 2px #79d6c0; }
.bt-fighter.chosen .bt-aim { color:#a7ecdc; }
.bt-arena .bt-fighter.dead { opacity:1; filter:none; color:#c2beb7; background:#18181b; border-color:#474749; }
.bt-arena .dead .bt-portrait { filter:grayscale(1); opacity:.48; }
.bt-arena .bt-fighter-name {
  font:700 13px/1.2 var(--display); display:grid; place-items:center;
  min-height:2.4em; text-wrap:balance; hyphens:auto;
}
.bt-arena .bt-fighter-role { color:#d8c4a3; letter-spacing:0; font-size:11px; text-transform:none; }
.bt-arena .bt-hp { height:6px; background:#0d0e10; }
.bt-arena .bt-hp i { background:linear-gradient(#a3dfb9,#5ba47e); }
.bt-arena .bt-hp.low i { background:linear-gradient(#ffba93,#da6051); }
.bt-arena .bt-nums { font-size:12px; color:#f7edda; font-weight:700; flex-wrap:wrap; gap:2px; }
.bt-arena .bt-nums + .bt-nums { color:#d0ced0; font-size:11px; }
.bt-arena .bt-shield { color:#a8d9ff; }
.bt-arena .bt-effect { font-size:11px; line-height:1.25; padding:3px; border-radius:5px; }
.bt-arena .bt-effects { justify-content:center; }

.bt-arena .bt-actions-bar { position:static; backdrop-filter:none; display:grid; gap:9px; }
.bt-arena .bt-commands { display:grid; grid-template-columns:1fr 1.25fr; gap:6px; align-items:stretch; }
.bt-arena .bt-btn, .bt-arena .bt-target {
  display:flex; justify-content:center; align-items:center; gap:6px; padding:7px;
  border-radius:8px; min-height:44px; font:700 13px/1.3 "Card Manrope",Arial,sans-serif;
  background:linear-gradient(#34353a,#24252a); border:1px solid #66605a; color:#f5eedf;
  box-shadow:inset 0 1px #ffffff10; text-align:center; white-space:normal;
}
.bt-arena .bt-btn svg { color:var(--gold); }
.bt-arena .bt-btn.primary {
  color:#2c1a09; background:linear-gradient(#ffe5ad,#d5a85f); border-color:#ffe2a1;
  box-shadow:inset 0 0 0 2px #62472038,0 2px 8px #0005;
}
.bt-arena .primary svg { color:inherit; }
.bt-arena button:disabled { opacity:1; color:#b3b0a9; background:#202125; border-color:#464548; }
.bt-arena button:disabled svg { color:inherit; }
.bt-arena button:enabled:active { box-shadow:inset 0 2px 6px #0007; }
.bt-arena .bt-targets { gap:5px; }
.bt-arena .bt-target { flex:1 1 85px; font-size:12px; color:#ffdbbe; border-color:#986953; }
.bt-arena .bt-target.on { border-color:#a7ecdc; color:#a7ecdc; }
.bt-arena .bt-description { margin:0; padding-top:9px; border-top:1px solid var(--rule); line-height:1.5; font-size:13px; }
.bt-arena .bt-muted { color:#d3cfca; }
.bt-reason { color:#f2c79e; font-size:12px; }
.bt-utilities { justify-content:space-between; }
.bt-utilities .bt-btn { background:transparent; padding-inline:14px; }
.bt-utilities .danger { color:#ffbfae; border-color:#885347; }
.bt-arena .bt-log { margin-top:7px; }
.bt-arena .bt-log-row { color:#d6d4ce; }
.bt-arena .bt-log-row .n { color:#c9ad80; }
@media(max-width:380px) {
  .bt-arena .bt-field { padding:6px; }
  .bt-arena .bt-fighters { gap:4px; }
  .bt-arena .bt-fighter { padding:3px; }
  .bt-arena .bt-fighter-name { font-size:12px; }
  .bt-arena .bt-commands button { flex-direction:column; font-size:12px; gap:3px; padding:5px; }
  .bt-arena .bt-btn svg { width:17px; height:17px; }
  .bt-arena .bt-arena-head { gap:6px; padding:7px; }
  .bt-round { max-width:91px; }
  .bt-round h2 { font-size:16px; }
}
@media(max-width:315px) {
  .bt-arena .bt-arena-head { grid-template-columns:1fr auto; }
  .bt-round { max-width:none; }
  .bt-current { grid-column:1/-1; grid-row:2; }
  .bt-arena .bt-commands { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .bt-arena .bt-nums { justify-content:center; }
  .bt-arena .bt-btn { padding-inline:3px; }
  .bt-arena .bt-team-label { letter-spacing:0; }
  .bt-arena .bt-fighter-role { hyphens:auto; }
}
/* Keep the acknowledgement beside the targets even on a short viewport. */
.bt-arena .bt-crossing { min-height:22px; font-size:13px; text-align:center; }
.bt-arena .bt-crossing strong { color:#aff4df; }
.bt-arena .bt-sending {
  display:flex; align-items:center; justify-content:center; gap:8px;
  font-weight:700; color:#ffdf9e; font-size:14px;
}
.bt-arena .bt-sending::before {
  content:""; width:12px; height:12px; border-radius:50%; flex:none;
  border:2px solid #906f3e; border-top-color:#ffe1a8; border-right-color:#ffe1a8;
}
.bt-arena .bt-commands button[data-sending=true] {
  color:#ffdfa6; background:#44311d; border:1px solid #f5cc83;
}
.bt-arena .bt-fighter.chosen {
  background:linear-gradient(#23463f,#192524);
  box-shadow:inset 0 0 0 2px #83efd0,0 0 10px #8bffd638;
}
.bt-arena .bt-fighter.chosen .bt-aim { background:#a3f7db; color:#082c24; }
.bt-arena .bt-fighter.target:active { outline:2px solid #a3f7db; }
@media(prefers-reduced-motion:no-preference) {
  .bt-sending::before { animation:bt-wait .85s linear infinite; }
  .bt-arena .chosen .bt-aim { animation:bt-mark .32s ease-out; }
}
.bt-arena[data-computer] .bt-fighter.acting {
  outline:2px solid #ffda88; outline-offset:1px;
  box-shadow:inset 0 0 18px #d9993940;
}
.bt-arena[data-computer] .bt-crossing strong {
  min-width:44%; padding:4px 8px; color:#ffdf99; border-block:1px solid #80633c;
  background:linear-gradient(90deg,transparent,#473722,transparent);
}
.bt-arena[data-computer] .bt-crossing small { display:block; color:#fff1d7; }
.bt-arena[data-computer] [data-flash] { white-space:pre-line; text-align:center; font-size:14px; }
.bt-arena[data-computer] .bt-actions-bar .bt-row { justify-content:space-between; }
@keyframes bt-wait { to { transform:rotate(360deg); } }
@keyframes bt-mark { 50% { transform:scale(1.2); } }
@media(prefers-reduced-motion:reduce){
  .bt * { transition:none !important; animation:none !important; }
}
`;
