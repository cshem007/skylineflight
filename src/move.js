/* The simulator moved from cshem007.github.io/skylineflight to upsyfly.pages.dev. vite.config.ts puts this first in the head of our pages.
   Old address: if the new one answers, go there and take the saved progress along. New address: unpack it. The school pages (academy, pilot) stay where they are. */
(function () {
  var OLD = 'https://cshem007.github.io', NEW = 'https://upsyfly.pages.dev', L = location, app = window.SkylineApp;
  if (L.origin === OLD) {
    if (app && !app.moves) return;                          // an Android app older than 1.6 can only work on this address
    var from = Date.now();
    fetch(NEW + '/icon.svg', { mode: 'no-cors', cache: 'no-store' }).then(function () {
      if (Date.now() - from > 5000) return;                 // too late: they are already flying
      var all = [], d = {}, room = 400000, i, k, v;
      try { for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (/^skyline\./.test(k)) all.push([k, localStorage.getItem(k)]); } } catch (e) { /* private window */ }
      all.sort(function (a, b) { return a[1].length - b[1].length; });      // the small things first: settings, results. Long ghost flights only if they fit
      for (i = 0; i < all.length; i++) { v = all[i]; if ((room -= v[1].length) < 0) break; d[v[0]] = v[1]; }
      L.replace(NEW + L.pathname.replace(/^\/skylineflight/, '') + L.search + '#moved=' + encodeURIComponent(JSON.stringify({ h: L.hash, d: d })));
    }, function () { /* the new address is blocked or down here: stay */ });
  } else if (/^#moved=/.test(L.hash)) {
    var p = { h: '', d: {} }, n = 0, key;
    try { p = JSON.parse(decodeURIComponent(L.hash.slice(7))); } catch (e) { /* cut off on the way */ }
    history.replaceState(null, '', L.pathname + L.search + (/^#/.test(p.h) ? p.h : ''));
    if (document.referrer.indexOf(OLD + '/') !== 0) return;      // only the old address may bring progress
    try { for (key in p.d) if (/^skyline\./.test(key) && typeof p.d[key] === 'string' && localStorage.getItem(key) === null) { localStorage.setItem(key, p.d[key]); n++; } } catch (e) { /* full, or a private window */ }
    console.info('moved here with ' + n + ' saved things');
  }
})();
