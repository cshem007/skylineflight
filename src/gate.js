/* Full screen from the first second, on every page you fly in (vite.config.ts puts this at the top of the body, so it is there before the simulator has loaded).
   Browsers only allow full screen after a tap, and leave it on every page change: so there is one tap at the start. iPhones have no full screen for web pages at all.
   Nobody is ever locked out: when a browser refuses twice, you fly without it. Pages hear about it through the event "gate" (detail: true = something is in front of the flight). */
(function () {
  var D = document, H = D.documentElement, N = navigator, ua = N.userAgent;
  if (/OculusBrowser|Quest|Pico|Wolvic|VIVE/i.test(ua) || /[?&]mode=quest/.test(location.search)) return;
  var mm = function (q) { return matchMedia(q).matches; }, get = function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set = function (k) { try { sessionStorage.setItem(k, '1'); } catch (e) { /* private window */ } };
  var touch = mm('(pointer: coarse)') && N.maxTouchPoints > 0, phone = touch && Math.min(screen.width, screen.height) < 600, app = !!window.SkylineApp, iphone = /iPhone|iPod/.test(ua);
  var ask = H.requestFullscreen || H.webkitRequestFullscreen, can = !app && !!ask && (D.fullscreenEnabled || D.webkitFullscreenEnabled) === true;
  var tries = 0, kind = '', eat = 0, was = !!get('upsy.full'), upright = !!get('upsy.upright'), told = !!get('upsy.home');
  var standalone = function () { return N.standalone === true || mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)'); };
  var full = function () { return !!(D.fullscreenElement || D.webkitFullscreenElement) || standalone(); };
  var el = D.createElement('div'); el.id = 'gate'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  var css = D.createElement('style'); css.textContent = '#gate{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;color:#fff;background:rgba(4,7,10,.95);font:500 17px/1.45 "Space Grotesk",system-ui,sans-serif;cursor:pointer;touch-action:none;-webkit-user-select:none;user-select:none}#gate[hidden]{display:none}#gate.start{background:rgba(4,7,10,.8)}#gate.turn{background:#04070a}#gate h2{margin:0;font-size:clamp(28px,5vw,44px);line-height:1.1;letter-spacing:-.02em;max-width:16ch}#gate p{margin:0;max-width:38ch;color:#c6d2dc}#gate button{font:700 21px "Space Grotesk",system-ui,sans-serif;min-height:64px;padding:0 40px;border:0;border-radius:16px;background:#ffb020;color:#1a1000;cursor:pointer}#gate button.quiet{min-height:48px;margin-top:10px;padding:0 20px;background:none;color:#c6d2dc;font-size:16px;font-weight:500;text-decoration:underline;text-underline-offset:4px}#gate button:focus-visible{outline:3px solid #fff;outline-offset:3px}#gate svg{width:96px;height:96px;animation:gturn 2.6s ease-in-out infinite}@keyframes gturn{0%,25%{transform:rotate(0)}55%,85%{transform:rotate(-90deg)}100%{transform:rotate(0)}}@media(prefers-reduced-motion:reduce){#gate svg{animation:none;transform:rotate(-90deg)}}html.gated dialog{visibility:hidden}html.gated dialog::backdrop{display:none}'; D.head.appendChild(css);
  var tap = touch ? 'Tap' : 'Click', lock = !!(N.keyboard && N.keyboard.lock);
  var page = {
    start: function () { return '<button type="button" data-g="go">' + tap + (was ? ' to go on' : ' to start') + '</button><p>' + (touch ? 'Upsyfly fills your whole screen.' : lock ? 'Upsyfly fills your whole screen. Hold Esc to leave.' : 'Upsyfly fills your whole screen.') + '</p>'; },
    back: function () { return '<h2>You left full screen</h2><button type="button" data-g="go">' + tap + ' to go on</button>'; },
    home: function () { return '<h2>Full screen on iPhone</h2><p>Safari only allows it from your home screen. Tap Share, then Add to Home Screen, and open Upsyfly there.</p><button type="button" data-g="home">Play here anyway</button>'; },
    turn: function () { return '<svg viewBox="0 0 48 48" fill="none" stroke="#ffb020" stroke-width="3" aria-hidden="true"><rect x="14" y="5" width="20" height="38" rx="4"/><path d="M22 38h4" stroke-linecap="round"/></svg><h2>Turn your phone sideways</h2><p>Nothing happens? Switch off the rotation lock of your phone.</p>' + (H.hasAttribute('data-sideways') ? '' : '<button type="button" class="quiet" data-g="upright">Play upright anyway</button>'); }
  };
  function look() {
    if (!D.body) return;
    var k = can && !full() && tries < 2 ? (started ? 'back' : 'start') : phone && (!upright || H.hasAttribute('data-sideways')) && innerHeight > innerWidth && !typing() ? 'turn' : iphone && !can && !standalone() && !told ? 'home' : '';
    if (k === kind) return; kind = k; el.className = k; el.hidden = !k; if (k) { el.innerHTML = page[k](); el.setAttribute('aria-label', k === 'turn' ? 'Turn your phone' : 'Full screen'); var b = el.querySelector('button'); if (b && k !== 'turn') b.focus({ preventScroll: true }); }
    H.classList.toggle('gated', !!k); dispatchEvent(new CustomEvent('gate', { detail: !!k }));
  }
  var started = false;
  function typing() { var a = D.activeElement; return !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName); }      // the keyboard of the phone changes the shape of the page
  function side() { try { var p = phone && screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (p && p.catch) p.catch(function () {}); } catch (e) { /* not on this phone: the picture asks */ } }
  function go() {
    if (go.busy) return; go.busy = true; var done = function (ok) { go.busy = false; if (ok) { tries = 0; started = was = true; set('upsy.full'); side(); if (lock) N.keyboard.lock(['Escape']).catch(function () {}); } else tries++; look(); };
    try { var p = ask.call(H, { navigationUI: 'hide' }); if (p && p.then) p.then(function () { done(true); }, function () { done(false); }); else setTimeout(function () { done(full()); }, 400); } catch (e) { done(false); }
  }
  /* While the gate is there, every tap belongs to it, also when a window of the page lies underneath. */
  function catchAll(e) {
    if (!kind) { if (e.timeStamp < eat && e.type !== 'keyup') { e.stopImmediatePropagation(); if (e.cancelable && e.type === 'click') e.preventDefault(); } return; }
    if (e.type === 'keydown' && !/^(Enter|Space)$/.test(e.code)) { if (!/^(Tab|F\d+)$/.test(e.code) && !e.ctrlKey && !e.metaKey) e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation(); if (e.type !== 'pointerup' && e.type !== 'click' && e.type !== 'keydown' || e.repeat) return;
    var b = e.target.closest && e.target.closest('#gate [data-g]') || e.type === 'keydown' && D.activeElement && D.activeElement.closest('#gate [data-g]'), g = b ? b.getAttribute('data-g') : '';
    if (e.type === 'pointerup' && (e.pointerType === 'mouse' && e.button || g && kind !== 'start' && kind !== 'back')) return;
    if (e.cancelable) e.preventDefault(); eat = e.timeStamp + 450;
    if (kind === 'start' || kind === 'back') go(); else if (g === 'home') { told = true; set('upsy.home'); look(); } else if (g === 'upright') { upright = true; set('upsy.upright'); look(); }
  }
  ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'keydown', 'keyup'].forEach(function (n) { addEventListener(n, catchAll, { capture: true, passive: false }); });
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (n) { D.addEventListener(n, function () { setTimeout(look, 60); }); });
  addEventListener('resize', look); addEventListener('orientationchange', function () { setTimeout(look, 250); }); D.addEventListener('focusout', function () { setTimeout(look, 400); });
  D.body.appendChild(el); look();
  /* The simulator itself did not arrive (an old browser, a cut-off download, a new version in between): say so instead of loading for ever. */
  var bad = function () { if (window.__up) return; var m = D.getElementById('loadmsg') || D.getElementById('play'); if (m) m.textContent = 'Could not load. Reload the page, or update your browser.'; };
  addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT' || e.error instanceof SyntaxError) bad(); }, true);      // everything else: safe.ts
})();
