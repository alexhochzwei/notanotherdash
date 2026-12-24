// Gestaltung nach dem abgestimmten Mockup. Ziel: Safari 15 (iPad Air 2) – kein @container, kein :has().
export const TINTS = { plum: "#5a2f3c", blue: "#2f3f5a", green: "#3c4a35", amber: "#4a3a28" };
export const TINT_NAMES = { plum: "Pflaume", blue: "Blau", green: "Grün", amber: "Bernstein" };

export const CSS = `
:host{display:block;height:100%;
  --bg:#1b1619;--ink:#f5eee9;--ink2:rgba(245,238,233,.66);--ink3:rgba(245,238,233,.5);
  --surface:rgba(255,255,255,.055);--line:rgba(255,255,255,.08);
  --light:#f2a65a;--heat:#ff8f5c;--alert:#a9c6ff;
  font-family:'Outfit',-apple-system,'Segoe UI',sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}
button,select{font:inherit;color:inherit;-webkit-tap-highlight-color:transparent}
.ic{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.root{position:relative;height:100%;min-height:100vh;overflow:hidden;background:var(--bg);display:flex;flex-direction:column}
/* Lichtschein als Verlauf statt filter:blur – blur erzeugt in WebKit rechteckige Kanten. */
.glow{position:absolute;left:-200px;top:-260px;width:760px;height:620px;opacity:.55;pointer-events:none}
.lite .glow{opacity:.35}
.lbl{font-size:11px;font-weight:500;letter-spacing:.14em;text-transform:uppercase;color:rgba(245,238,233,.6)}

header{position:relative;display:flex;align-items:flex-end;gap:24px;padding:22px 24px 0;flex:none}
.clock{font-size:46px;font-weight:300;letter-spacing:-.01em;line-height:1;font-variant-numeric:tabular-nums;margin-top:4px}
.weather{display:flex;align-items:center;gap:10px;padding-bottom:4px;color:rgba(245,238,233,.8)}
.weather .ic{width:26px;height:26px}
.weather .t{font-size:20px;font-weight:500}
.weather .s{font-size:12.5px;color:rgba(245,238,233,.62)}
.chips{margin-left:auto;display:flex;gap:8px;padding-bottom:2px}
.chip{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 14px 0 12px;border-radius:19px;background:rgba(255,255,255,.06);border:1px solid var(--line);font-size:14px;font-weight:500}
button.chip{color:inherit;font-family:inherit;cursor:pointer}
button.chip:active{transform:scale(.96)}
.chip small{font-size:13px;font-weight:400;color:rgba(245,238,233,.62)}

.body{position:relative;flex:1;min-height:0;display:flex;gap:20px;padding:20px 24px 100px 20px}
.side{width:264px;flex:none;padding:22px 20px;border-radius:30px;background:linear-gradient(170deg,rgba(255,255,255,.08),rgba(40,33,37,.55) 55%);border:1px solid var(--line);display:flex;flex-direction:column;gap:18px;overflow-x:hidden;overflow-y:auto;-webkit-overflow-scrolling:touch}
.side > *{flex:none}
.side.off{display:none}
.sep{height:1px;background:var(--line);flex:none}
.waste{display:flex;flex-direction:column;gap:5px}
.rem{display:flex;align-items:center;gap:8px}
.rem .badge{width:24px;height:24px;border-radius:8px;display:grid;place-items:center;flex:none;background:rgba(255,255,255,.08);color:rgba(245,238,233,.8)}
.rem.soon .badge{background:rgba(250,204,21,.18);color:#fadb6a}
.rem .ic{width:14px;height:14px}
.rem .t{font-size:13.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rem .s{margin-left:auto;font-size:13px;color:rgba(245,238,233,.62);white-space:nowrap}
.stop{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:500}
.stop .ic{color:rgba(245,238,233,.6)}
.deps{display:flex;flex-direction:column;gap:6px}
.deps .stop{margin-bottom:2px}
.dep{display:grid;grid-template-columns:40px minmax(0,1fr) auto;align-items:center;gap:9px;font-size:13.5px;line-height:1.2;font-variant-numeric:tabular-nums}
.line{height:20px;border-radius:6px;display:grid;place-items:center;font-size:12.5px;font-weight:600;color:#141012;background:var(--light);overflow:hidden;padding:0 3px;white-space:nowrap}
.dep .to{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:rgba(245,238,233,.85)}
.dep .min{font-weight:500}
.dep .late{color:#ffb08a}
.dep .min small{font-size:11px;font-weight:500}
.dep.gone .to,.dep.gone .line{opacity:.45;text-decoration:line-through}
.dep.gone .min{color:#ff8f8f}
.sen{display:flex;flex-direction:column;gap:7px;width:100%;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer}
.sen:active{opacity:.7}
.sen .stop{margin-bottom:1px}
.senr{display:flex;align-items:baseline;gap:8px;font-size:13.5px;line-height:1.2;font-variant-numeric:tabular-nums}
.senr .k{color:rgba(245,238,233,.85)}
.senr .v{margin-left:auto;font-weight:500;white-space:nowrap}
.senr .df{min-width:46px;text-align:right;font-size:12.5px;color:rgba(245,238,233,.62);white-space:nowrap}
.senr .df.up{color:#ffb08a}
.senr .df.down{color:#7fd6b8}
.sen .cmp{font-size:12px;color:var(--ink3)}
.empty{font-size:13px;color:var(--ink3)}

.rooms{flex:1;min-width:0;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:16px;padding-bottom:8px}
.floor{display:flex;flex-direction:column;gap:10px}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.tile{position:relative;display:flex;flex-direction:column;justify-content:space-between;align-items:stretch;height:108px;padding:15px 16px 13px;border-radius:28px;background:var(--surface);border:1px solid var(--line);text-align:left;cursor:pointer;transition:transform .12s ease}
.tile:active{transform:scale(.97)}
.tile.on{background:linear-gradient(160deg,rgba(242,166,90,.16),rgba(255,255,255,.05) 60%);border-color:rgba(242,166,90,.28)}
.tname{font-size:18px;font-weight:500;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tsub{display:flex;align-items:center;font-size:13.5px;color:var(--ink2);font-variant-numeric:tabular-nums;margin-top:2px;min-height:17px;white-space:nowrap}
.tsub .tgt{color:var(--ink3)}
.ttemp.on,.ttemp.on .tgt{color:var(--heat)}
.tsub .dot{margin:0 5px}
.pills{display:flex;gap:5px;flex-wrap:nowrap;overflow:hidden}
.pill{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px 0 6px;border-radius:13px;background:rgba(255,255,255,.07);font-size:12.5px;font-weight:500;color:rgba(245,238,233,.8);font-variant-numeric:tabular-nums;white-space:nowrap;flex:none}
.pill.dev{flex:0 1 auto;min-width:0}
.pill.dev b{font-weight:600;flex:none}
.pill.dev .pn{min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:400;opacity:.85}
.pill .ic{flex:none}
.pill .ic{width:15px;height:15px}
.pill.light{background:rgba(242,166,90,.18);color:#f6c48f}
.pill.heat{background:rgba(255,130,80,.16);color:#ffa47d}
.pill.alert{background:rgba(120,170,255,.16);color:var(--alert)}

nav.dock{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:4px;padding:6px;border-radius:26px;background:rgba(40,33,37,.92);border:1px solid rgba(255,255,255,.09);box-shadow:0 10px 30px rgba(0,0,0,.35)}
.lite nav.dock{box-shadow:none}
.dockbtn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;width:74px;height:54px;border:0;border-radius:18px;background:none;color:rgba(245,238,233,.62);font-size:12px;font-weight:500;cursor:pointer}
.dockbtn.act{background:rgba(255,255,255,.1);color:var(--ink)}
.dockbtn .ic{width:21px;height:21px}

.gear{position:absolute;right:24px;bottom:22px;width:56px;height:56px;border-radius:50%;background:none;border:0;color:rgba(245,238,233,.32);display:grid;place-items:center;cursor:pointer;padding:0;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.gear .gic{width:22px;height:22px}
.gear .ring{position:absolute;left:-1px;top:-1px;width:58px;height:58px;transform:rotate(-90deg);pointer-events:none}
.gear .ring circle{fill:none;stroke:var(--ink);stroke-width:2.5;stroke-dasharray:170;stroke-dashoffset:170}
.gear.press .ring circle{stroke-dashoffset:0;transition:stroke-dashoffset .6s linear}

.toast{position:absolute;left:50%;bottom:96px;transform:translateX(-50%);padding:11px 18px;border-radius:16px;background:var(--ink);color:#1b1619;font-size:14px;font-weight:500;box-shadow:0 10px 30px rgba(0,0,0,.4);white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .2s}
.toast.show{opacity:1}

.settings{position:absolute;inset:0;background:var(--bg);display:none;z-index:5}
.settings.open{display:block}
.settings header{align-items:center;padding:22px 24px 0;height:70px}
.settings h1{margin:0;font-size:26px;font-weight:500}
.done{margin-left:auto;height:44px;padding:0 20px;border-radius:22px;border:0;background:var(--ink);color:#1b1619;font-size:15px;font-weight:600;cursor:pointer}
.snav{position:absolute;left:24px;top:94px;width:236px;display:flex;flex-direction:column;gap:4px}
.nav{display:flex;align-items:center;height:52px;padding:0 16px;border-radius:18px;border:0;background:none;text-align:left;font-size:15.5px;font-weight:500;color:rgba(245,238,233,.7);cursor:pointer}
.nav.on{background:rgba(255,255,255,.1);color:var(--ink)}
.spage{position:absolute;left:284px;right:24px;top:94px;bottom:24px;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:14px}
.note{font-size:13px;color:rgba(245,238,233,.6);padding:0 4px}
.group{border-radius:22px;background:rgba(255,255,255,.05);border:1px solid var(--line);overflow:hidden;flex:none}
.row{display:flex;align-items:center;gap:14px;min-height:60px;padding:8px 18px;border-bottom:1px solid rgba(255,255,255,.07)}
.row:last-child{border-bottom:0}
.row .t{font-size:15px;font-weight:500}
.row .d{font-size:12.5px;color:rgba(245,238,233,.6);margin-top:2px}
.sw{position:relative;width:52px;height:32px;border-radius:16px;border:0;background:rgba(255,255,255,.14);cursor:pointer;flex:none;margin-left:auto;transition:background .2s}
.sw:after{content:"";position:absolute;left:3px;top:3px;width:26px;height:26px;border-radius:50%;background:var(--ink);transition:transform .2s}
.sw.on{background:#5ec8a8}
.sw.on:after{transform:translateX(20px)}
select.ent{margin-left:auto;max-width:340px;height:38px;padding:0 12px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(0,0,0,.15);font-size:13.5px;color:rgba(245,238,233,.9)}
.seg{margin-left:auto;display:flex;gap:4px;padding:4px;border-radius:14px;background:rgba(0,0,0,.18)}
.seg button{height:32px;padding:0 12px;border-radius:10px;border:0;background:none;font-size:13px;font-weight:500;color:rgba(245,238,233,.7);cursor:pointer}
.seg button.on{background:rgba(255,255,255,.14);color:var(--ink)}
.tint{width:34px;height:34px;border-radius:50%;border:2px solid transparent;cursor:pointer}
.tint.on{border-color:var(--ink)}
.lite *{transition:none!important}

/* ---------- Raumansicht ---------- */
.roomsheet{position:absolute;inset:0;display:none;z-index:4}
.roomsheet.open{display:block}
.backdrop{position:absolute;inset:0;background:rgba(10,8,9,.55)}
.sheet{position:absolute;left:24px;right:24px;top:22px;bottom:22px;padding:22px 24px 24px;border-radius:30px;background:#211b1e;border:1px solid rgba(255,255,255,.09);box-shadow:0 24px 60px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:18px;overflow:hidden}
.lite .sheet{box-shadow:none}
.shead{display:flex;align-items:center;gap:14px;flex:none}
.sname{font-size:28px;font-weight:500;letter-spacing:-.01em}
.ssub{font-size:14px;color:rgba(245,238,233,.62);font-variant-numeric:tabular-nums;margin-top:2px}
.scenes{margin-left:auto;display:flex;gap:8px;overflow:hidden}
.scene{height:40px;padding:0 16px;border-radius:20px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.06);font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap}
.scene:active{transform:scale(.96)}
.round{width:44px;height:44px;padding:0;line-height:0;border-radius:50%;border:0;background:rgba(255,255,255,.09);display:inline-grid;place-items:center;cursor:pointer;flex:none}
.round:active{transform:scale(.92)}
.round .ic{width:20px;height:20px}
.round.stop{background:var(--ink);color:#1b1619}
.sbody{flex:1;min-height:0;display:grid;grid-template-columns:276px minmax(0,1fr);gap:16px}
.sbody.noheat{grid-template-columns:minmax(0,1fr)}
.sright{display:flex;flex-direction:column;gap:12px;min-width:0;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}

.card.heat{position:relative;overflow:hidden;align-self:start;padding:18px;display:flex;flex-direction:column;gap:12px;border-radius:22px;border:1px solid var(--line);background:linear-gradient(170deg,rgba(255,143,92,.14),rgba(40,33,37,.5) 55%)}
.heat > :not(.more):not(.graph){position:relative;flex:none}
.graph{position:relative;flex:none;height:50px;margin:0 -18px;pointer-events:none}
.graph + .dialwrap{margin-top:-50px}
.graph svg{position:absolute;left:0;top:0;width:100%;height:100%}
.graph .axis{position:absolute;right:14px;top:0;font-size:11px;color:rgba(245,238,233,.4)}
.more{position:absolute;right:10px;top:10px;width:32px;height:32px;border-radius:50%;border:0;background:rgba(0,0,0,.18);display:grid;place-items:center;cursor:pointer;color:rgba(245,238,233,.75);z-index:1}
.more .ic{width:16px;height:16px}
.target{display:flex;flex-direction:column;align-items:center;gap:4px;padding-top:4px}
.tval{font-size:68px;font-weight:300;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.tist{font-size:14px;color:rgba(245,238,233,.66);min-height:18px}
.hot{color:#ffb08a}
.cool{color:#a9c6ff}
.ebig{font-size:30px;font-weight:600;letter-spacing:-.5px}
.ebig > b{font-weight:600}
.ebig .cap{font-size:12.5px;letter-spacing:0;margin-left:6px}
.einfo{margin-top:8px;font-size:13.5px;min-height:20px}
.isopen{color:var(--alert)}
.dialwrap{height:118px;margin:0 -18px -10px}
.dial{position:absolute;left:0;top:0;width:100%;height:100%;border:0;background:none;padding:0;cursor:ew-resize;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-mask-image:linear-gradient(180deg,#000 55%,transparent 100%);mask-image:linear-gradient(180deg,#000 55%,transparent 100%)}
.dial svg{position:absolute;left:0;top:0;width:100%;height:100%}
.dialend{position:absolute;top:56px;width:44px;height:44px;border-radius:50%;border:0;background:none;display:grid;place-items:center;cursor:pointer;color:rgba(245,238,233,.75)}
.dialend:active{background:rgba(255,255,255,.08)}
.modes{display:flex;justify-content:center;gap:6px;flex-wrap:wrap}
.mode{height:34px;padding:0 12px;border-radius:17px;border:1px solid rgba(255,255,255,.1);background:none;font-size:13.5px;font-weight:500;cursor:pointer;color:rgba(245,238,233,.8)}
.mode.act{background:rgba(255,143,92,.2);border-color:rgba(255,143,92,.45);color:#ffb08a}
.rads{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--line)}
.srow{display:flex;align-items:center;gap:8px;font-size:13.5px;color:rgba(245,238,233,.78);font-variant-numeric:tabular-nums}
.srow .ic{width:17px;height:17px;color:rgba(245,238,233,.55)}
.srow .v{margin-left:auto}
.sensors{margin-top:auto;display:flex;gap:14px;flex-wrap:wrap}
.detail .sensors{margin-top:14px}

.lights{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;flex:none}
.lt{position:relative;overflow:hidden;height:116px;border-radius:20px;border:1px solid var(--line);background:rgba(40,33,37,.55);text-align:left;padding:13px 14px;display:flex;flex-direction:column;justify-content:space-between;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none}
.lt.on{border-color:rgba(242,166,90,.35)}
.lt .fill{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,rgba(242,166,90,.34),rgba(242,166,90,.18));pointer-events:none}
.lt .bulb{position:relative;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08)}
.lt.on .bulb{background:var(--light);color:#2a1a0e}
.lt .ltx{position:relative;display:flex;flex-direction:column;gap:1px;min-width:0}
.lt .nm{font-size:15.5px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lt .st{font-size:13px;color:var(--ink2);font-variant-numeric:tabular-nums}

.covers{flex:1;min-height:250px;display:flex;gap:12px;overflow-x:auto}
.col{display:flex;flex-direction:column;gap:10px;padding:8px;border-radius:22px;background:rgba(40,33,37,.55);border:1px solid var(--line);width:116px;flex:none}
.col.grp{width:168px;border-color:rgba(143,179,255,.28)}
.vz{position:relative;overflow:hidden;flex:1;min-height:0;border-radius:16px;border:0;background:rgba(143,179,255,.10);padding:12px;text-align:left;display:flex;flex-direction:column;justify-content:flex-end;cursor:ns-resize;touch-action:none;-webkit-user-select:none;user-select:none}
.vz.fixed{cursor:pointer}
.vz .cover{position:absolute;left:0;right:0;top:0;background:repeating-linear-gradient(180deg,rgba(214,206,214,.30) 0 9px,rgba(214,206,214,.16) 9px 11px);border-bottom:2px solid rgba(245,238,233,.55);pointer-events:none}
.vz .ghost{position:absolute;left:8px;right:8px;height:3px;border-radius:2px;background:var(--ink);pointer-events:none}
.vz .nm{position:relative;font-size:14.5px;font-weight:500;line-height:1.2;-webkit-hyphens:auto;hyphens:auto;overflow-wrap:break-word}
.vz .st{position:relative;font-size:12.5px;color:rgba(245,238,233,.75);font-variant-numeric:tabular-nums;margin-top:2px}
.btnrow{display:flex;gap:6px}
.btnrow .round{flex:1;width:auto;border-radius:14px}

/* ---------- Panels (Energie, Sauger) ---------- */
.view{display:none;position:absolute;left:24px;right:24px;top:24px;bottom:96px;overflow-y:auto;-webkit-overflow-scrolling:touch}
.home{display:contents}
.root.inview .home{display:none}
.root.inview .view{display:block}
.view .card,.vlayer .card{position:relative;border-radius:30px;background:rgba(255,255,255,.05);border:1px solid var(--line);padding:16px 18px}
.ehint{max-width:560px;margin:80px auto;text-align:center;font-size:15px;line-height:1.5;color:var(--ink2)}
.ehint.small{margin:20px 0;text-align:left;font-size:13.5px}
.cap{font-size:12.5px;font-weight:500;color:rgba(245,238,233,.66)}
.expl{display:none}
.root.xpl .expl,.card.xopen .expl{display:block}
.ibtn{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;margin:-2px 0 0 8px;padding:0;vertical-align:middle;border-radius:50%;border:1px solid rgba(245,238,233,.28);background:none;color:rgba(245,238,233,.66);font:italic 600 12px Georgia,serif;cursor:pointer}
.card.xopen .ibtn{background:rgba(245,238,233,.14);color:#f5eee9}
.root.xpl .ibtn{display:none}
.ctitle{font-size:14px;font-weight:500}
.ekpis{display:flex;gap:14px}
.ekpis .kpi{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;min-height:112px}
.kpi .v,.efc .v{font-size:30px;font-weight:400;letter-spacing:-.01em;font-variant-numeric:tabular-nums;line-height:1}
.kpi .v small,.efc .v small{font-size:15px;color:var(--ink2);margin-left:4px}
.eur{font-size:15px;color:var(--heat);font-variant-numeric:tabular-nums}
.eur small{font-size:12px;color:var(--ink3);margin-left:6px}
.kpi .s{font-size:12.5px;color:var(--ink2);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.erow{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:14px;margin-top:14px}
.chead{display:flex;align-items:center;gap:12px}
.chead.small{gap:8px;margin-top:10px}
.leg{margin-left:auto;display:flex;gap:14px;font-size:12.5px;color:rgba(245,238,233,.75)}
.leg span{display:inline-flex;align-items:center;gap:6px}
.sw2{width:10px;height:10px;border-radius:3px;display:inline-block;flex:none}
.dash{width:16px;height:0;border-top:2px dashed rgba(245,238,233,.75);display:inline-block}
.plot{display:flex;gap:6px;margin-top:8px}
.yax{display:flex;flex-direction:column;justify-content:space-between;font-size:10.5px;color:var(--ink3);padding:0;margin:2px 0 -6px;height:180px;line-height:1;text-align:right;min-width:22px;font-variant-numeric:tabular-nums}
.pwrap{position:relative;flex:1;min-width:0;height:180px}
.pwrap.t{height:80px;margin-top:4px}
.pwrap svg{position:absolute;left:0;top:0;width:100%;height:100%}
.echart.eshort .pwrap,.echart.eshort .yax{height:110px}
.echart.eshort .gplot{margin-top:14px}
.hov{position:absolute;left:0;right:0;top:0;bottom:0;display:flex}
.hov span{flex:1;height:100%}
.tip{position:absolute;top:10px;padding:8px 11px;border-radius:12px;background:var(--ink);color:#1b1619;font-size:12.5px;line-height:1.45;white-space:nowrap;pointer-events:none;box-shadow:0 8px 24px rgba(0,0,0,.35);font-variant-numeric:tabular-nums;z-index:2}
.xax{display:flex;justify-content:space-between;padding-left:28px;font-size:10.5px;color:var(--ink3);margin-top:4px}
.escatter{display:flex;flex-direction:column;gap:6px}
.escatter svg{margin-top:6px}
.tk{font-size:10.5px;fill:var(--ink3)}
.eschema{margin-bottom:14px}
.schema{display:block;margin:4px auto 0;max-width:780px}
.schema .sl{font-size:15px;font-weight:500;fill:var(--ink)}
.schema .ss{font-size:12.5px;fill:var(--ink2)}
.schema .sv{font-size:14px;font-weight:600;fill:var(--ink);font-variant-numeric:tabular-nums}
.schema .sfl{animation:nadflow 1.4s linear infinite}
.schema .sfr{animation:nadflow 1.4s linear infinite}
.schema .sflame{animation:nadflick 1.8s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
@keyframes nadflow{to{stroke-dashoffset:-20}}
@keyframes nadflick{0%,100%{transform:scale(1)}50%{transform:scale(1.06,.96)}}
@media (prefers-reduced-motion:reduce){.schema .sfl,.schema .sfr,.schema .sflame{animation:none}}
.estats{margin-top:auto;display:flex;flex-direction:column;gap:6px;font-size:13.5px;color:rgba(245,238,233,.85);font-variant-numeric:tabular-nums}
.estats div{display:flex;gap:12px}
.estats div span:first-child{flex:none}
.estats div span:last-child{margin-left:auto;text-align:right}
.ebars .xax{padding-left:0}
.efc{display:flex;flex-direction:column;justify-content:space-between;min-height:150px}
.dinput{margin-left:auto;height:40px;padding:0 12px;border-radius:12px;border:1px solid var(--line);background:rgba(255,255,255,.06);color:inherit;font-family:inherit;font-size:15px;color-scheme:dark}
.gplot{display:grid;grid-template-columns:minmax(0,1fr) 27%;gap:20px;margin-top:24px}
.gplot .plot{margin-top:0}
.gtoday{position:relative;display:flex;flex-direction:column;padding-left:20px;border-left:1px solid var(--line)}
.gtl{display:flex;justify-content:space-between;font-size:11px;color:var(--ink3);height:0;position:relative;top:-20px;z-index:1}
.gtl span:first-child{color:var(--ink2)}
.gtoday .pwrap{flex:none}
.gtoday .plot .pwrap{flex:1}
.gsub{margin-top:6px;font-size:12px}
.yax.r{text-align:left;min-width:24px}
.xax.tr{padding-right:30px}
.tln{width:16px;height:0;border-top:2px solid #5a86e8;display:inline-block}
.ebars .chead .cap{margin-left:auto}
.ebars .chead .cap + .emore{margin-left:12px}.erow.one{grid-template-columns:minmax(0,1fr)}
.erow.half{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.ccols{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px 28px;margin-top:12px}
.ccol{display:flex;flex-direction:column}
.yax.s{height:130px}
.chead .leg + .emore{margin-left:14px}
.emore{margin-left:auto;display:inline-flex;align-items:center;gap:2px;height:32px;padding:0 10px 0 14px;border-radius:16px;border:1px solid var(--line);background:rgba(255,255,255,.06);color:inherit;font-family:inherit;font-size:13.5px;font-weight:500;cursor:pointer}
.emore .ic{width:15px;height:15px;color:var(--ink3)}
.esum{display:flex;align-items:baseline;gap:14px;font-size:13.5px;color:var(--ink2);font-variant-numeric:tabular-nums}
.esum b{font-size:22px;font-weight:400;color:var(--ink)}
.eparts{display:flex;flex-direction:column;gap:5px}
.card > .ctitle + .eparts,.card > .esum + .eparts{margin-top:10px}
.epart{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(40px,1fr) 84px 38px;align-items:center;gap:10px;font-size:13px;font-variant-numeric:tabular-nums}
.epart .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.epart.rest .nm{color:var(--ink2)}
.epart .bar{height:6px;border-radius:3px;background:rgba(255,255,255,.06);overflow:hidden}
.epart .bar i{display:block;height:100%;border-radius:3px}
.epart .val{color:var(--ink2);text-align:right}
.epart .pct{color:var(--ink3);text-align:right}
.edetail{position:fixed;inset:0;z-index:6;background:rgba(10,8,9,.55)}
.edsheet{overflow:hidden}
.edsheet .chead .round{margin-left:auto}
.edbody{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}
.edbody .erow:first-child{margin-top:0}
/* Gas-Analyse: Tabs „Brenner“ / „Modell“ und Brenner-Diagramme */
.etabs{display:flex;gap:4px;padding:4px;margin-left:8px;border-radius:20px;background:rgba(255,255,255,.06);border:1px solid var(--line)}
.etab{height:34px;padding:0 18px;border:0;border-radius:16px;background:none;color:var(--ink2);font-size:14px;font-weight:500;cursor:pointer}
.etab.on{background:rgba(255,255,255,.14);color:var(--ink)}
.tnow{position:absolute;top:-2px;padding-left:6px;font-size:11px;color:rgba(245,238,233,.75);white-space:nowrap;pointer-events:none}
.tband{position:absolute;right:6px;top:6px;font-size:11px;color:var(--ink2);pointer-events:none}
.bsub{margin:12px 0 6px;color:var(--ink)}
.bsep{height:1px;background:var(--line);margin:2px 0}

.vgrid{display:grid;grid-template-columns:minmax(0,1fr) 372px;gap:14px;height:100%}
.vmap{display:flex;flex-direction:column;gap:14px;min-height:0}
.vrooms{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.vroom{position:relative;height:96px;border-radius:20px;border:1.5px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);text-align:left;padding:12px 14px;display:flex;align-items:flex-end;cursor:pointer}
.vroom .n{font-size:15px;font-weight:500}
.vroom.sel{background:rgba(94,200,168,.16);border-color:#5ec8a8}
.vroom .chk{position:absolute;right:10px;top:10px;width:24px;height:24px;border-radius:50%;background:#5ec8a8;color:#10201b;display:grid;place-items:center}
.vroom .chk .ic{width:15px;height:15px;stroke-width:2.4}
.vside{display:flex;flex-direction:column;gap:14px;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch}
.vside > .card{flex:none}
.vstatus{display:flex;flex-direction:column;gap:14px;background:linear-gradient(170deg,rgba(94,200,168,.14),rgba(255,255,255,.04) 60%)!important}
.vhead{display:flex;align-items:center;gap:14px}
.vic{width:52px;height:52px;border-radius:50%;background:rgba(255,255,255,.08);display:grid;place-items:center;flex:none}
.vic .ic{width:28px;height:28px}
.vst{font-size:22px;font-weight:500}
.vbar{height:6px;border-radius:3px;background:rgba(255,255,255,.08);overflow:hidden}
.vbar i{display:block;height:100%;background:#5ec8a8;border-radius:3px}
.vacts{display:grid;grid-template-columns:minmax(0,1fr);grid-auto-columns:52px;grid-auto-flow:column;gap:8px}
.vact{height:52px;border-radius:18px;border:0;background:rgba(255,255,255,.09);display:inline-flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:500;cursor:pointer;padding:0 14px}
.vact:active{transform:scale(.97)}
.vact.pri{background:#5ec8a8;color:#10201b}
.vact[disabled]{opacity:.6}
.vact{position:relative}
.vdot{position:absolute;right:9px;top:9px;width:9px;height:9px;border-radius:50%;background:#e0a03a}
.vplan{display:flex;flex-direction:column;gap:10px}
.prow{display:flex;gap:12px;align-items:baseline;font-size:13.5px;color:rgba(245,238,233,.85)}
.prow b{font-weight:500;font-size:15px;font-variant-numeric:tabular-nums;min-width:44px}
.prow.off{opacity:.45}
.prow .low,.vplan .low{color:#e0a03a}
.pentry{margin-bottom:12px}
.pentry .vopts{flex:1}
.mval{margin-left:auto;font-size:14px;font-variant-numeric:tabular-nums;color:rgba(245,238,233,.8)}
.mval.low{color:#e0a03a}
.scene.sm{height:32px;padding:0 12px;font-size:13px}
.mval + .scene{margin-left:14px}
.scene.warn{background:rgba(224,160,58,.2);border-color:rgba(224,160,58,.6);color:#f3cf8e}
.scene.pri{background:#5ec8a8;color:#10201b;border-color:transparent}
.awaychip{display:inline-flex;align-items:center;gap:8px;align-self:center}
.awaychip .ic{width:18px;height:18px}
.awaychip.guests{background:rgba(94,200,168,.16);border-color:rgba(94,200,168,.5);color:#bdeedd}
.awaychip.away{background:rgba(143,179,255,.16);border-color:rgba(143,179,255,.45);color:#cfdcff}
.vset{display:flex;flex-direction:column;gap:12px}
.vseg{display:flex;flex-direction:column;gap:6px}
.vsl{font-size:12.5px;color:var(--ink2)}
.vopts{display:flex;gap:6px;flex-wrap:wrap}
.opt{flex:1;min-width:60px;height:36px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:none;font-size:13px;font-weight:500;color:rgba(245,238,233,.8);cursor:pointer;padding:0 6px}
.opt.on{background:rgba(94,200,168,.18);border-color:rgba(94,200,168,.55);color:#bdeedd}

.vmapwrap{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.vmapbox{position:relative;display:inline-block;max-width:100%;line-height:0}
.vimg{display:block;max-width:100%;max-height:100%;width:auto;height:auto}
.vov{position:absolute;left:0;top:0;right:0;bottom:0}
.vcrop{position:relative;overflow:hidden;max-width:100%;width:100%}
.vimg.crop{position:absolute;max-width:none;max-height:none;height:auto}
.vsel{position:absolute;border-radius:6px;background:rgba(94,200,168,.18);border:1.5px solid rgba(94,200,168,.65);pointer-events:none}
.vchip{position:absolute;-webkit-transform:translate(-50%,-50%);transform:translate(-50%,-50%);display:inline-flex;align-items:center;gap:4px;height:32px;padding:0 12px;border-radius:16px;border:1px solid rgba(255,255,255,.18);background:rgba(27,22,25,.85);color:var(--ink);font-size:13px;font-weight:500;line-height:1;white-space:nowrap;cursor:pointer}
.vchip .ic{width:14px;height:14px;stroke-width:2.4}
.vchip.on{background:#5ec8a8;border-color:#5ec8a8;color:#10201b}

/* ---------- Panels Klima, Licht, Kameras ---------- */
.phead{display:flex;align-items:flex-end;gap:16px;margin-bottom:16px}
.ptitle{font-size:28px;font-weight:500;letter-spacing:-.01em}
.pacts{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.cname{display:inline-flex;align-items:center;gap:4px;border:0;background:none;padding:0;font-size:16px;font-weight:500;cursor:pointer;text-align:left}
.cname .ic{width:16px;height:16px;color:var(--ink3)}
.cgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.cfloor + .cfloor{margin-top:20px}
.cfhead{display:flex;align-items:center;gap:10px;min-height:38px;margin-bottom:10px}
.ccard{display:flex;flex-direction:column;gap:6px;background:linear-gradient(170deg,rgba(255,255,255,.06),rgba(255,255,255,.03) 60%)!important}
.ccard.hot{background:linear-gradient(170deg,rgba(255,143,92,.16),rgba(255,255,255,.04) 60%)!important;border-color:rgba(255,143,92,.3)!important}
.cnow{font-size:40px;font-weight:300;letter-spacing:-.02em;line-height:1.05;font-variant-numeric:tabular-nums}
.cstate{font-size:13px;color:var(--ink2);min-height:17px}
.cset{display:flex;align-items:center;gap:8px;margin-top:6px}
.ctarget{flex:1;position:relative;text-align:center;font-size:20px;font-weight:500;font-variant-numeric:tabular-nums;cursor:ew-resize;touch-action:none;-webkit-user-select:none;user-select:none;padding-bottom:10px}
.ctarget b{font-weight:500}
.cticks{position:absolute;left:0;bottom:0;width:100%;height:10px;pointer-events:none;-webkit-mask-image:linear-gradient(90deg,transparent,#000 25%,#000 75%,transparent);mask-image:linear-gradient(90deg,transparent,#000 25%,#000 75%,transparent)}
.ctarget span{display:block;font-size:11px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--ink3)}
.lroom{display:flex;flex-direction:column;gap:10px;margin-bottom:18px}
.scgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.sc{height:64px;border-radius:18px;border:1px solid var(--line);background:rgba(40,33,37,.55);color:inherit;font-family:inherit;display:flex;align-items:center;gap:12px;padding:0 14px;cursor:pointer;text-align:left;transition:background .3s,border-color .3s}
.sc:active{transform:scale(.97)}
.sc .scic{width:32px;height:32px;flex:none;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.08)}
.sc .scic .ic{width:15px;height:15px}
.sc .nm{font-size:15px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sc.fired{border-color:rgba(242,166,90,.5);background:rgba(242,166,90,.16)}
.sc.fired .scic{background:var(--light);color:#2a1a0e}
.lt.na{opacity:.5}
.camgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.card.cam{padding:0;overflow:hidden;cursor:pointer;text-align:left;aspect-ratio:16/9;position:relative}
.cam img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;background:#111}
.camname{position:absolute;left:12px;bottom:10px;padding:6px 10px;border-radius:10px;background:rgba(0,0,0,.55);font-size:13px;font-weight:500}
.camlive{position:absolute;left:0;top:0;right:0;bottom:0;background:#000;border-radius:24px;overflow:hidden;z-index:3;display:flex;align-items:center;justify-content:center}
.camlive img{max-width:100%;max-height:100%}
.camlive .round{position:absolute;right:14px;top:14px}

/* ---------- Zweite Ebene (Raumansicht) ---------- */
.dback{position:absolute;left:0;top:0;right:0;bottom:0;background:rgba(15,12,14,.6);z-index:5}
.detail{position:absolute;left:50%;top:50%;-webkit-transform:translate(-50%,-50%);transform:translate(-50%,-50%);width:460px;max-width:92%;max-height:88%;overflow-y:auto;-webkit-overflow-scrolling:touch;z-index:6;padding:20px 22px 22px;border-radius:26px;background:#2a2327;border:1px solid rgba(255,255,255,.1);box-shadow:0 20px 50px rgba(0,0,0,.5);display:flex;flex-direction:column;gap:14px}
.lite .detail{box-shadow:none}
.dhead{display:flex;align-items:flex-start;gap:12px}
.dhead .round{margin-left:auto}
.dtitle{font-size:22px;font-weight:500}
.drow{display:flex;align-items:center;gap:10px;font-size:15px;font-weight:500}
.drow .sw,.drow .dval,.drow .cap{margin-left:auto}
.dval{font-size:14px;color:var(--ink2);font-variant-numeric:tabular-nums}
.dslider{display:flex;flex-direction:column;gap:10px}
.detail input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:36px;border-radius:18px;background:rgba(255,255,255,.1);outline:none;margin:0}
.detail input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:30px;height:30px;border-radius:50%;background:var(--ink);box-shadow:0 2px 8px rgba(0,0,0,.4);border:0}
.detail input.ctrange{background:linear-gradient(90deg,#ffb35c,#fff3e0 50%,#cfe3ff)}
.swatches{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:8px}
.swatch{height:40px;border-radius:12px;border:2px solid rgba(255,255,255,.12);cursor:pointer}
.dclimate{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--line)}
.dclimate:first-of-type{border-top:0;padding-top:0}
.dname{font-size:16px;font-weight:500}
.dlabel{font-size:11px;font-weight:500;letter-spacing:.12em;text-transform:uppercase;color:var(--ink3);margin-top:4px}
.modes.left{justify-content:flex-start}
.stds{display:flex;flex-direction:column;gap:4px}
.drow.std{min-height:44px}
.drow.std.act > span:first-child{color:#ffb38a}
.stdset{margin-left:auto;display:inline-flex;align-items:center;gap:10px}
.stdset b{min-width:52px;text-align:center;font-weight:500;font-size:16px;font-variant-numeric:tabular-nums}
.round.sm{width:36px;height:36px}
.round.sm .ic{width:16px;height:16px}

.lcolors{margin-left:auto;display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.lcol{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600}
.lcol input{width:34px;height:28px;border:0;padding:0;background:none;cursor:pointer}


/* ---------- Geräte (Schaltsteckdosen, Ventile) ---------- */
.lt.dev{touch-action:manipulation}
.lt.dev.on{border-color:rgba(242,166,90,.35);background:linear-gradient(160deg,rgba(242,166,90,.16),rgba(40,33,37,.55) 70%)}
.lt.dev.warm.on{border-color:rgba(255,143,92,.4);background:linear-gradient(160deg,rgba(255,143,92,.2),rgba(40,33,37,.55) 70%)}
.lt.dev.warm.on .bulb{background:var(--heat)}
.lt.dev.sb{border-color:rgba(169,198,255,.3)}
.lt.dev.sb .bulb{background:rgba(169,198,255,.22);color:var(--alert)}
.dbadge{position:absolute;right:10px;top:12px;display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 8px;border-radius:12px;background:rgba(0,0,0,.25);font-size:12px;font-weight:500;color:#ffb08a;font-variant-numeric:tabular-nums}
.dbadge .ic{width:13px;height:13px}
.dbadge.plain{background:none;color:var(--ink3);padding:0}
.dbadge.plain .ic{width:16px;height:16px}
.pcard{flex:none;display:flex;flex-direction:column;gap:12px;padding:16px 18px;border-radius:22px;border:1px solid rgba(242,166,90,.28);background:linear-gradient(170deg,rgba(242,166,90,.12),rgba(40,33,37,.5) 55%)}
.pcard.paused{border-color:var(--line);background:rgba(255,255,255,.04)}
.pcard.valve{border-color:rgba(120,170,255,.25);background:linear-gradient(170deg,rgba(120,170,255,.1),rgba(40,33,37,.5) 55%)}
.pchead{display:flex;align-items:center;gap:12px}
.pchead .sw{margin-left:auto}
.pcic{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--light);color:#2a1a0e;flex:none}
.pcard.paused .pcic{background:rgba(255,255,255,.08);color:var(--ink2)}
.pcard.valve .pcic{background:rgba(120,170,255,.2);color:var(--alert)}
.pcst{font-size:15px;font-weight:500;margin-top:2px;font-variant-numeric:tabular-nums}
.pday{display:flex;flex-direction:column;gap:5px}
.pdbar{position:relative;height:26px;border-radius:9px;background:rgba(255,255,255,.07);overflow:hidden}
.pdbar i{position:absolute;top:0;bottom:0;background:rgba(242,166,90,.45)}
.pcard.paused .pdbar i{background:rgba(255,255,255,.12)}
.pdbar b{position:absolute;top:-2px;bottom:-2px;width:2px;background:var(--ink)}
.pdax{display:flex;justify-content:space-between;font-size:11px;color:var(--ink3);font-variant-numeric:tabular-nums}
.prow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.prow .mode{height:40px;padding:0 14px;font-size:14px}
.pcard.valve .mode:active{background:rgba(120,170,255,.2)}
.pstart{margin-left:auto;display:inline-flex;align-items:center;gap:8px}
.pstart b{min-width:52px;text-align:center;font-weight:500;font-variant-numeric:tabular-nums}
.pstats{display:flex;flex-direction:column;gap:7px;font-size:13.5px;color:rgba(245,238,233,.78);padding-top:10px;border-top:1px solid var(--line)}
.pstats div{display:flex}
.pstats div span:last-child{margin-left:auto;color:var(--ink)}
.pstats .isopen{color:var(--alert)!important}
.sw[disabled]{opacity:.35}
.dbig{display:flex;align-items:center;justify-content:center;gap:8px;height:50px;border-radius:18px;border:0;background:rgba(255,255,255,.1);font-size:15px;font-weight:600;cursor:pointer}
.dbig.go{background:rgba(94,200,168,.2);color:#8fdcc4}
.tgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.tgrid .mode{height:48px;font-size:15px}
.dlink{display:flex;align-items:center;justify-content:space-between;height:44px;padding:0 4px;border:0;background:none;color:var(--ink2);font-size:14px;cursor:pointer}
.dlink .ic{width:16px;height:16px}
.cicon{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:rgba(255,143,92,.18);color:#ffb08a}
.ctext{font-size:14.5px;line-height:1.5;color:rgba(245,238,233,.72)}
.cbtns{display:flex;gap:10px}
.cbtns .scene{flex:1;height:50px;border-radius:18px;font-weight:600}
.scene.go{background:var(--heat);border-color:var(--heat);color:#2a1a0e}
.dgraph{display:flex;flex-direction:column;gap:4px}
.dgraph svg{width:100%;height:70px;display:block}
.dstats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.dstats div{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.05)}
.dstats b{font-size:16px;font-weight:500;font-variant-numeric:tabular-nums}

.cons{display:flex;flex-direction:column;margin-top:10px}
.chd,.crow{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(40px,1fr) 78px 84px 84px;align-items:center;gap:12px;font-size:13.5px;font-variant-numeric:tabular-nums}
.chd{font-size:11.5px;color:var(--ink3);padding-bottom:6px}
.chd span:nth-child(n+3),.crow > span:nth-child(n+3){text-align:right}
.crow{min-height:48px;border-top:1px solid rgba(255,255,255,.07)}
.crow .nm{display:flex;flex-direction:column;min-width:0}
.crow .nm b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.crow .nm small{font-size:12px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.crow .bar{height:7px;border-radius:4px;background:rgba(255,255,255,.07);overflow:hidden}
.crow .bar i{display:block;height:100%;border-radius:4px}
.crow > span:nth-child(n+4){color:var(--ink2)}
.crow.na{opacity:.5}
.cons.compact .chd,.cons.compact .crow{grid-template-columns:minmax(0,1.5fr) minmax(40px,1fr) 92px}
.cons.compact{margin-top:6px}
.ekpis.emain .kpi{min-height:0;gap:4px;padding-top:14px;padding-bottom:14px}
.cons.compact .crow{min-height:38px}
.cfoot{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:6px}
.cfoot .emore{margin-left:auto}
.ekpis.eone .kpi{flex:0 1 50%}
.crow.crest .nm b{color:var(--ink2)}
.crow.sub .nm{padding-left:18px;position:relative}
.crow.sub .nm:before{content:"";position:absolute;left:4px;top:4px;bottom:18px;width:8px;border-left:1.5px solid rgba(255,255,255,.18);border-bottom:1.5px solid rgba(255,255,255,.18);border-bottom-left-radius:5px}
.crow.sub.d2 .nm{padding-left:34px}
.crow.sub.d2 .nm:before{left:20px}
.crow.sub.d3 .nm{padding-left:50px}
.crow.sub.d3 .nm:before{left:36px}
.chead .seg{margin-left:auto}

/* ---------- Einstellungen (wie die iPad-Einstellungen: Seitenleiste, gruppierte Listen) ---------- */
.settings.open{display:flex}
.ssb{width:320px;flex:none;height:100%;box-sizing:border-box;padding:16px 16px 20px;background:#151113;border-right:1px solid rgba(255,255,255,.07);display:flex;flex-direction:column;gap:12px;overflow-y:auto;-webkit-overflow-scrolling:touch}
.ssbhd{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex:none}
.sdone{display:none;border:0;background:none;color:#5aa2ff;font-size:16.5px;font-weight:600;padding:6px 6px;cursor:pointer}
.ssbtitle{font-size:30px;font-weight:600;letter-spacing:-.01em;padding:6px 6px 0}
.ssearch{display:flex;align-items:center;gap:8px;height:38px;padding:0 10px;border-radius:11px;background:rgba(255,255,255,.08);color:var(--ink3);flex:none}
.ssearch .ic{width:17px;height:17px}
.ssearch input{flex:1;min-width:0;border:0;background:none;font:inherit;font-size:15.5px;color:var(--ink);outline:none;-webkit-appearance:none;appearance:none}
.sabout{display:flex;align-items:center;gap:12px;padding:9px 12px;border-radius:14px;border:0;background:rgba(255,255,255,.06);text-align:left;cursor:pointer;flex:none}
.sabout.on{background:#2f7cf6}
.sabout .t{font-size:16px;font-weight:500}
.sabout .d{font-size:13px;color:var(--ink2)}
.sabout > .ic{margin-left:auto;width:15px;height:15px;color:var(--ink3)}
.sapp{width:42px;height:42px;border-radius:11px;background:linear-gradient(150deg,#5a2f3c,#2a1f24);display:grid;place-items:center;color:var(--light);flex:none}
.sapp .ic{width:22px;height:22px}
.sgrp{border-radius:14px;background:rgba(255,255,255,.06);overflow:hidden;flex:none}
.sitem{position:relative;display:flex;align-items:center;gap:12px;width:100%;height:44px;padding:0 12px;border:0;background:none;text-align:left;font-size:15.5px;cursor:pointer}
.sitem + .sitem:before{content:"";position:absolute;left:52px;right:0;top:0;height:1px;background:rgba(255,255,255,.07)}
.sitem.on{background:#2f7cf6}
.sitem.on:before,.sitem.on + .sitem:before{display:none}
.stile{width:28px;height:28px;border-radius:7px;display:grid;place-items:center;color:#fff;flex:none}
.stile .ic{width:17px;height:17px;stroke-width:2}
.stile.lg{width:40px;height:40px;border-radius:10px}
.stile.lg .ic{width:23px;height:23px}
.stile.xl{width:64px;height:64px;border-radius:15px}
.stile.xl .ic{width:36px;height:36px}
.igal{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:4px;padding:10px}
.igi{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 2px 7px;border:0;border-radius:12px;background:none;color:var(--ink2);font:inherit;font-size:11.5px;line-height:1.2;text-align:center;cursor:pointer;min-width:0}
.igi span{max-width:100%;overflow-wrap:break-word;-webkit-hyphens:auto;hyphens:auto}
.igi:active{background:rgba(255,255,255,.06)}
.igi.on{color:var(--ink);font-weight:600}
.spn{flex:1;min-width:0;display:flex;flex-direction:column;height:100%}
.snb{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:56px;padding:0 20px;flex:none}
.snbt{font-size:17px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:380px}
.snb .done{justify-self:end;margin:0;height:auto;padding:6px 0;border:0;background:none;color:#5aa2ff;font-size:16.5px;font-weight:600}
.sback{display:inline-flex;align-items:center;gap:2px;border:0;background:none;color:#5aa2ff;font-size:16.5px;padding:6px 0;cursor:pointer}
.sback .ic{width:20px;height:20px;stroke-width:2.4}
.sback.mob{display:none}
.spbody{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:6px 28px 40px;display:flex;flex-direction:column;gap:24px}
.spbody > *{flex:none}
.sec{display:flex;flex-direction:column;gap:7px}
.shdr{font-size:13px;color:var(--ink3);text-transform:uppercase;letter-spacing:.04em;padding:0 16px}
.sfoot{font-size:13px;line-height:1.4;color:var(--ink3);padding:0 16px}
.settings .group{border-radius:14px;background:rgba(255,255,255,.06);border:0}
.settings .row{position:relative;min-height:48px;padding:7px 16px;gap:12px;border-bottom:0;width:100%;box-sizing:border-box;text-align:left}
.settings .row + .row:before{content:"";position:absolute;left:16px;right:0;top:0;height:1px;background:rgba(255,255,255,.07)}
.settings .row.dev + .row.dev:before{left:56px}
.settings .row .t{font-size:16px;font-weight:400}
.settings .row .d{font-size:13px;color:var(--ink3);margin-top:1px}
.settings button.row{display:flex;align-items:center;border:0;background:none;cursor:pointer;font:inherit;color:inherit}
.settings button.row:active{background:rgba(255,255,255,.06)}
.row .val{margin-left:auto;font-size:15.5px;color:var(--ink3);white-space:nowrap;font-variant-numeric:tabular-nums}
.row.link > .ic{width:15px;height:15px;color:rgba(245,238,233,.32);flex:none}
.row.link .val + .ic{margin-left:4px}
.row.link > div + .ic,.row.link > .chk + .ic{margin-left:auto}
.chk{margin-left:auto;color:#5aa2ff}
.chk .ic{width:20px;height:20px;stroke-width:2.6}
.settings .sw.on{background:#34c759}
.settings select.ent{border:0;background:transparent;color:var(--ink3);font-size:15px;text-align:right;text-align-last:right;max-width:320px;padding:0 4px}
.settings .dinput{border:0;background:rgba(255,255,255,.08);height:34px;border-radius:9px}
.tinput{margin-left:auto;min-width:0;width:60%;border:0;background:none;font:inherit;font-size:16px;color:var(--ink3);text-align:right;outline:none}
.tinput:focus{color:var(--ink)}
.seg.wide{display:flex;margin:0;padding:2px;border-radius:9px;background:rgba(255,255,255,.08)}
.seg.wide button{flex:1;height:30px;border-radius:7px;font-size:14px}
.seg.wide button.on{background:rgba(255,255,255,.2)}
.sbtn{margin-left:auto;height:34px;padding:0 14px;border-radius:17px;border:0;background:rgba(255,255,255,.1);font-size:14px;font-weight:600;white-space:nowrap;cursor:pointer}
.sbtn.blue{background:#2f7cf6;color:#fff}
.sbtn + .sbtn{margin-left:0}
.snew{display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:14px;background:rgba(47,124,246,.14);border:1px solid rgba(90,162,255,.3)}
.snew .t{font-size:16px;font-weight:500}
.snew .d{font-size:13.5px;color:var(--ink2)}
.dhero{display:flex;flex-direction:column;align-items:center;gap:4px;padding-top:4px;text-align:center}
.dhero .t{font-size:22px;font-weight:600;margin-top:6px}
.dhero .d{font-size:14px;color:var(--ink3)}
.dhero .st{font-size:14px;color:var(--ink2)}
.dhero .st.on{color:#f6c48f}
.stepper{display:inline-flex;align-items:center;border-radius:9px;background:rgba(255,255,255,.1);overflow:hidden;margin-left:10px;flex:none}
.stepper button{width:46px;height:32px;border:0;background:none;font-size:20px;cursor:pointer}
.stepper button:disabled{opacity:.3}
.smove{margin-left:auto}
.smove + .sw{margin-left:0}
.smove .ic{width:15px;height:15px;display:block;margin:0 auto}
.smove button:first-child .ic{transform:rotate(-90deg)}
.smove button:last-child .ic{transform:rotate(90deg)}
.stepper i{width:1px;height:18px;background:rgba(255,255,255,.15)}
.sres{display:flex;flex-direction:column;gap:14px}
.sreshd{font-size:20px;font-weight:600;padding:0 4px}
.sres .shdr{display:none}

/* ---------- Hinweise, Fenster, Verbindung, Ruhemodus ---------- */
.chips{flex-wrap:wrap;justify-content:flex-end}
.chip{white-space:nowrap;gap:6px;padding:0 12px 0 10px}
.chip.warn{padding-right:11px}
.seg button{white-space:nowrap}
button.chip:active{background:rgba(255,255,255,.12)}
.chip.warn{background:rgba(120,170,255,.16);border-color:rgba(120,170,255,.3);color:var(--alert);font-variant-numeric:tabular-nums}
.chip.warn small{color:inherit}
.infosheet{left:50%;right:auto;top:50%;bottom:auto;width:520px;max-width:calc(100% - 48px);max-height:calc(100% - 44px);transform:translate(-50%,-50%)}
.infosheet .edbody{display:flex;flex-direction:column;gap:10px}
.infosheet .row{width:100%;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.07);font:inherit;color:inherit;text-align:left;cursor:pointer}
.infosheet .row:last-child{border-bottom:0}
.infosheet .row > .ic{color:var(--ink3)}
.ilbl{font-size:12.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--ink3);padding:6px 4px 0}
.ival{margin-left:auto;font-size:14px;color:var(--ink2);white-space:nowrap;font-variant-numeric:tabular-nums}
.ival.low{color:var(--alert)}
.offline{position:absolute;left:50%;bottom:96px;transform:translateX(-50%);z-index:8;display:none;align-items:center;gap:8px;padding:9px 16px;border-radius:16px;background:#5a2a2a;color:#ffd9d2;font-size:14px;font-weight:500;white-space:nowrap;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.isoffline .offline{display:flex}
.isoffline .toast{bottom:146px}
.lite .offline{box-shadow:none}
.rest{position:absolute;inset:0;z-index:9;display:none;background:#000;color:rgba(245,238,233,.5);cursor:pointer;-webkit-user-select:none;user-select:none}
.resting .rest{display:block}
.restbox{position:absolute;left:50%;top:50%;text-align:center;transform:translate(-50%,-50%)}
.restclock{font-size:132px;font-weight:200;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.restdate{font-size:20px;margin-top:12px}

.crow > span small{display:block;font-size:11.5px;color:var(--ink3)}
.dstats small{display:block;font-size:12px}
.ssearch.pk{margin:0 0 -8px}
.settings button.row .val{min-width:0;max-width:52%;overflow:hidden;text-overflow:ellipsis}
.settings button.row > div{min-width:0}
.settings .row .seg{flex:none}

/* ---------- Handy (schmaler als 600 px): eine Spalte, Leiste unten über die ganze Breite ---------- */
@media (max-width: 600px){
.schema .sl{font-size:19px}
.schema .ss{font-size:16px}
.schema .sv{font-size:16px}
.eschema .card{padding-left:10px;padding-right:10px}
/* Sichere Bereiche (Statusleiste, Dynamic Island, Home-Balken); HA setzt viewport-fit=cover. */
:host{--sat:env(safe-area-inset-top,0px);--sab:env(safe-area-inset-bottom,0px);--dockb:max(8px,calc(var(--sab) - 10px))}
.home{display:block;position:relative;flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;border-top:var(--sat) solid transparent}
.glow{left:-170px;top:-210px;width:520px;height:440px}
.home > header{flex-wrap:wrap;align-items:flex-end;gap:14px 8px;padding:18px 16px 0}
.clock{font-size:40px}
.weather{margin-left:auto;gap:8px}
.weather .ic{width:24px;height:24px}
.weather .t{font-size:19px}
.weather .s{font-size:12px;max-width:84px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chips{order:3;flex:1 0 100%;margin:0 -16px 0 0;padding:0 16px 2px 0;overflow-x:auto;-webkit-overflow-scrolling:touch}
.chip{flex:none;height:36px;font-size:13.5px}
.home > header .gear{position:relative;right:auto;top:auto;bottom:auto;width:44px;height:44px;margin-bottom:-2px}
.home > header .gear .ring{width:46px;height:46px}
.body{flex:none;flex-direction:column;gap:14px;padding:16px 16px calc(var(--dockb) + 86px)}
.side{width:auto;flex:none;padding:14px 16px;gap:10px;border-radius:24px}
.rooms{flex:none;overflow:visible;gap:14px;padding-bottom:0}
.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.tile{height:96px;padding:14px 14px 12px;border-radius:24px}
.tname{font-size:17px}
.pill{height:24px;font-size:12px}
nav.dock{left:12px;right:12px;bottom:var(--dockb);-webkit-transform:none;transform:none;padding:5px;gap:2px;border-radius:24px}
.dockbtn{flex:1;width:auto;min-width:0;height:52px;font-size:11px}
.toast{bottom:calc(var(--dockb) + 78px);white-space:normal;max-width:88%;text-align:center}

.sheet{left:0;right:0;top:0;bottom:0;border-radius:0;border:0;border-top:var(--sat) solid transparent;padding:18px 16px calc(24px + var(--sab));gap:14px;overflow-y:auto;-webkit-overflow-scrolling:touch}
.edsheet{overflow:hidden}
.shead{flex-wrap:wrap;gap:12px}
.shead > div:first-child{flex:1 1 auto;min-width:0}
.sname{font-size:26px}
.shead > .round{order:2}
.shead .scenes{order:3;flex:1 0 100%;margin:0 -16px 0 0;padding-right:16px;overflow-x:auto;-webkit-overflow-scrolling:touch}
.scene{flex:none;height:36px;font-size:13.5px}
.sbody,.sbody.noheat{display:flex;flex-direction:column;gap:14px;flex:none}
.sright{overflow:visible;flex:none}
.card.heat{align-self:stretch}
.lights{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.lt{height:108px}
.covers{flex:none;min-height:0;height:230px;margin-right:-16px;padding-right:16px}
.detail{left:12px;right:12px;width:auto;max-width:none;-webkit-transform:translateY(-50%);transform:translateY(-50%)}

.view{left:16px;right:16px;top:calc(18px + var(--sat));bottom:calc(var(--dockb) + 72px)}
.view .card,.vlayer .card{border-radius:24px;padding:14px 16px}
.phead{flex-wrap:wrap;align-items:center;gap:10px 8px;margin-bottom:14px}
.phead > div:first-child{flex:1 1 auto}
.phead.wide > div:first-child{flex-basis:100%}
.phead.wide .pacts{flex:1 0 100%;margin-left:0;justify-content:flex-start}
.ptitle{font-size:26px}
.cgrid{grid-template-columns:minmax(0,1fr);gap:10px}
.view .ccard,.vlayer .ccard{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:10px;row-gap:2px;align-items:center;padding:12px 12px 12px 16px}
.view .ccard > *,.vlayer .ccard > *{grid-column:1}
.view .ccard .cset,.vlayer .ccard .cset{grid-column:2;grid-row:1 / span 3;margin-top:0;gap:6px}
.ccard .ctarget{flex:none;width:84px;font-size:19px}
.ccard .cset .round{width:40px;height:40px}
.cnow{font-size:32px}
.cstate{font-size:12.5px}
.scgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.camgrid{grid-template-columns:minmax(0,1fr)}

.ekpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.ekpis .kpi{min-height:0}
.ekpis .kpi:last-child:nth-child(odd){grid-column:1 / -1}
.kpi .v,.efc .v{font-size:26px}
.kpi .v small,.efc .v small{font-size:13px}
.eur{font-size:13.5px}
.kpi .s{white-space:normal}
.erow,.erow.half{grid-template-columns:minmax(0,1fr);gap:12px;margin-top:12px}
.chead{flex-wrap:wrap;gap:8px 10px}
.chead .leg{order:3;flex:1 0 100%;margin-left:0;flex-wrap:wrap;gap:6px 12px}
.chead .leg + .emore{margin-left:auto}
.yax,.pwrap{height:150px}
.gplot{grid-template-columns:minmax(0,1fr);gap:0;margin-top:14px}
.gtoday{padding:30px 0 0;border-left:0;border-top:1px solid var(--line);margin-top:14px}
.edsheet > .chead{flex-wrap:wrap}
.edsheet .ptitle{font-size:26px}
.edsheet > .chead > .round{order:2}
.etabs{order:3;flex:1 0 100%;margin-left:0}
.etab{flex:1 1 auto;padding:0 4px;white-space:nowrap;min-width:0;font-size:12.5px}
.epart{grid-template-columns:minmax(0,1.5fr) minmax(40px,1fr) 64px 38px}
.chd,.crow{grid-template-columns:minmax(0,1.6fr) 62px 70px 70px;gap:8px;font-size:12.5px}
.chd span:nth-child(2),.crow .bar{display:none}
.cons.compact .chd,.cons.compact .crow{grid-template-columns:minmax(0,1fr) 92px}

.vgrid{display:flex;flex-direction:column;gap:12px;height:auto}
.vside{display:contents}
.vstatus{-webkit-box-ordinal-group:0;order:-1}
.vmap,.vmapwrap{flex:none}
.vcrop{width:100%!important}
.vrooms{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.vacts{grid-auto-columns:46px}
.vact{height:46px}

.ssb{width:100%;border-right:0;padding:calc(12px + var(--sat)) 16px calc(16px + var(--sab))}
.settings.pane .ssb{display:none}
.settings:not(.pane) .spn{display:none}
.sitem.on,.sabout.on{background:none}
.sitem.on:before{display:block}
.snb{padding:var(--sat) 12px 0;height:calc(52px + var(--sat))}
.sback.mob{display:inline-flex}
.sdone{display:block;align-self:flex-start}
.igal{grid-template-columns:repeat(4,minmax(0,1fr));padding:8px 6px}
.snbt{max-width:180px}
.spbody{padding:6px 16px calc(32px + var(--sab))}
.settings .row{flex-wrap:wrap}
.settings button.row{flex-wrap:nowrap}
.settings button.row > div{min-width:0;flex:1 1 auto}
.settings button.row .val{min-width:0;overflow:hidden;text-overflow:ellipsis;max-width:45%}
.settings select.ent{max-width:100%}
.snew{flex-wrap:wrap}
.dstats{grid-template-columns:repeat(3,minmax(0,1fr))}
.tgrid{grid-template-columns:repeat(2,minmax(0,1fr))}
.chips{flex-wrap:nowrap;justify-content:flex-start}
.infosheet{width:auto;max-width:none;max-height:none;transform:none}
.offline{bottom:calc(var(--dockb) + 78px)}
.isoffline .toast{bottom:calc(var(--dockb) + 128px)}
.restclock{font-size:84px}
.restdate{font-size:17px}
}
`;
