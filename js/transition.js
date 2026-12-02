/* Page transitions. Load in <head> (no defer) on every page, including 404.
   Clicking an internal link zooms/blurs the current page out from the click point, then the next page
   zooms in. Going back to the home page plays it in reverse. Works for every destination (404 too).
   JS can navigate the same way with  Shizzlers.go('/somewhere'). */
(function () {
  var KEY = 'shz-nav', DUR = 520, EASE = 'cubic-bezier(.4,0,.2,1)';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement, busy = false, nav = null;

  try { nav = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch (e) {}
  var entering = !reduce && nav && Date.now() - nav.t < 5000;
  if (entering) root.style.visibility = 'hidden';          // no flash before the entrance starts

  var B0 = 'blur(0px)', B1 = 'blur(14px)';
  function frames(kind) {
    return {
      out:     [{ transform: 'scale(1)', filter: B0, opacity: 1 }, { transform: 'scale(1.35)', filter: B1, opacity: 0 }],
      outBack: [{ transform: 'scale(1)', filter: B0, opacity: 1 }, { transform: 'scale(.82)',  filter: B1, opacity: 0 }],
      in:      [{ transform: 'scale(.88)', filter: B1, opacity: 0 }, { transform: 'scale(1)', filter: B0, opacity: 1 }],
      inBack:  [{ transform: 'scale(1.18)', filter: B1, opacity: 0 }, { transform: 'scale(1)', filter: B0, opacity: 1 }],
    }[kind];
  }

  function enter() {
    var b = document.body;
    if (!entering || !b || !b.animate) { root.style.visibility = ''; return; }
    if (!nav.back) b.style.transformOrigin = (nav.x || innerWidth / 2) + 'px ' + (nav.y || innerHeight / 2) + 'px';
    var a = b.animate(frames(nav.back ? 'inBack' : 'in'), { duration: DUR, easing: EASE });
    root.style.visibility = '';
    root.setAttribute('data-shz-entered', '1');
    var done = function () { b.style.transformOrigin = ''; };
    a.onfinish = done; a.oncancel = done;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enter); else enter();
  setTimeout(function () { root.style.visibility = ''; }, 1500);   // never leave the page hidden

  function leave(url, pt) {
    var b = document.body;
    if (busy) return;
    var back = new URL(url, location.href).pathname === '/';
    if (reduce || !b || !b.animate) { location.assign(url); return; }
    busy = true;
    pt = pt || {};
    try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), x: pt.cx, y: pt.cy, back: back })); } catch (e) {}
    if (!back) b.style.transformOrigin = (pt.px != null ? pt.px : innerWidth / 2) + 'px ' + (pt.py != null ? pt.py : innerHeight / 2) + 'px';
    var a = b.animate(frames(back ? 'outBack' : 'out'), { duration: DUR, easing: EASE, fill: 'forwards' });
    a.finished.then(function () { location.assign(url); }, function () { location.assign(url); });
    setTimeout(reset, 4000);                                         // e.g. a download that never unloads the page
  }
  function reset() {
    busy = false;
    if (document.body) { document.body.getAnimations().forEach(function (x) { x.cancel(); }); document.body.style.transformOrigin = ''; }
    root.style.visibility = '';
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted) reset(); });   // back button (page restored from cache)

  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.search === location.search) return;   // same page / #hash
    e.preventDefault();
    leave(u.href, { cx: e.clientX, cy: e.clientY, px: e.pageX, py: e.pageY });
  });

  window.Shizzlers = window.Shizzlers || {};
  window.Shizzlers.go = function (url) { leave(new URL(url, location.href).href); };
})();
