/**
 * The grey "app skeleton" LINKA shows when a page is REFRESHED (a first visit keeps the logo loading screen).
 * Every grey block sits exactly where the real thing will appear, so nothing jumps when the page arrives:
 * the same top bar, and one layout per kind of page, at the same sizes as the real page on every screen width:
 *   home      /                  left menu, stories, "What's on your mind", posts, right column
 *   profile   /profile, /u/...   cover photo, profile picture, name, tabs, About cards, posts
 *   messages  /messages          chat list, open chat, details panel
 *   page      every other page   left menu, page title and cards (Settings, Notifications, Explore...)
 *   none      /login and the password pages (they show no skeleton)
 *
 * One source, two uses:
 *   - vite.config.js bakes it into index.html, so it is on screen before any script has run
 *     (and a small script there picks the layout from the address with skeletonView below);
 *   - <AppSkeleton> renders the same markup while the app signs in.
 * Light by default; a refresh in dark mode gets the dark version (the app remembers the appearance in localStorage `linka_dark`).
 * If a page's real layout changes, change its sizes here too.
 */

/** Which skeleton layout an address gets. Kept as plain old-style JavaScript: vite.config.js copies its source into index.html. */
export function skeletonView(path) {
  if (path === '/' || path === '') return 'home';
  if (/^\/(profile|u\/)/.test(path)) return 'profile';
  if (/^\/messages/.test(path)) return 'messages';
  if (/^\/(login|forgot-password|reset-password)/.test(path)) return 'none';
  return 'page';
}

const I = (cls, style) => `<i${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''}></i>`;
const W = (w) => `width:${w}px`;
const P = (w) => `width:${w}%`;
const lines = (...bars) => `<span class="lk-sk-lines">${bars.join('')}</span>`;

/* ---------- top bar ---------- */
const bar = '<div class="lk-sk-bar">'
  + `<span class="lk-sk-brand">${I('lk-sk-bicon')}${I('lk-sk-bword')}</span>`
  + I('lk-sk-search')
  + `<span class="lk-sk-acts">${I('lk-sk-sq lk-sk-ph')}${I('lk-sk-sq')}${I('lk-sk-sq lk-sk-nph')}`
  + `<span class="lk-sk-me">${I('lk-sk-av36')}${I('lk-sk-ln lk-sk-mename')}${I('lk-sk-chev')}</span></span>`
  + '</div>';

/* ---------- left menu (Home and the other menu pages) ---------- */
const menu = '<div class="lk-sk-menu">'
  + `<div class="lk-sk-mprof">${I('lk-sk-av48')}${lines(I('lk-sk-ln lk-sk-l14', W(96)), I('lk-sk-ln lk-sk-l11', W(58)))}</div>`
  + [41, 52, 86, 70, 92, 44, 60, 48].map((w) => `<div class="lk-sk-nav">${I('lk-sk-nicon')}${I('lk-sk-ln', W(w))}</div>`).join('')
  + '<b class="lk-sk-mdiv"></b>'
  + I('lk-sk-ln lk-sk-l10 lk-sk-mtitle', W(78))
  + [92, 64, 96].map((w) => `<div class="lk-sk-space">${I('lk-sk-av40')}${I('lk-sk-ln', W(w))}</div>`).join('')
  + `<div class="lk-sk-mfoot">${I('lk-sk-ln lk-sk-l10', W(84))}</div>`
  + '</div>';

/* ---------- feed pieces ---------- */
const stories = '<div class="lk-sk-card lk-sk-stories">'
  + `<div class="lk-sk-shead">${I('lk-sk-ln lk-sk-l14', W(66))}${I('lk-sk-ln lk-sk-l11', W(52))}</div>`
  + `<div class="lk-sk-tiles">${[52, 30, 44, 50, 40, 46].map((w) => `<span class="lk-sk-tile">${I('lk-sk-timg')}${I('lk-sk-ln lk-sk-l11', W(w))}</span>`).join('')}</div>`
  + '</div>';

const action = (w) => `<span class="lk-sk-act">${I('lk-sk-aicon')}${I('lk-sk-ln lk-sk-l11', W(w))}</span>`;

const compose = '<div class="lk-sk-card lk-sk-compose">'
  + `<div class="lk-sk-ctop">${I('lk-sk-cav')}${I('lk-sk-cin')}</div>`
  + `<div class="lk-sk-cacts">${action(44)}${action(56)}${action(52)}</div>`
  + '</div>';

const post = (img) => '<div class="lk-sk-card lk-sk-post">'
  + `<div class="lk-sk-phead">${I('lk-sk-cav')}${lines(I('lk-sk-ln', W(108)), I('lk-sk-ln lk-sk-l10', W(82)))}${I('lk-sk-dots')}</div>`
  + `<div class="lk-sk-ptext">${I('lk-sk-ln', P(img ? 58 : 88))}${img ? '' : I('lk-sk-ln', P(46))}</div>`
  + (img ? I('lk-sk-pimg') : '')
  + `<div class="lk-sk-pstats">${I('lk-sk-av18')}${I('lk-sk-ln lk-sk-l10', W(20))}<span class="lk-sk-sp"></span>${I('lk-sk-ln lk-sk-l10', W(84))}</div>`
  + `<div class="lk-sk-pacts">${action(38)}${action(64)}${action(46)}</div>`
  + `<div class="lk-sk-pcom">${I('lk-sk-av32')}${I('lk-sk-comin')}</div>`
  + '</div>';

/* ---------- Home: right column ---------- */
const right = '<div class="lk-sk-right">'
  + '<div class="lk-sk-card lk-sk-rprof">'
  + `${I('lk-sk-rcover')}${I('lk-sk-rav')}`
  + `<div class="lk-sk-rinfo">${I('lk-sk-ln lk-sk-l14', W(112))}${I('lk-sk-ln lk-sk-l11', W(60))}</div>`
  + `<div class="lk-sk-rnums"><span>${I('lk-sk-ln lk-sk-l14', W(22))}${I('lk-sk-ln lk-sk-l10', W(76))}</span><span>${I('lk-sk-ln lk-sk-l14', W(14))}${I('lk-sk-ln lk-sk-l10', W(36))}</span></div>`
  + I('lk-sk-rbtn')
  + '</div>'
  + '<div class="lk-sk-card lk-sk-rcard">'
  + `<div class="lk-sk-rhead">${I('lk-sk-ln lk-sk-l14', W(128))}</div>`
  + [[64, 70, 52], [64, 62, 46]].map(([a, b, c]) => `<div class="lk-sk-trend">${I('lk-sk-ln lk-sk-l10', W(a))}${I('lk-sk-ln', W(b))}${I('lk-sk-ln lk-sk-l10', W(c))}</div>`).join('')
  + `<div class="lk-sk-more">${I('lk-sk-ln lk-sk-l11', W(74))}</div>`
  + '</div>'
  + '<div class="lk-sk-card lk-sk-rcard">'
  + `<div class="lk-sk-rhead">${I('lk-sk-ln lk-sk-l14', W(140))}${I('lk-sk-ln lk-sk-l11', W(40))}</div>`
  + [70, 118, 84, 96, 76].map((w) => `<div class="lk-sk-sug">${I('lk-sk-av40')}${lines(I('lk-sk-ln lk-sk-l11', W(w)), I('lk-sk-ln lk-sk-l10', W(118)))}${I('lk-sk-add')}</div>`).join('')
  + '</div>'
  + '</div>';

const home = '<div class="lk-sk-v lk-sk-v-home">' + menu
  + `<div class="lk-sk-home"><span class="lk-sk-col1"></span><div class="lk-sk-feed">${stories}${compose}${post(false)}${post(true)}</div>${right}</div>`
  + '</div>';

/* ---------- other menu pages (Settings, Notifications, Explore, Connections...) ---------- */
const row = (a, b) => `<div class="lk-sk-frow">${I('lk-sk-av36')}${lines(I('lk-sk-ln', P(a)), I('lk-sk-ln lk-sk-l10', P(b)))}</div>`;
const page = '<div class="lk-sk-v lk-sk-v-page">' + menu
  + '<div class="lk-sk-shell"><div class="lk-sk-fmain">'
  + `<div class="lk-sk-fhead">${I('lk-sk-ln lk-sk-h1', W(200))}${I('lk-sk-ln lk-sk-l11', W(236))}</div>`
  + `<div class="lk-sk-fcard">${I('lk-sk-ln lk-sk-h2', W(150))}${row(34, 62)}${row(28, 70)}${row(38, 56)}</div>`
  + `<div class="lk-sk-fcard">${I('lk-sk-ln lk-sk-h2', W(120))}${row(30, 66)}${row(36, 58)}${row(26, 64)}${row(32, 54)}</div>`
  + '</div></div>'
  + '</div>';

/* ---------- Profile ---------- */
const pcard = (title, body, cls = '') => `<div class="lk-sk-pcard${cls}"><div class="lk-sk-pctitle">${I('lk-sk-ln lk-sk-l14', W(title))}${I('lk-sk-ln lk-sk-l10', W(24))}</div>${body}</div>`;
const about = [120, 96, 140, 88].map((w) => `<div class="lk-sk-about">${I('lk-sk-aicon')}${I('lk-sk-ln lk-sk-l11', W(w))}</div>`).join('');
const profile = '<div class="lk-sk-v lk-sk-v-profile">'
  + '<div class="lk-sk-phero">'
  + I('lk-sk-cover')
  + '<div class="lk-sk-pmain">'
  + `<span class="lk-sk-pavw">${I('lk-sk-pav')}</span>`
  + `<span class="lk-sk-pdet">${I('lk-sk-ln lk-sk-pname', W(210))}${I('lk-sk-ln lk-sk-l11', W(66))}${I('lk-sk-ln lk-sk-pbio', W(250))}`
  + `<span class="lk-sk-pmeta">${I('lk-sk-ln lk-sk-l10', W(45))}${I('lk-sk-ln lk-sk-l10', W(72))}${I('lk-sk-ln lk-sk-l10', W(47))}</span></span>`
  + `<span class="lk-sk-pbtns">${I('lk-sk-pbtn')}${I('lk-sk-pmore')}</span>`
  + '</div>'
  + `<div class="lk-sk-ptabs">${[[68, 36], [78, 46], [67, 36], [72, 42]].map(([w, t]) => `<span style="${W(w)}">${I('lk-sk-ln', W(t))}</span>`).join('')}</div>`
  + '</div>'
  + '<div class="lk-sk-pcontent">'
  + `<div class="lk-sk-pside">${pcard(84, `<div class="lk-sk-pabout">${about}</div>`)}${pcard(70, `<div class="lk-sk-friends">${I('lk-sk-friend')}${I('lk-sk-friend')}</div>`, ' lk-sk-pc2')}${pcard(92, I('lk-sk-ln lk-sk-l11 lk-sk-pcline', P(70)), ' lk-sk-pc3')}</div>`
  + `<div class="lk-sk-pfeed">${compose}${post(false)}</div>`
  + '</div>'
  + '</div>';

/* ---------- Messages ---------- */
const conv = (a, b) => `<div class="lk-sk-conv">${I('lk-sk-cav')}${lines(I('lk-sk-ln', W(a)), I('lk-sk-ln lk-sk-l10', W(b)))}</div>`;
const bubble = (side, w, h) => `<div class="lk-sk-bub ${side}">${side === 'in' ? I('lk-sk-av28') : ''}${I('', `${W(w)};height:${h}px`)}</div>`;
const messages = '<div class="lk-sk-v lk-sk-v-messages"><div class="lk-sk-msg">'
  + '<div class="lk-sk-convs">'
  + `<div class="lk-sk-mhead">${I('lk-sk-ln lk-sk-h1', W(82))}${I('lk-sk-av40')}</div>`
  + I('lk-sk-msearch')
  + `<div class="lk-sk-mtabs">${I('', W(40))}${I('', W(67))}${I('', W(67))}</div>`
  + conv(112, 170) + conv(96, 150) + conv(124, 182) + conv(88, 140) + conv(104, 160) + conv(118, 176)
  + '</div>'
  + '<div class="lk-sk-chat">'
  + `<div class="lk-sk-chead">${I('lk-sk-cav')}${lines(I('lk-sk-ln', W(96)), I('lk-sk-ln lk-sk-l10', W(70)))}<span class="lk-sk-sp"></span><span class="lk-sk-chacts">${I('lk-sk-av36')}${I('lk-sk-av36')}</span></div>`
  + '<div class="lk-sk-cbody">'
  + I('lk-sk-ln lk-sk-l10 lk-sk-date', W(84))
  + bubble('in', 94, 42) + bubble('out', 151, 40) + bubble('in', 97, 42) + bubble('out', 120, 40) + bubble('in', 180, 42)
  + '</div>'
  + `<div class="lk-sk-ccomp">${I('lk-sk-av38')}${I('lk-sk-cin')}${I('lk-sk-av42')}</div>`
  + '</div>'
  + '<div class="lk-sk-info">'
  + `${I('lk-sk-iav')}${I('lk-sk-ln lk-sk-l14', W(118))}${I('lk-sk-ln lk-sk-l10', W(70))}${I('lk-sk-ln lk-sk-l10', W(86))}`
  + [120, 96, 108].map((w) => `<div class="lk-sk-iopt">${I('lk-sk-av36')}${I('lk-sk-ln', W(w))}</div>`).join('')
  + '</div>'
  + '</div></div>';

/* ---------- phone / tablet bottom tabs ---------- */
const tabs = `<div class="lk-sk-tabs">${[0, 1, 'mid', 3, 4].map((t) => (t === 'mid' ? I('lk-sk-tmid') : `<span>${I('lk-sk-ticon')}${I('lk-sk-ln lk-sk-l10', W(28))}</span>`)).join('')}</div>`;

export const skeletonInner = bar + home + page + profile + messages + tabs;

/** The copy in index.html: hidden unless the page is a refresh (index.html's first script adds `lk-refresh` to <html>). */
export const skeletonStatic = `<div class="lk-sk lk-sk-static" aria-hidden="true">${skeletonInner}</div>`;

/** index.html's script: marks <html> with the layout for this address (lk-skv-home, lk-skv-profile, ...). */
export const skeletonBootJs = `try{document.documentElement.classList.add('lk-skv-'+(${skeletonView.toString()})(location.pathname))}catch(e){}`;

export const skeletonCss = `
.lk-sk-static{display:none}
html.lk-refresh .lk-sk-static{display:block}
html.lk-skv-none .lk-sk{display:none!important}
.lk-sk{position:fixed;inset:0;z-index:9990;overflow:hidden;background:#f4f7fb;font-size:0;line-height:0;color:#1c1e21}
.lk-sk *{box-sizing:border-box}
:where(.lk-sk span,.lk-sk b){display:block}
.lk-sk i{display:block;position:relative;overflow:hidden;background:#e4e7ec;border-radius:8px;flex:none}
.lk-sk i::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,rgba(255,255,255,.7),transparent);transform:translateX(-100%);animation:lk-sk-sweep 1.4s ease-in-out infinite}
@keyframes lk-sk-sweep{to{transform:translateX(100%)}}
.lk-sk .lk-sk-sp{flex:1 1 auto}
.lk-sk-lines{display:grid;gap:8px;align-content:center;min-width:0}
.lk-sk-ln{height:13px;max-width:100%;border-radius:7px!important}
.lk-sk .lk-sk-l14{height:14px}
.lk-sk .lk-sk-l11{height:11px}
.lk-sk .lk-sk-l10{height:10px}
.lk-sk .lk-sk-h1{height:22px;border-radius:8px!important}
.lk-sk .lk-sk-h2{height:16px}
.lk-sk-av18,.lk-sk-av28,.lk-sk-av32,.lk-sk-av36,.lk-sk-av38,.lk-sk-av40,.lk-sk-av42,.lk-sk-av48,.lk-sk-cav{border-radius:50%!important}
.lk-sk-av18{width:18px;height:18px}.lk-sk-av28{width:28px;height:28px}.lk-sk-av32{width:32px;height:32px}.lk-sk-av36{width:36px;height:36px}
.lk-sk-av38{width:38px;height:38px}.lk-sk-av40{width:40px;height:40px}.lk-sk-av42{width:42px;height:42px}.lk-sk-av48{width:48px;height:48px}
.lk-sk-v{display:none}
html.lk-skv-home .lk-sk-v-home,html.lk-skv-page .lk-sk-v-page,html.lk-skv-profile .lk-sk-v-profile,html.lk-skv-messages .lk-sk-v-messages{display:block}
.lk-sk-card{background:#fff;border-radius:18px;box-shadow:0 1px 2px rgba(0,0,0,.08)}

/* top bar: 72px, logo, search, bell / chat / you */
.lk-sk-bar{position:relative;z-index:2;height:72px;display:flex;align-items:center;gap:40px;padding:0 32px;background:#fff;box-shadow:0 1px 0 #e4e7ec}
.lk-sk-brand{display:flex;align-items:center;gap:2px;flex:0 0 230px;min-width:0;height:42px}
.lk-sk-bicon{width:52px;height:42px;border-radius:12px!important}
.lk-sk-bword{width:116px;height:22px;margin-top:3px;border-radius:7px!important}
.lk-sk .lk-sk-search{flex:0 0 430px;min-width:0;height:44px;border-radius:13px!important}
.lk-sk-acts{display:flex;align-items:center;gap:10px;margin-left:auto;flex:none}
.lk-sk-sq{width:42px;height:42px;border-radius:12px!important}
.lk-sk .lk-sk-ph{display:none}
.lk-sk-me{display:flex;align-items:center;gap:9px;width:113px;margin-left:5px}
.lk-sk-mename{width:36px;height:12px}
.lk-sk-chev{width:12px;height:7px;margin-left:10px}

/* left menu: fixed against the left edge, 235px wide */
.lk-sk-menu{position:absolute;left:24px;top:100px;width:235px;height:calc(100vh - 112px);display:flex;flex-direction:column}
.lk-sk-mprof{display:flex;align-items:flex-start;gap:12px;height:78px;padding:8px;flex:none}
.lk-sk-mprof .lk-sk-lines{gap:9px;padding-top:7px}
.lk-sk-nav{display:flex;align-items:center;gap:14px;height:50px;padding:0 13px;margin-bottom:3px;flex:none}
.lk-sk-nicon{width:24px;height:24px;border-radius:7px!important}
.lk-sk-mdiv{height:1px;margin:22px 10px 0;background:#e4e7ec;flex:none}
.lk-sk-mtitle{margin:34px 0 9px 12px}
.lk-sk-space{display:flex;align-items:center;gap:12px;height:54px;padding:0 12px;flex:none}
.lk-sk-mfoot{display:flex;align-items:flex-end;height:40px;margin-top:auto;padding:0 12px 4px;flex:none}

/* Home: menu space / feed 680 / right column 290 */
.lk-sk-home{display:grid;grid-template-columns:235px minmax(500px,680px) 290px;gap:28px;max-width:1450px;margin:0 auto;padding:28px;align-items:start}
.lk-sk-feed{display:flex;flex-direction:column;gap:18px;min-width:0}
.lk-sk-stories{padding:19px;overflow:hidden}
.lk-sk-shead{display:flex;align-items:center;justify-content:space-between;height:22px;margin-bottom:15px}
.lk-sk-tiles{display:flex;gap:14px;overflow:hidden}
.lk-sk-tile{display:flex;flex-direction:column;align-items:center;gap:14px;padding-bottom:3px;flex:none}
.lk-sk-timg{width:120px;height:210px;border-radius:14px!important}
.lk-sk-compose{padding:17px 19px 11px}
.lk-sk-ctop{display:flex;align-items:center;gap:12px}
.lk-sk-cav{width:44px;height:44px}
.lk-sk-cin{flex:1 1 auto!important;height:44px;border-radius:22px!important}
.lk-sk-cacts{display:flex;margin-top:13px;padding-top:10px;border-top:1px solid #e9ecf1}
.lk-sk-act{flex:1 1 0;display:flex;align-items:center;justify-content:center;gap:8px;height:36px}
.lk-sk-aicon{width:20px;height:20px;border-radius:6px!important}
.lk-sk-post{padding:21px}
.lk-sk-phead{display:flex;align-items:center;gap:11px;height:44px}
.lk-sk-dots{width:24px;height:8px;margin-left:auto;border-radius:4px!important}
.lk-sk-ptext{display:grid;gap:9px;padding:9px 0 10px}
.lk-sk-pimg{height:380px;margin-bottom:9px;border-radius:12px!important}
.lk-sk-pstats{display:flex;align-items:center;gap:6px;height:42px}
.lk-sk-pacts{display:flex;height:54px;align-items:center;border-top:1px solid #e9ecf1;border-bottom:1px solid #e9ecf1}
.lk-sk-pacts .lk-sk-act{height:42px}
.lk-sk-pcom{display:flex;align-items:center;gap:8px;height:62px;padding-top:8px}
.lk-sk-comin{flex:1 1 auto!important;height:36px;border-radius:18px!important}
.lk-sk-right{display:flex;flex-direction:column;gap:17px}
.lk-sk-rprof{overflow:hidden;border:1px solid #e9ecf1;padding-bottom:17px}
.lk-sk-rcover{height:80px;border-radius:0!important}
.lk-sk-rav{width:64px;height:64px;margin:-28px 0 0 18px;border-radius:50%!important;border:3px solid #fff;background-clip:padding-box}
.lk-sk-rinfo{display:grid;gap:9px;height:67px;padding:10px 18px 0;align-content:start}
.lk-sk-rnums{display:flex;height:69px;border-top:1px solid #e9ecf1;border-bottom:1px solid #e9ecf1}
.lk-sk-rnums span{flex:1 1 0;display:grid;gap:8px;justify-items:center;align-content:center}
.lk-sk-rbtn{height:40px;margin:14px 18px 0;border-radius:10px!important}
.lk-sk-rcard{padding:18px}
.lk-sk-rhead{display:flex;align-items:center;justify-content:space-between;height:21px;margin-bottom:12px}
.lk-sk-trend{display:grid;gap:9px;align-content:center;height:83px;border-bottom:1px solid #e9ecf1}
.lk-sk-more{display:flex;align-items:center;height:33px}
.lk-sk-sug{display:flex;align-items:center;gap:9px;height:60px}
.lk-sk-sug .lk-sk-lines{flex:1 1 auto}
.lk-sk-add{width:32px;height:32px;border-radius:9px!important}

/* other menu pages: the page sits in a 680px column in the middle of the space right of the menu */
.lk-sk-shell{display:grid;grid-template-columns:235px minmax(0,1fr);gap:28px;max-width:1450px;margin:0 auto;padding:28px 28px 90px}
.lk-sk-fmain{grid-column:2;width:100%;max-width:680px;justify-self:center;display:flex;flex-direction:column;gap:16px}
.lk-sk-fhead{display:grid;gap:11px;align-content:start;height:57px;padding:7px 4px 0}
.lk-sk-fcard{background:#fff;border-radius:8px;padding:16px;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.lk-sk-fcard>.lk-sk-h2{margin:5px 0 18px}
.lk-sk-frow{display:flex;align-items:center;gap:12px;height:72px;padding:0 8px}
.lk-sk-frow .lk-sk-lines{flex:1 1 auto;gap:10px}

/* Profile */
.lk-sk-phero{background:#fff;border-bottom:1px solid #e4e7ec}
.lk-sk-cover{width:calc(100% - 32px);height:290px;margin:0 auto;border-radius:0 0 16px 16px!important}
.lk-sk-pmain,.lk-sk-ptabs,.lk-sk-pcontent{width:min(1180px,calc(100% - 40px));margin:0 auto}
.lk-sk-pmain{position:relative;display:flex;align-items:center;gap:22px;min-height:170px;padding:25px 20px 22px}
.lk-sk-pavw{margin-top:-75px;flex:none}
.lk-sk-pav{width:142px;height:142px;border-radius:50%!important;border:6px solid #fff;background-clip:padding-box}
.lk-sk-pdet{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;align-items:flex-start}
.lk-sk-pname{height:24px;margin-top:5px}
.lk-sk-pdet>.lk-sk-l11{margin-top:11px}
.lk-sk-pbio{margin-top:14px}
.lk-sk-pmeta{display:flex;gap:15px;margin-top:16px}
.lk-sk-pbtns{display:flex;gap:8px;align-self:flex-end;flex:none}
.lk-sk-pbtn{width:112px;height:39px}
.lk-sk-pmore{width:39px;height:39px}
.lk-sk-ptabs{display:flex;gap:3px;height:47px;border-top:1px solid #e4e7ec}
.lk-sk-ptabs span{display:flex;align-items:center;justify-content:center;height:46px}
.lk-sk-pcontent{display:grid;grid-template-columns:330px minmax(0,1fr);gap:20px;margin:20px auto 50px;align-items:start}
.lk-sk-pside{display:flex;flex-direction:column;gap:15px}
.lk-sk-pcard{background:#fff;border-radius:15px;padding:19px;box-shadow:0 1px 2px rgba(0,0,0,.08)}
.lk-sk-pctitle{display:flex;align-items:center;justify-content:space-between;height:20px;margin-bottom:13px}
.lk-sk-pc2 .lk-sk-pctitle{height:36px}
.lk-sk-pabout{display:grid;gap:0}
.lk-sk-about{display:flex;align-items:center;gap:10px;height:28.5px}
.lk-sk-friends{display:flex;gap:7px}
.lk-sk-friend{width:93px;height:84px;border-radius:10px!important}
.lk-sk-pcline{margin:5px 0 8px}
.lk-sk-pfeed{display:flex;flex-direction:column;gap:15px;min-width:0}
.lk-sk-pfeed .lk-sk-compose{border-radius:15px;padding:16px 18px}
.lk-sk-pfeed .lk-sk-cav{width:42px;height:42px}
.lk-sk-pfeed .lk-sk-cin{height:42px}
.lk-sk-pfeed .lk-sk-cacts{margin-top:12px;padding-top:11px}
.lk-sk-pfeed .lk-sk-cacts .lk-sk-act{height:20px}
.lk-sk-pfeed .lk-sk-post{padding:21px}
.lk-sk-pfeed .lk-sk-phead{height:42px}
.lk-sk-pfeed .lk-sk-pacts{height:51px}
.lk-sk-pfeed .lk-sk-pacts .lk-sk-act{height:39px}
.lk-sk-pfeed .lk-sk-pcom{height:61px}

/* Messages: chat list 360 / open chat / details 300 */
.lk-sk-msg{display:flex;height:calc(100vh - 72px);background:#fff}
.lk-sk-convs{width:360px;flex:none;border-right:1px solid #e7ebf2;display:flex;flex-direction:column;overflow:hidden}
.lk-sk-mhead{display:flex;align-items:center;justify-content:space-between;height:79px;padding:24px 22px 15px}
.lk-sk-mhead .lk-sk-av40{margin-right:1px}
.lk-sk-msearch{height:42px;margin:0 18px 13px;border-radius:21px!important}
.lk-sk-mtabs{display:flex;gap:4px;height:44px;padding:0 18px}
.lk-sk-mtabs i{height:31px;border-radius:16px!important}
.lk-sk-conv{display:flex;align-items:center;gap:12px;height:70px;margin:0 9px;padding:0 12px;flex:none}
.lk-sk-conv .lk-sk-cav{width:42px;height:42px}
.lk-sk-chat{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;background:#fbfcfe}
.lk-sk-chead{display:flex;align-items:center;gap:11px;height:74px;padding:0 23px;background:#fff;border-bottom:1px solid #e7ebf2;flex:none}
.lk-sk-chead .lk-sk-cav{width:42px;height:42px}
.lk-sk-chacts{display:flex;gap:4px}
.lk-sk-chead .lk-sk-av36{width:38px;height:38px}
.lk-sk-cbody{flex:1 1 auto;min-height:0;overflow:hidden;padding:28px 7%;display:flex;flex-direction:column;gap:20px}
.lk-sk-date{align-self:center;margin:5px 0 14px}
.lk-sk-bub{display:flex;align-items:flex-end;gap:11px}
.lk-sk-bub.out{justify-content:flex-end}
.lk-sk-bub>i:last-child{border-radius:18px!important}
.lk-sk-ccomp{display:flex;align-items:center;gap:8px;height:75px;padding:0 20px;background:#fff;border-top:1px solid #e7ebf2;flex:none}
.lk-sk-ccomp .lk-sk-cin{height:44px}
.lk-sk-info{width:300px;flex:none;border-left:1px solid #e7ebf2;padding:28px 20px;display:flex;flex-direction:column;align-items:center}
.lk-sk-iav{width:78px;height:78px;border-radius:50%!important;margin-bottom:14px}
.lk-sk-info>.lk-sk-ln{margin-bottom:12px}
.lk-sk-iopt{display:flex;align-items:center;gap:12px;align-self:stretch;height:52px}
.lk-sk-info>.lk-sk-ln:nth-child(4){margin-bottom:52px}

/* phone and tablet bottom tabs */
.lk-sk-tabs{display:none}

@media(max-width:1200px){
  .lk-sk-home{grid-template-columns:200px minmax(450px,1fr);max-width:1100px}
  .lk-sk-v-home .lk-sk-menu{width:200px}
  .lk-sk-right{display:none!important}
}
@media(max-width:1150px){
  .lk-sk-convs{width:320px}
  .lk-sk-info{width:250px;padding:28px 15px}
}
@media(max-width:1100px){
  .lk-sk-brand{flex:0 1 170px}
  .lk-sk .lk-sk-search{flex:0 1 430px}
}
@media(max-width:1000px){
  .lk-sk-pmain,.lk-sk-ptabs{width:calc(100% - 30px)}
  .lk-sk-pcontent{grid-template-columns:280px minmax(0,1fr)}
}
@media(min-width:801px) and (max-width:900px){
  html.lk-skv-home .lk-sk-brand{flex:0 0 170px}
  html.lk-skv-home .lk-sk .lk-sk-search{flex:0 1 360px}
}
@media(max-width:900px){
  .lk-sk-menu,.lk-sk-col1,.lk-sk-info{display:none!important}
  .lk-sk-home{grid-template-columns:minmax(0,1fr);max-width:720px;padding:20px 20px 90px}
  .lk-sk-shell{grid-template-columns:minmax(0,1fr);padding:28px 12px 84px}
  .lk-sk-fmain{grid-column:1}
  .lk-sk-shead{height:20px}
  .lk-sk-tile{gap:12px;padding-bottom:5px}
  .lk-sk-timg{width:100px;height:154px}
  .lk-sk-cav{width:42px;height:42px}
  .lk-sk-cin{height:42px}
  .lk-sk-cacts .lk-sk-act{height:35px}
  .lk-sk-phead{height:42px}
  .lk-sk-pacts{height:51px}
  .lk-sk-pacts .lk-sk-act{height:39px}
  .lk-sk-pcom{height:61px}
  .lk-sk-pimg{height:300px}
  .lk-sk-cover{width:100%;border-radius:0 0 14px 14px!important}
  .lk-sk-tabs{position:absolute;left:0;right:0;bottom:0;height:68px;padding:0 12px;align-items:center;background:#fff;border-top:1px solid #e6eaf0}
  .lk-sk-tabs span{flex:1 1 0;display:flex;flex-direction:column;align-items:center;gap:8px}
  .lk-sk-ticon{width:19px;height:19px;border-radius:6px!important}
  .lk-sk-tmid{width:46px;height:46px;align-self:flex-start;margin-top:3px;border-radius:15px!important}
  html.lk-skv-home .lk-sk-tabs{display:flex}
}
@media(max-width:800px){
  .lk-sk-bar{padding:0 15px;gap:12px}
  .lk-sk-brand{flex:0 0 170px}
  .lk-sk .lk-sk-search{flex:1 1 0;max-width:430px}
  .lk-sk-me{width:auto;margin-left:0}
  .lk-sk .lk-sk-mename,.lk-sk .lk-sk-chev{display:none}
  html.lk-skv-page .lk-sk-tabs{display:flex}
  .lk-sk-pmain{align-items:flex-start}
  .lk-sk-pcontent{grid-template-columns:minmax(0,1fr)}
  .lk-sk-pside{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
  .lk-sk-pc3{grid-column:span 2}
}
@media(max-width:700px){
  .lk-sk .lk-sk-search{display:none}
  .lk-sk .lk-sk-ph{display:block}
  html.lk-skv-messages .lk-sk-tabs{display:flex}
  .lk-sk-timg{width:88px;height:136px}
  .lk-sk-convs{width:100%;border:0}
  .lk-sk-mhead{height:75px;padding-top:20px}
  .lk-sk-chat{display:none!important}
}
@media(max-width:600px){
  .lk-sk-brand{flex:0 0 136px;height:36px}
  .lk-sk-bicon{width:44px;height:36px}
  .lk-sk-bword{width:90px;height:18px}
  .lk-sk-acts{gap:8px}
  .lk-sk .lk-sk-nph{display:none}
  html.lk-skv-profile .lk-sk-tabs{display:flex}
  .lk-sk-home{padding:12px 10px 86px}
  .lk-sk-feed{gap:12px}
  .lk-sk-stories{padding:15px}
  .lk-sk-compose{padding:14px 14px 9px}
  .lk-sk-cacts{margin-top:9px}
  .lk-sk-cacts .lk-sk-act{height:33px}
  .lk-sk-post{padding:16px 14px}
  .lk-sk-pimg{height:220px}
  .lk-sk-cover{height:190px}
  .lk-sk-pmain{width:100%;display:flow-root;min-height:0;padding:0 15px 17px}
  .lk-sk-pavw{margin-top:-58px}
  .lk-sk-pav{width:112px;height:112px;border-width:5px}
  .lk-sk-pdet{margin-top:12px;padding-bottom:2px}
  .lk-sk-pname{height:22px;margin-top:2px}
  .lk-sk-pdet>.lk-sk-l11{margin-top:8px}
  .lk-sk-pbio{height:12px;margin-top:16px}
  .lk-sk-pmeta{margin-top:16px}
  .lk-sk-pbtns{margin-top:14px}
  .lk-sk-pbtn{flex:1 1 auto!important;height:40px}
  .lk-sk-pmore{width:40px;height:40px}
  .lk-sk-ptabs{width:100%;height:42px}
  .lk-sk-ptabs span{height:41px}
  .lk-sk-pcontent{width:auto;margin:12px 10px 40px}
  .lk-sk-pside{display:none}
  .lk-sk-pfeed{gap:12px}
  .lk-sk-pfeed .lk-sk-compose{border-radius:13px;padding:14px}
  .lk-sk-pfeed .lk-sk-compose .lk-sk-cav{width:38px;height:38px}
  .lk-sk-pfeed .lk-sk-cin{height:40px}
  .lk-sk-pfeed .lk-sk-cacts{margin-top:10px;padding-top:10px}
  .lk-sk-pfeed .lk-sk-cacts .lk-sk-act{height:40px}
  .lk-sk-pfeed .lk-sk-post{padding:16px 14px}
}
@media(max-width:400px){
  .lk-sk-conv{padding:0 8px}
}
@media(max-width:380px){
  .lk-sk-cover{height:165px}
  .lk-sk-pavw{margin-top:-52px}
  .lk-sk-pav{width:100px;height:100px}
  .lk-sk-pcontent{margin:12px 8px 40px}
  .lk-sk-pdet{padding-bottom:0}
  .lk-sk-pbio{margin-top:15px}
  .lk-sk-tile{padding-bottom:2px}
}
@media(max-width:360px){
  .lk-sk-bword{width:84px}
}
@media(prefers-reduced-motion:reduce){.lk-sk i::after{animation:none;display:none}}

/* a refresh in dark mode stays dark (index.html's first script adds lk-dark-boot when this browser last showed the dark appearance) */
html.lk-dark-boot .lk-sk{background:#18191a;color:#e4e6eb}
html.lk-dark-boot .lk-sk i{background:#3a3b3c}
html.lk-dark-boot .lk-sk i::after{background:linear-gradient(90deg,transparent,rgba(255,255,255,.09),transparent)}
html.lk-dark-boot .lk-sk-bar,html.lk-dark-boot .lk-sk-card,html.lk-dark-boot .lk-sk-fcard,html.lk-dark-boot .lk-sk-pcard,html.lk-dark-boot .lk-sk-phero,
html.lk-dark-boot .lk-sk-tabs,html.lk-dark-boot .lk-sk-msg,html.lk-dark-boot .lk-sk-chat,html.lk-dark-boot .lk-sk-chead,html.lk-dark-boot .lk-sk-ccomp{background:#242526}
html.lk-dark-boot .lk-sk-bar{box-shadow:0 1px 0 #3e4042}
html.lk-dark-boot .lk-sk-card,html.lk-dark-boot .lk-sk-fcard,html.lk-dark-boot .lk-sk-pcard{box-shadow:none}
html.lk-dark-boot .lk-sk *{border-color:#3e4042}
html.lk-dark-boot .lk-sk-rav,html.lk-dark-boot .lk-sk-pav{border-color:#242526}
html.lk-dark-boot .lk-sk-mdiv{background:#3e4042}
`;
