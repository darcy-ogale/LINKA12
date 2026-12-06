/**
 * The light "app skeleton" LINKA shows when a page is REFRESHED (a first visit keeps the logo loading screen).
 * It looks like the app, a top bar, side lists and grey post cards, so nothing jumps when the real page arrives.
 *
 * One source, two uses:
 *   - vite.config.js bakes it into index.html, so it is on screen before any script has run;
 *   - <AppSkeleton> renders the same markup while the app signs in.
 * Light by default; a refresh in dark mode gets the dark version (the app remembers the appearance in localStorage `linka_dark`).
 */

const lines = (n, widths) => Array.from({ length: n }, (_, i) => `<div class="lk-sk-row"><i class="lk-sk-av"></i><i class="lk-sk-ln" style="width:${widths[i % widths.length]}%"></i></div>`).join('');

const post = `<div class="lk-sk-card"><div class="lk-sk-row"><i class="lk-sk-av"></i><div class="lk-sk-lines"><i class="lk-sk-ln" style="width:44%"></i><i class="lk-sk-ln sm" style="width:26%"></i></div></div><i class="lk-sk-ln" style="width:94%"></i><i class="lk-sk-ln" style="width:68%"></i><i class="lk-sk-img"></i></div>`;

export const skeletonInner = `<div class="lk-sk-bar"><i class="lk-sk-logo"></i><i class="lk-sk-search"></i><span class="lk-sk-sp"></span><i class="lk-sk-dot"></i><i class="lk-sk-dot"></i><i class="lk-sk-dot"></i></div>`
  + `<div class="lk-sk-cols">`
  + `<div class="lk-sk-side">${lines(6, [62, 48, 70, 54, 66, 44])}</div>`
  + `<div class="lk-sk-main"><div class="lk-sk-card lk-sk-stories"><i class="lk-sk-story"></i><i class="lk-sk-story"></i><i class="lk-sk-story"></i><i class="lk-sk-story"></i></div>${post}${post}</div>`
  + `<div class="lk-sk-side">${lines(5, [58, 72, 50, 64, 46])}</div>`
  + `</div>`
  + `<div class="lk-sk-tabs"><i></i><i></i><i class="mid"></i><i></i><i></i></div>`;

/** The copy in index.html: hidden unless the page is a refresh (index.html's first script adds `lk-refresh` to <html>). */
export const skeletonStatic = `<div class="lk-sk lk-sk-static" aria-hidden="true">${skeletonInner}</div>`;

export const skeletonCss = `
.lk-sk-static{display:none}
html.lk-refresh .lk-sk-static{display:block}
.lk-sk{position:fixed;inset:0;z-index:9990;overflow:hidden;background:#f0f2f5;font-size:0;line-height:0;color:#1c1e21}
.lk-sk *{box-sizing:border-box}
.lk-sk i{display:block;position:relative;overflow:hidden;background:#e2e6ec;border-radius:8px;flex:none}
.lk-sk i::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.7),transparent);transform:translateX(-100%);animation:lk-sk-sweep 1.4s ease-in-out infinite}
@keyframes lk-sk-sweep{to{transform:translateX(100%)}}
.lk-sk-bar{height:56px;display:flex;align-items:center;gap:12px;padding:0 16px;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.lk-sk-logo{width:40px;height:40px;border-radius:50%!important}
.lk-sk-search{width:240px;height:40px;border-radius:20px!important}
.lk-sk-sp{flex:1 1 auto}
.lk-sk-dot{width:40px;height:40px;border-radius:50%!important}
.lk-sk-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,680px) minmax(0,1fr);gap:24px;max-width:1500px;margin:0 auto;padding:16px 20px}
.lk-sk-side,.lk-sk-main{display:grid;gap:14px;align-content:start}
.lk-sk-row{display:flex;align-items:center;gap:12px;min-height:44px}
.lk-sk-av{width:40px;height:40px;border-radius:50%!important}
.lk-sk-lines{display:grid;gap:8px;flex:1 1 auto}
.lk-sk-ln{height:12px;border-radius:6px!important}
.lk-sk-ln.sm{height:10px}
.lk-sk-card{display:grid;gap:12px;padding:14px;background:#fff;border-radius:12px;box-shadow:0 1px 2px rgba(0,0,0,.1)}
.lk-sk-stories{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.lk-sk-story{height:170px;border-radius:12px!important}
.lk-sk-img{height:230px;border-radius:10px!important}
.lk-sk-tabs{display:none}
@media(max-width:1000px){.lk-sk-side{display:none}.lk-sk-cols{grid-template-columns:minmax(0,680px);justify-content:center}}
@media(max-width:700px){
  .lk-sk-bar{height:56px;padding:0 12px}
  .lk-sk .lk-sk-search{display:none} /* a phone's top bar: logo, then search, bell and profile buttons */
  .lk-sk-cols{padding:10px 10px 0;gap:10px}
  .lk-sk-story{height:120px}
  .lk-sk-img{height:180px}
  .lk-sk-tabs{display:flex;position:absolute;left:0;right:0;bottom:0;height:68px;align-items:center;justify-content:space-around;background:#fff;border-top:1px solid #e6eaf0}
  .lk-sk-tabs i{width:30px;height:30px;border-radius:10px!important}
  .lk-sk-tabs i.mid{width:46px;height:46px;border-radius:15px!important}
}
@media(prefers-reduced-motion:reduce){.lk-sk i::after{animation:none;display:none}}
/* a refresh in dark mode stays dark (index.html's first script adds lk-dark-boot when this browser last showed the dark appearance) */
html.lk-dark-boot .lk-sk{background:#18191a;color:#e4e6eb}
html.lk-dark-boot .lk-sk i{background:#3a3b3c}
html.lk-dark-boot .lk-sk i::after{background:linear-gradient(90deg,transparent,rgba(255,255,255,.09),transparent)}
html.lk-dark-boot .lk-sk-bar,html.lk-dark-boot .lk-sk-card,html.lk-dark-boot .lk-sk-tabs{background:#242526}
html.lk-dark-boot .lk-sk-bar{box-shadow:0 1px 2px rgba(0,0,0,.5)}
html.lk-dark-boot .lk-sk-card{box-shadow:none}
html.lk-dark-boot .lk-sk-tabs{border-top-color:#3e4042}
`;
