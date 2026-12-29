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
@media(prefers-reduced-motion:reduce){
  .bt * { transition:none !important; animation:none !important; }
}
`;
