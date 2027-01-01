/**
 * Shadow DOM styles. Theme through CSS custom properties set on the element (or any ancestor), e.g.
 *   stan-credit-offer { --stan-primary: #9c4231; --stan-radius: 8px; }
 * Default colours meet WCAG AA contrast (text >= 4.5:1 on their background).
 */
export const STYLES: string = `
:host {
  --_primary: var(--stan-primary, #0b5d3b);
  --_on-primary: var(--stan-on-primary, #ffffff);
  --_bg: var(--stan-bg, #ffffff);
  --_surface: var(--stan-surface, #f3f6f4);
  --_fg: var(--stan-fg, #18201c);
  --_muted: var(--stan-muted, #4f5b55);
  --_border: var(--stan-border, #d3dcd7);
  --_danger: var(--stan-danger, #9f2a1f);
  --_success: var(--stan-success, #17613a);
  --_warning: var(--stan-warning, #7a5200);
  --_focus: var(--stan-focus, #1a56c8);
  --_radius: var(--stan-radius, 12px);
  --_font: var(--stan-font, inherit);
  display: block;
  font-family: var(--_font);
  color: var(--_fg);
  line-height: 1.45;
  max-width: var(--stan-max-width, 560px);
}
:host([hidden]), [hidden] { display: none !important; }
:host([theme="dark"]) {
  --_primary: var(--stan-primary, #5fd19b);
  --_on-primary: var(--stan-on-primary, #07261a);
  --_bg: var(--stan-bg, #141a17);
  --_surface: var(--stan-surface, #1d2521);
  --_fg: var(--stan-fg, #eef3f0);
  --_muted: var(--stan-muted, #b3c0b9);
  --_border: var(--stan-border, #34403a);
  --_danger: var(--stan-danger, #ff9a8f);
  --_success: var(--stan-success, #7fe0ac);
  --_warning: var(--stan-warning, #f2c66b);
  --_focus: var(--stan-focus, #8db4ff);
}
* { box-sizing: border-box; }
.card { background: var(--_bg); border: 1px solid var(--_border); border-radius: var(--_radius); padding: 20px; }
h2 { font-size: 1.15rem; margin: 0; line-height: 1.3; }
h3 { font-size: 1rem; margin: 0 0 12px; }
h2:focus, h3:focus { outline: none; }
.sub { margin: 2px 0 16px; color: var(--_muted); font-size: .9rem; }
.durations { border: 0; margin: 0 0 16px; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: 8px; }
.durations legend { font-weight: 600; font-size: .9rem; margin-bottom: 8px; padding: 0; }
.opt { position: relative; display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1.5px solid var(--_border); border-radius: calc(var(--_radius) - 4px); cursor: pointer; background: var(--_bg); transition: border-color .15s, background .15s; }
.opt input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.opt-main { font-weight: 700; }
.opt-sub { font-size: .82rem; color: var(--_muted); }
.opt:hover { border-color: var(--_primary); }
.opt:has(input:checked), .opt.checked { border-color: var(--_primary); background: var(--_surface); box-shadow: inset 0 0 0 1px var(--_primary); }
.opt:has(input:focus-visible) { outline: 3px solid var(--_focus); outline-offset: 2px; }
.facts { display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; margin: 0 0 12px; padding: 14px; background: var(--_surface); border-radius: calc(var(--_radius) - 4px); font-size: .92rem; }
.facts dt { color: var(--_muted); }
.facts dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
.facts .strong { color: var(--_fg); font-weight: 700; }
.facts .sep { grid-column: 1 / -1; border-top: 1px solid var(--_border); height: 0; }
details { margin: 0 0 12px; border: 1px solid var(--_border); border-radius: calc(var(--_radius) - 4px); }
summary { cursor: pointer; padding: 10px 12px; font-weight: 600; font-size: .92rem; border-radius: calc(var(--_radius) - 4px); }
summary:focus-visible { outline: 3px solid var(--_focus); outline-offset: 2px; }
.table-wrap { overflow-x: auto; padding: 0 12px 10px; }
table { width: 100%; border-collapse: collapse; font-size: .85rem; font-variant-numeric: tabular-nums; }
th, td { padding: 6px 4px; text-align: right; border-bottom: 1px solid var(--_border); white-space: nowrap; }
th:first-child, td:first-child, th:nth-child(2), td:nth-child(2) { text-align: left; }
th { color: var(--_muted); font-weight: 600; }
.legal { font-size: .78rem; color: var(--_muted); margin: 0 0 14px; }
.badge { display: inline-block; font-size: .78rem; font-weight: 600; color: var(--_warning); border: 1px solid currentColor; border-radius: 999px; padding: 2px 10px; margin: 0 0 12px; }
.alert { padding: 10px 12px; border-radius: calc(var(--_radius) - 4px); border: 1px solid var(--_danger); color: var(--_danger); font-size: .9rem; margin: 0 0 12px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 46px; padding: 10px 18px; border-radius: calc(var(--_radius) - 4px); font: inherit; font-weight: 700; font-size: 1rem; text-decoration: none; cursor: pointer; border: 2px solid var(--_primary); }
.btn.primary { background: var(--_primary); color: var(--_on-primary); }
.btn.secondary { background: transparent; color: var(--_primary); }
.btn:hover { filter: brightness(1.08); }
.btn:focus-visible, .link:focus-visible, a:focus-visible { outline: 3px solid var(--_focus); outline-offset: 2px; }
.btn[disabled] { opacity: .6; cursor: progress; }
.link { background: none; border: 0; padding: 8px 0; color: var(--_primary); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
.consent { display: flex; flex-direction: column; gap: 14px; }
.channel { display: flex; flex-direction: column; gap: 10px; }
.channel p { margin: 0; font-size: .9rem; color: var(--_muted); }
.channel.app { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 16px; }
.app-text { flex: 1 1 200px; display: flex; flex-direction: column; gap: 10px; }
.or { display: flex; align-items: center; gap: 10px; color: var(--_muted); font-size: .85rem; }
.or::before, .or::after { content: ""; flex: 1; border-top: 1px solid var(--_border); }
.qrbox { flex: 0 0 auto; width: 168px; max-width: 100%; background: #fff; padding: 6px; border-radius: 8px; border: 1px solid var(--_border); }
.qrbox svg { display: block; width: 100%; height: auto; }
.status { display: flex; align-items: center; gap: 10px; margin: 16px 0 4px; font-weight: 600; }
.countdown { margin: 0 0 8px; color: var(--_muted); font-size: .88rem; font-variant-numeric: tabular-nums; }
.warn { color: var(--_warning); font-size: .85rem; margin: 0; }
.spinner { width: 18px; height: 18px; border-radius: 50%; border: 3px solid var(--_border); border-top-color: var(--_primary); animation: spin .9s linear infinite; flex: none; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 3s; } .opt { transition: none; } }
.final { display: flex; gap: 12px; align-items: flex-start; margin-bottom: 12px; }
.final .icon { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; color: var(--_bg); }
.final.ok .icon { background: var(--_success); }
.final.ko .icon { background: var(--_danger); }
.final.info .icon { background: var(--_muted); }
.final p { margin: 3px 0 0; }
.loading { display: flex; align-items: center; gap: 10px; color: var(--_muted); padding: 8px 0; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 420px) { .card { padding: 16px; } .channel.app { justify-content: center; } }
`;
