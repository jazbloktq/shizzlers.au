/* Shared by every page. Put <div data-account></div> where the account button should go.
   Signed out: a "Sign in" button. Signed in: a round button with the first letter,
   which opens a small menu with the display name and Sign out.
   Other scripts can use  Shizzlers.me()  ->  Promise of {id, displayName, isAdmin} or null. */
(function () {
  var mePromise = null;
  function me() {
    if (!mePromise) {
      mePromise = fetch('/api/me', { credentials: 'same-origin' })
        .then(function (r) { return r.json(); })
        .then(function (d) { return (d && d.user) || null; })
        .catch(function () { return null; });
    }
    return mePromise;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function render(host, user) {
    host.textContent = '';
    if (!user) {
      var a = el('a', 'acct-in', 'Sign in');
      a.href = '/signin' + (location.pathname !== '/' ? '?next=' + encodeURIComponent(location.pathname + location.search) : '');
      host.appendChild(a);
    } else {
      var b = el('button', 'acct-btn', (user.displayName || '?').charAt(0).toUpperCase());
      b.type = 'button'; b.setAttribute('aria-haspopup', 'true'); b.setAttribute('aria-expanded', 'false');
      b.setAttribute('aria-label', 'Account menu');
      var m = el('div', 'acct-menu'); m.hidden = true;
      m.appendChild(el('div', 'acct-name', user.displayName));
      var out = el('button', 'acct-out', 'Sign out'); out.type = 'button';
      m.appendChild(out);
      host.appendChild(b); host.appendChild(m);

      function close() { m.hidden = true; b.setAttribute('aria-expanded', 'false'); }
      b.addEventListener('click', function (e) { e.stopPropagation(); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); });
      document.addEventListener('click', function (e) { if (!host.contains(e.target)) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
      out.addEventListener('click', function () {
        out.disabled = true;
        fetch('/api/auth/signout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
          .catch(function () {}).then(function () { location.reload(); });
      });
    }
    host.classList.add('on');
  }

  window.Shizzlers = Object.assign(window.Shizzlers || {}, { me: me });
  document.querySelectorAll('[data-account]').forEach(function (host) {
    me().then(function (u) { render(host, u); });
  });
})();
