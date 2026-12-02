/* ==========================================================
   SETTINGS
   api      : your server's address, e.g. "https://auth.shizzlers.au".
              Empty = preview mode (everything works, nothing is
              actually sent or created).
   googleClientId : from Google Cloud Console (OAuth client, type
              "Web application", with this site added as an allowed
              origin). Empty = the Google buttons say they aren't
              switched on yet.
   terms.version : bump whenever the terms change so everyone has
              to accept again.
   next     : where "Continue" goes after signing in.

   What the server gets:
   POST {api}/signin  {"email","password"}  or  {"google":"<id token>"}
        -> 200 {"ok":true,"name":"Display name"}   or  4xx {"error":"..."}
   POST {api}/signup  {"invite","displayName","realName","email",
                       "password" (omitted for Google),"google":"<id token>" (if used),
                       "terms":{"version","at"}}
        -> 200 {"ok":true,"name":"Display name"}   or  4xx {"error":"..."}

   The server has to re-check everything: invite code, name rules,
   password length, and it must verify the Google token itself.
   Nothing checked in this page can be trusted.
   ========================================================== */
var AUTH = Object.assign({
  api: "/api/auth",
  googleClientId: "",     // set via GOOGLE_CLIENT_ID on the server (see .env.example)
  needInvite: true,       // set via INVITE_REQUIRED on the server
  terms: { version: "2026-12-02" }   // bump when the terms change
}, window.SHZ_CONFIG || {});

/* where "Continue" goes: ?next=/some/path (same-site paths only), else home */
AUTH.next = (function(){
  var n = new URLSearchParams(location.search).get("next") || "/";
  return (n.charAt(0) === "/" && n.charAt(1) !== "/" && n.charAt(1) !== "\\") ? n : "/";
})();

/* already signed in? go straight on (auto sign-in) */
fetch("/api/me").then(function(r){ return r.json(); }).then(function(d){
  if (d && d.user) location.replace(AUTH.next);
}).catch(function(){});

(function(){
  var $ = function(id){ return document.getElementById(id); };
  var ICONS = {
    game:'<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".7" fill="currentColor"/><circle cx="18" cy="13.5" r=".7" fill="currentColor"/>',
    shield:'<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/>',
    chat:'<path d="M4 5.5h16a1 1 0 011 1V16a1 1 0 01-1 1H10l-5 4v-4H4a1 1 0 01-1-1V6.5a1 1 0 011-1z"/>',
    cloud:'<path d="M7 18a4.5 4.5 0 01-.6-8.96A6 6 0 0118 10.5 3.75 3.75 0 0117.25 18H7z"/>',
    mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 8l8.5 6 8.5-6"/>'
  };
  var NAMES = [["game","Games"],["shield","VPN"],["chat","Chat"],["cloud","Cloud"],["mail","Email"]];
  $("svcs").innerHTML = NAMES.map(function(n){
    return '<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+ICONS[n[0]]+'</svg>'+n[1]+'</span>';
  }).join("");

  var EYE_ON  = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10.5 10.5 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4M6.5 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7c1.7 0 3.2-.4 4.5-1M9.9 9.9a3 3 0 004.2 4.2"/></svg>';
  document.querySelectorAll("[data-eye]").forEach(function(b){
    b.innerHTML = EYE_ON;
    b.addEventListener("click", function(){
      var inp = $(b.getAttribute("data-eye")), show = inp.type === "password";
      inp.type = show ? "text" : "password";
      b.innerHTML = show ? EYE_OFF : EYE_ON;
      b.setAttribute("aria-label", show ? "Hide password" : "Show password");
    });
  });

  var tt;
  function toast(m){ var el = $("toast"); el.textContent = m; el.classList.add("on"); clearTimeout(tt); tt = setTimeout(function(){ el.classList.remove("on"); }, 3400); }
  function fmt(ts){ try { return new Date(ts).toLocaleDateString([], {day:"numeric", month:"short", year:"numeric"}); } catch(e){ return ""; } }

  $("prev").hidden = !!AUTH.api;
  $("next").setAttribute("href", AUTH.next);
  $("suInvite").parentNode.previousElementSibling.hidden = !AUTH.needInvite;
  $("fInv").hidden = !AUTH.needInvite;

  /* ---------- tabs ---------- */
  var mode = "in";
  function setMode(m){
    mode = m;
    $("tabIn").classList.toggle("on", m === "in"); $("tabIn").setAttribute("aria-selected", m === "in");
    $("tabUp").classList.toggle("on", m === "up"); $("tabUp").setAttribute("aria-selected", m === "up");
    $("paneIn").hidden = m !== "in"; $("paneUp").hidden = m !== "up";
    document.title = (m === "in" ? "Sign in" : "Create account") + " · Shizzlers";
    refresh();
  }
  $("tabIn").addEventListener("click", function(){ setMode("in"); });
  $("tabUp").addEventListener("click", function(){ setMode("up"); });
  if (location.hash === "#signup") setMode("up");

  /* ---------- validation ---------- */
  var g = null; /* Google account, once signed in */
  var touched = {};
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function dispProblem(v){
    v = v.trim();
    if (v.length < 2) return "At least 2 characters.";
    if (v.length > 24) return "24 characters max.";
    if (!/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(v)) return "Letters, numbers, spaces, dots, dashes, underscores.";
    return "";
  }
  function realProblem(v){
    v = v.trim();
    if (v.length < 2) return "Add your real name.";
    if (!/[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u4E00-\u9FFF]/.test(v)) return "That doesn't look like a name.";
    return "";
  }
  function emailProblem(v){ return EMAIL_RE.test(v.trim()) ? "" : "Enter a valid email."; }
  function passProblem(v){ return v.length >= 8 ? "" : "At least 8 characters."; }

  function mark(field, help, msg, key, def){
    var show = touched[key] && msg;
    $(field).classList.toggle("bad", !!show);
    if (help){ $(help).textContent = show ? msg : (def || ""); $(help).classList.toggle("bad", !!show); }
  }
  function signupMissing(){
    var d = $("suDisp").value, r = $("suReal").value, e = $("suEmail").value;
    if (dispProblem(d)) return "Pick a display name";
    if (realProblem(r)) return "Add your real name";
    if (emailProblem(e)) return "Enter a valid email";
    if (!g && passProblem($("suPass").value)) return "Choose a password (8+ characters)";
    if (AUTH.needInvite && !$("suInvite").value.trim()) return "Enter your invite code";
    if (!termsOk()) return "Accept the terms to continue";
    return "";
  }
  function refresh(){
    $("siBtn").disabled = busy || !(EMAIL_RE.test($("siEmail").value.trim()) && $("siPass").value.length > 0);
    var miss = signupMissing();
    $("suBtn").disabled = busy || !!miss;
    $("why").textContent = (mode === "up" && miss && anyTyped()) ? miss : "";
    mark("fDisp","hDisp", dispProblem($("suDisp").value), "disp", "Shown in chat and games.");
    mark("fReal","hReal", realProblem($("suReal").value), "real", "So we know who's who.");
    mark("fEmail","hEmail", emailProblem($("suEmail").value), "email", "");
    mark("fPass","hPass", passProblem($("suPass").value), "pass", "");
  }
  function anyTyped(){ return $("suDisp").value || $("suReal").value || $("suEmail").value || $("suPass").value || $("suInvite").value || g; }

  [["suDisp","disp"],["suReal","real"],["suEmail","email"],["suPass","pass"]].forEach(function(p){
    $(p[0]).addEventListener("blur", function(){ touched[p[1]] = true; refresh(); });
  });
  ["siEmail","siPass","suDisp","suReal","suEmail","suPass","suInvite"].forEach(function(id){
    ["input","change"].forEach(function(ev){
      $(id).addEventListener(ev, function(){ $("siErr").textContent = ""; $("suErr").textContent = ""; refresh(); });
    });
  });
  /* Autofill can land after load without an event on some browsers; re-check shortly after. */
  setTimeout(refresh, 300); setTimeout(refresh, 1200);
  window.addEventListener("pageshow", function(){ setTimeout(refresh, 50); });

  /* ---------- terms ---------- */
  var KEY = "shz-terms", acc = null;
  try { var s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && s.version === AUTH.terms.version) acc = s; } catch(e){}
  function termsOk(){ return !!acc; }
  function paintTerms(){
    $("trow").classList.toggle("ok", !!acc);
    $("tsub").textContent = acc ? "Accepted on " + fmt(acc.at) + " (tap to read again)" : "Tap to read and accept";
  }

  var dlg = $("tdlg"), doc = $("doc"), tbox = $("tbox"), bar = $("bar"), chk = $("chk"), ack = $("ack"),
      tGo = $("tGo"), hint = $("hint"), reached = false, shakeT;
  function tSync(){
    chk.disabled = !reached || !!acc;
    ack.classList.toggle("locked", !reached);
    tbox.classList.toggle("done", reached);
    hint.textContent = acc ? "Accepted" : reached ? (chk.checked ? "Thanks, you're good to go" : "Tick the box to accept") : "Scroll to the bottom to unlock";
    tGo.textContent = acc ? "Done" : "Accept";
    tGo.disabled = acc ? false : !(reached && chk.checked);
  }
  function tCheck(){
    var max = doc.scrollHeight - doc.clientHeight;
    var p = max <= 0 ? 1 : doc.scrollTop / max;
    bar.style.width = Math.min(100, Math.max(0, p * 100)) + "%";
    if (!reached && dlg.open && (max <= 4 || doc.scrollTop >= max - 6)){ reached = true; tSync(); }
  }
  doc.addEventListener("scroll", tCheck, {passive:true});
  window.addEventListener("resize", function(){ if (dlg.open) tCheck(); });
  $("chip").addEventListener("click", function(){ doc.scrollTo({top: doc.scrollHeight, behavior: "smooth"}); });

  ack.addEventListener("click", function(e){
    if (reached) return;
    e.preventDefault();
    ack.classList.remove("shake"); void ack.offsetWidth; ack.classList.add("shake");
    hint.textContent = "Read to the end first";
    clearTimeout(shakeT);
    shakeT = setTimeout(function(){ ack.classList.remove("shake"); tSync(); }, 1600);
  });
  chk.addEventListener("change", tSync);

  function openTerms(){
    reached = !!acc; chk.checked = !!acc;
    tSync();
    if (!dlg.open) dlg.showModal();
    doc.style.scrollBehavior = "auto"; doc.scrollTop = 0; doc.style.scrollBehavior = "";
    setTimeout(function(){ tCheck(); doc.focus({preventScroll:true}); }, 60);
  }
  function closeTerms(){ if (dlg.open) dlg.close(); }
  $("trow").addEventListener("click", openTerms);
  $("tClose").addEventListener("click", closeTerms);
  dlg.addEventListener("click", function(e){ if (e.target === dlg) closeTerms(); });
  tGo.addEventListener("click", function(){
    if (tGo.disabled) return;
    if (!acc){
      acc = { version: AUTH.terms.version, at: Date.now() };
      try { localStorage.setItem(KEY, JSON.stringify(acc)); } catch(e){}
    }
    paintTerms(); refresh(); closeTerms();
  });
  paintTerms();

  /* ---------- Google ---------- */
  var gReady = false;
  function loadGoogle(cb){
    if (window.google && google.accounts && google.accounts.id){ cb(); return; }
    var s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = cb;
    s.onerror = function(){ toast("Couldn't reach Google. Try again in a minute."); };
    document.head.appendChild(s);
  }
  function parseJwt(t){
    try {
      var b = t.split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
      return JSON.parse(decodeURIComponent(atob(b).split("").map(function(c){ return "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2); }).join("")));
    } catch(e){ return null; }
  }
  function onGoogle(resp){
    var p = parseJwt(resp && resp.credential);
    if (!p){ toast("Google sign-in failed. Try again."); return; }
    g = { credential: resp.credential, email: p.email || "", name: p.name || "" };
    if (mode === "in"){ submitIn(); return; }
    useGoogle();
  }
  function useGoogle(){
    $("gchip").hidden = false; $("gUp").hidden = true; $("orUp").textContent = "check the details below";
    $("gName").textContent = g.name || "Google account"; $("gMail").textContent = g.email;
    if (g.email){ $("suEmail").value = g.email; $("suEmail").readOnly = true; }
    if (!$("suReal").value && g.name) $("suReal").value = g.name;
    if (!$("suDisp").value && g.name){
      var d = g.name.split(" ")[0].replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 24);
      if (d.length >= 2) $("suDisp").value = d;
    }
    $("passWrap").hidden = true;
    refresh();
  }
  $("gOff").addEventListener("click", function(){
    g = null;
    $("gchip").hidden = true; $("gUp").hidden = false; $("orUp").textContent = "or fill it in yourself";
    $("suEmail").readOnly = false; $("suEmail").value = ""; $("passWrap").hidden = false;
    refresh();
  });
  document.querySelectorAll("[data-google]").forEach(function(b){
    b.addEventListener("click", function(){
      if (!AUTH.googleClientId){
        toast("Google sign-in isn't switched on yet.");
        return;
      }
      loadGoogle(function(){
        if (!gReady){
          google.accounts.id.initialize({ client_id: AUTH.googleClientId, callback: onGoogle, use_fedcm_for_prompt: true });
          gReady = true;
        }
        google.accounts.id.prompt(function(n){
          if ((n.isNotDisplayed && n.isNotDisplayed()) || (n.isSkippedMoment && n.isSkippedMoment())){
            toast("Google didn't open. Check that pop-ups and third-party sign-in are allowed, then try again.");
          }
        });
      });
    });
  });

  /* ---------- submit ---------- */
  var busy = false;
  function post(path, body){
    return fetch(AUTH.api.replace(/\/+$/, "") + path, {
      method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)
    }).then(function(r){
      return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok && !d.error, d: d }; });
    });
  }
  function fake(body){ return new Promise(function(res){ setTimeout(function(){ res({ ok: true, d: { ok: true, name: body.displayName || "" } }); }, 900); }); }
  function setBusy(btn, on, label){
    busy = on; btn.disabled = on; btn.innerHTML = on ? '<i class="spinner"></i>' : label; if (!on) refresh();
  }
  function done(name, created){
    $("formView").hidden = true; $("okView").hidden = false;
    $("okH").textContent = created ? "Welcome, " + (name || "friend") + "." : (name ? "Welcome back, " + name + "." : "You're in.");
    $("okP").textContent = created ? "Your account is ready." : "You're signed in.";
    document.title = "Signed in · Shizzlers";
    try { if (!AUTH.api) localStorage.setItem("shz-user", JSON.stringify({ name: name })); } catch(e){}
    window.scrollTo(0, 0);
  }

  function submitIn(){
    if (busy) return;
    var body = g && mode === "in" ? { google: g.credential } : { email: $("siEmail").value.trim(), password: $("siPass").value };
    $("siErr").textContent = "";
    setBusy($("siBtn"), true, "Sign in");
    var req = AUTH.api ? post("/signin", body) : fake({ displayName: (function(){ try { return JSON.parse(localStorage.getItem("shz-user")||"{}").name || ""; } catch(e){ return ""; } })() });
    req.then(function(x){
      setBusy($("siBtn"), false, "Sign in");
      if (x.ok) done(x.d.name, false);
      else { g = null; $("siErr").textContent = x.d.error || "Something went wrong. Try again in a minute."; }
    }).catch(function(){
      setBusy($("siBtn"), false, "Sign in");
      $("siErr").textContent = "Couldn't reach the server. Try again in a minute.";
    });
  }
  $("paneIn").addEventListener("submit", function(e){ e.preventDefault(); if (!$("siBtn").disabled) submitIn(); });

  $("paneUp").addEventListener("submit", function(e){
    e.preventDefault();
    if (busy) return;
    var miss = signupMissing();
    if (miss){ touched = {disp:1, real:1, email:1, pass:1}; refresh(); return; }
    var body = {
      invite: $("suInvite").value.trim(),
      displayName: $("suDisp").value.trim(),
      realName: $("suReal").value.trim(),
      email: $("suEmail").value.trim(),
      terms: { version: acc.version, at: acc.at }
    };
    if (g) body.google = g.credential; else body.password = $("suPass").value;
    $("suErr").textContent = "";
    setBusy($("suBtn"), true, "Create account");
    (AUTH.api ? post("/signup", body) : fake(body)).then(function(x){
      setBusy($("suBtn"), false, "Create account");
      if (x.ok) done(x.d.name || body.displayName, true);
      else $("suErr").textContent = x.d.error || "Something went wrong. Try again in a minute.";
    }).catch(function(){
      setBusy($("suBtn"), false, "Create account");
      $("suErr").textContent = "Couldn't reach the server. Try again in a minute.";
    });
  });

  refresh();
})();
