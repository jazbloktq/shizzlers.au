/* ==========================================================
   ADD OR EDIT SERVICES HERE. Every tile and the search are
   built from this list. The first service gets the big tile,
   the second gets the tall one, the rest are small squares (the last
   row stretches to fill the gap).

   name  : shown on the tile
   desc  : one short line
   url   : where it goes  (placeholders below, update them)
   icon  : game, shield, chat, mail, music, film, folder, cloud,
           server, book, camera, tool, grid
   group : not shown on the tiles right now
   action: "claim" makes the tile open the email sign-up box instead of a link
   tint  : optional. purple, violet, iris, lavender, lilac or mist.
           Otherwise it cycles through them.
   ========================================================== */
var SERVICES = [
  { name:"Games", desc:"Servers and things to play together.", url:"/games", icon:"game",   group:"Play" },
  { name:"VPN",   desc:"Connect through our own server.",      url:"/vpn",   icon:"shield", group:"Connect" },
  { name:"Chat",  desc:"Message each other.",                  url:"/chat",  icon:"chat",   group:"Connect" },
  { name:"Cloud", desc:"Store and share your files.",          url:"/cloud", icon:"cloud",  group:"Store" },
  { name:"Email", desc:"Claim your own @shizzlers.au address.", url:"/email", icon:"mail", group:"Connect" }
];

/* ==========================================================
   EMAIL SIGN-UP. The "Email" tile opens a box where people pick
   a name@shizzlers.au. This page only collects the details: a
   small server on your side has to actually create the mailbox.
   Put its address in api below.

   GET  {api}/check?name=sam
        -> {"available":true}   or   {"available":false,"reason":"Taken."}
   POST {api}   {"name":"sam","password":"...","invite":"..."}
        -> 200 {"ok":true}      or   4xx {"error":"message to show"}

   The server must re-check everything (name rules, invite code,
   rate limits). Nothing done in this page can be trusted.
   You can link straight to the box with  shizzlers.au/#claim
   ========================================================== */
var EMAIL = {
  domain: "shizzlers.au",
  api: "",            // e.g. "https://mail.shizzlers.au/claim". Empty = box says "not switched on yet"
  needInvite: true,   // ask for an invite code so only your crew can sign up
  webmail: ""         // e.g. "https://mail.shizzlers.au" adds an "Open webmail" button after claiming
};

var ICONS = {
  mail:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 8l8.5 6 8.5-6"/>',
  game:'<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".7" fill="currentColor"/><circle cx="18" cy="13.5" r=".7" fill="currentColor"/>',
  shield:'<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/>',
  chat:'<path d="M4 5.5h16a1 1 0 011 1V16a1 1 0 01-1 1H10l-5 4v-4H4a1 1 0 01-1-1V6.5a1 1 0 011-1z"/>',
  music:'<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  film:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  folder:'<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/>',
  cloud:'<path d="M7 18a4.5 4.5 0 01-.6-8.96A6 6 0 0118 10.5 3.75 3.75 0 0117.25 18H7z"/>',
  server:'<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
  book:'<path d="M4 5.5A2.5 2.5 0 016.5 3H20v16H6.5A2.5 2.5 0 004 21.5v-16z"/><path d="M4 18.5A2.5 2.5 0 016.5 16H20"/>',
  camera:'<path d="M4 8a2 2 0 012-2h2l1.5-2h5L16 6h2a2 2 0 012 2v9a2 2 0 01-2 2H6a2 2 0 01-2-2V8z"/><circle cx="12" cy="12.5" r="3.5"/>',
  tool:'<path d="M14.5 6.5a4 4 0 00-5 5L4 17l3 3 5.5-5.5a4 4 0 005-5l-2.5 2.5-2.5-.5-.5-2.5 2.5-2.5z"/>',
  grid:'<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'
};
var TINT_ORDER = ["violet","mist","iris","lilac","lavender","purple"];

function svg(name, w){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(w||1.8)+'" stroke-linecap="round" stroke-linejoin="round">'+(ICONS[name]||ICONS.grid)+'</svg>';
}
function esc(s){ return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];}); }

SERVICES.forEach(function(s,i){
  s._tint = (TINT_ORDER.indexOf(s.tint) !== -1) ? s.tint : TINT_ORDER[i % TINT_ORDER.length];
});

function tile(s){
  return '<a class="tile svc t-'+s._tint+' i-'+esc(s.icon)+'" href="'+esc(s.url)+'"'+(s.action?' data-action="'+esc(s.action)+'"':'')+'>'+
    '<span class="deco" aria-hidden="true">'+svg(s.icon,1.1)+'</span>'+
    '<span class="row">'+
      '<span class="ico" aria-hidden="true">'+svg(s.icon,1.9)+'</span>'+
      '<span class="go" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>'+
    '</span>'+
    '<span class="txt">'+'<h3>'+esc(s.name)+'</h3><p>'+esc(s.desc)+'</p></span>'+
  '</a>';
}

/* ---- build the tiles once, then only show/hide/resize them ---- */
var bento = document.querySelector(".bento");
var host  = document.getElementById("svcs");
host.innerHTML = SERVICES.map(tile).join("") +
  '<div class="tile empty is-hidden" id="empty">Nothing matches that. Try another word.</div>';
var tileEls = host.querySelectorAll(".svc");
SERVICES.forEach(function(s,i){ s._el = tileEls[i]; });
var emptyEl = document.getElementById("empty");

var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var EASE = "cubic-bezier(.25,.85,.25,1)";
var heightAnim = null;

/* position in the filtered list decides the size:
   up to 3 results : 1st = big, the others = wide
   4 or more       : big, tall, small, small fill the first two rows
                     (4 columns x 2 rows, no gaps), then the rest run in
                     rows of four. The last row stretches so it never
                     leaves empty cells: 1 left = full width, 2 left =
                     two halves, 3 left = one half and two small */
function sizeFor(pos, n){
  if (n <= 3) return pos === 0 ? "big" : "wide";
  if (pos === 0) return "big";
  if (pos === 1) return "tall";
  if (pos <= 3) return "";
  var m = n - 4, i = pos - 4, full = m - (m % 4), r = m % 4;
  if (i < full) return "";
  if (r === 1) return "wide full";
  if (r === 2) return "wide";
  return (i - full === 0) ? "wide" : "";
}
function setSize(el, sz){
  el.classList.remove("big","tall","wide","full");
  if (sz) sz.split(" ").forEach(function(c){ el.classList.add(c); });
}
function matchesQuery(s, q){
  return !q || s.name.toLowerCase().indexOf(q) !== -1;
}
function relRect(el, base){
  var r = el.getBoundingClientRect();
  return { x:r.left-base.left, y:r.top-base.top, w:r.width, h:r.height };
}

/* first layout, no animation */
(function(){
  SERVICES.forEach(function(s,i){
    setSize(s._el, sizeFor(i, SERVICES.length));
  });
})();

/* FLIP: measure where tiles are, change the layout, then animate each
   tile from its old position and size to its new one */
function update(query){
  var q = (query||"").trim().toLowerCase();
  var all = Array.prototype.slice.call(bento.querySelectorAll(".tile"));
  var base = bento.getBoundingClientRect();
  var firstH = base.height;

  // 1. where everything is right now (even if still mid-animation)
  var first = new Map();
  all.forEach(function(el){
    if (!el.classList.contains("is-hidden")) first.set(el, relRect(el, base));
  });

  // 2. stop any running animations and go back to the natural layout
  if (heightAnim){ heightAnim.cancel(); heightAnim = null; }
  all.forEach(function(el){
    el.getAnimations().forEach(function(a){ a.cancel(); });
    el.style.cssText = "";
  });

  // 3. apply the new layout
  var matches = SERVICES.filter(function(s){ return matchesQuery(s, q); });
  var n = matches.length;
  var leaving = [];
  SERVICES.forEach(function(s){
    var el = s._el, pos = matches.indexOf(s);
    if (pos === -1){
      if (first.has(el) && !el._leaving){ leaving.push(el); }
      else { el.classList.add("is-hidden"); el._leaving = false; }
    } else {
      el._leaving = false;
      el.classList.remove("is-hidden");
      setSize(el, sizeFor(pos, n));
    }
  });
  var emptyWas = first.has(emptyEl);
  emptyEl.classList.toggle("is-hidden", n !== 0);

  // tiles on their way out are lifted out of the grid so the others can move in
  leaving.forEach(function(el){
    var r = first.get(el);
    el._leaving = true;
    el.style.cssText = "position:absolute;left:"+r.x+"px;top:"+r.y+"px;width:"+r.w+"px;height:"+r.h+"px;margin:0;pointer-events:none;z-index:0";
  });

  // 4. where everything ended up
  var visible = all.filter(function(el){
    return !el.classList.contains("is-hidden") && leaving.indexOf(el) === -1;
  });
  var last = new Map();
  visible.forEach(function(el){ last.set(el, relRect(el, base)); });
  var lastH = bento.getBoundingClientRect().height;

  // 5. play
  if (reduce){
    leaving.forEach(function(el){ el.classList.add("is-hidden"); el.style.cssText = ""; el._leaving = false; });
    return;
  }

  visible.forEach(function(el){
    var f = first.get(el), l = last.get(el);
    if (f){
      var moved = Math.abs(f.x-l.x) > .5 || Math.abs(f.y-l.y) > .5 || Math.abs(f.w-l.w) > .5 || Math.abs(f.h-l.h) > .5;
      if (moved){
        el.animate([
          { transform:"translate("+(f.x-l.x)+"px,"+(f.y-l.y)+"px)", width:f.w+"px", height:f.h+"px" },
          { transform:"translate(0px,0px)",                          width:l.w+"px", height:l.h+"px" }
        ], { duration:520, easing:EASE });
      }
    } else {
      el.animate([
        { opacity:0, transform:"scale(.86)" },
        { opacity:1, transform:"scale(1)" }
      ], { duration:420, delay:140, easing:EASE, fill:"backwards" });
    }
  });

  leaving.forEach(function(el){
    var a = el.animate([
      { opacity:1, transform:"scale(1)" },
      { opacity:0, transform:"scale(.9)" }
    ], { duration:220, easing:"ease-in", fill:"forwards" });
    a.onfinish = function(){ el.classList.add("is-hidden"); el.style.cssText = ""; el._leaving = false; };
  });

  if (n === 0 && !emptyWas){
    emptyEl.animate([{opacity:0, transform:"scale(.96)"},{opacity:1, transform:"scale(1)"}],
      { duration:380, delay:160, easing:EASE, fill:"backwards" });
  }

  // let the page below slide instead of jumping when the grid gets shorter or taller
  if (Math.abs(firstH-lastH) > .5){
    heightAnim = bento.animate([{height:firstH+"px"},{height:lastH+"px"}], { duration:520, easing:EASE });
  }
}
document.getElementById("q").addEventListener("input", function(e){ update(e.target.value); });

document.addEventListener("keydown", function(e){
  if(e.key === "/" && document.activeElement.tagName !== "INPUT" && !document.getElementById("claim").open){ e.preventDefault(); document.getElementById("q").focus(); }
});

/* ---- claim an address ---- */
var claimEl = document.getElementById("claim");
var cForm = document.getElementById("claimForm"), cDone = document.getElementById("claimDone");
var cName = document.getElementById("cName"), cPass = document.getElementById("cPass"), cInvite = document.getElementById("cInvite");
var cHint = document.getElementById("cHint"), cErr = document.getElementById("cErr"), cBtn = document.getElementById("cBtn");
var cTimer = null, cSeq = 0, cState = "idle", cBusy = false;
var RESERVED = ["admin","administrator","postmaster","abuse","root","webmaster","hostmaster","noreply","no-reply","support","security","mail","info","contact","help","www","ftp","smtp","imap","pop","dmarc"];

document.getElementById("cSuffix").textContent = "@" + EMAIL.domain;
document.getElementById("claimUnready").hidden = !!EMAIL.api;
document.getElementById("cInviteWrap").hidden = !EMAIL.needInvite;

function nameProblem(v){
  if (v.length < 3) return "At least 3 characters.";
  if (v.length > 32) return "32 characters max.";
  if (!/^[a-z0-9._-]+$/.test(v)) return "Letters, numbers, dots, dashes and underscores only.";
  if (!/^[a-z0-9]/.test(v) || !/[a-z0-9]$/.test(v)) return "Start and end with a letter or number.";
  if (/[._-]{2}/.test(v)) return "No doubled-up dots or dashes.";
  if (RESERVED.indexOf(v) !== -1) return "That one's reserved.";
  return "";
}
function cHintSet(text, kind){ cHint.textContent = text; cHint.className = "hint" + (kind ? " " + kind : ""); }
function cRefresh(){
  var v = cName.value.trim().toLowerCase();
  var ok = !!EMAIL.api && !cBusy && v.length > 0 && !nameProblem(v) && cState !== "bad" &&
           cPass.value.length >= 10 && (!EMAIL.needInvite || cInvite.value.trim().length > 0);
  cBtn.disabled = !ok;
}
function cOnName(){
  clearTimeout(cTimer); cSeq++; cState = "idle"; cErr.textContent = "";
  var v = cName.value.trim().toLowerCase();
  if (!v){ cHintSet("", ""); cRefresh(); return; }
  var p = nameProblem(v);
  if (p){ cState = "bad"; cHintSet(p, "bad"); cRefresh(); return; }
  if (!EMAIL.api){ cHintSet(v + "@" + EMAIL.domain, ""); cRefresh(); return; }
  cHintSet("Checking…", "");
  var mine = cSeq;
  cTimer = setTimeout(function(){
    fetch(EMAIL.api.replace(/\/+$/, "") + "/check?name=" + encodeURIComponent(v))
      .then(function(r){ return r.json(); })
      .then(function(d){
        if (mine !== cSeq) return;
        if (d && d.available){ cState = "ok"; cHintSet("✓ " + v + "@" + EMAIL.domain + " is free", "ok"); }
        else { cState = "bad"; cHintSet((d && d.reason) || "Already taken. Try another.", "bad"); }
        cRefresh();
      })
      .catch(function(){
        if (mine !== cSeq) return;
        cState = "idle"; cHintSet("Couldn't check just now. You can still try.", ""); cRefresh();
      });
  }, 400);
  cRefresh();
}
cName.addEventListener("input", cOnName);
[cPass, cInvite].forEach(function(el){ el.addEventListener("input", function(){ cErr.textContent = ""; cRefresh(); }); });

function cShowDone(addr){
  cForm.hidden = true; cDone.hidden = false;
  document.getElementById("doneAddr").textContent = addr;
  var wm = document.getElementById("webmailBtn");
  if (EMAIL.webmail){ wm.href = EMAIL.webmail; wm.hidden = false; } else { wm.hidden = true; }
  cName.value = ""; cPass.value = ""; cInvite.value = ""; cState = "idle"; cHintSet("", "");
}
cForm.addEventListener("submit", function(e){
  e.preventDefault();
  if (cBtn.disabled) return;
  var name = cName.value.trim().toLowerCase();
  cBusy = true; cBtn.disabled = true; cBtn.textContent = "Claiming…"; cErr.textContent = "";
  fetch(EMAIL.api, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name, password: cPass.value, invite: cInvite.value.trim() })
  })
  .then(function(r){
    return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok && !d.error, d: d }; });
  })
  .then(function(x){
    cBusy = false; cBtn.textContent = "Claim it";
    if (x.ok){ cShowDone(name + "@" + EMAIL.domain); }
    else { cErr.textContent = x.d.error || "Something went wrong. Try again in a minute."; cRefresh(); }
  })
  .catch(function(){
    cBusy = false; cBtn.textContent = "Claim it";
    cErr.textContent = "Couldn't reach the mail server. Try again in a minute.";
    cRefresh();
  });
});

function openClaim(){
  cForm.hidden = false; cDone.hidden = true; cErr.textContent = ""; cBtn.textContent = "Claim it"; cRefresh();
  if (!claimEl.open) claimEl.showModal();
  setTimeout(function(){ cName.focus(); }, 60);
}
host.addEventListener("click", function(e){
  var a = e.target.closest ? e.target.closest('[data-action="claim"]') : null;
  if (a){ e.preventDefault(); openClaim(); }
});
document.getElementById("claimX").addEventListener("click", function(){ claimEl.close(); });
claimEl.addEventListener("click", function(e){ if (e.target === claimEl) claimEl.close(); });
claimEl.addEventListener("close", function(){
  if (location.hash === "#claim") history.replaceState(null, "", location.pathname + location.search);
});
document.getElementById("copyBtn").addEventListener("click", function(){
  var b = this, t = document.getElementById("doneAddr").textContent;
  try {
    navigator.clipboard.writeText(t).then(function(){
      b.textContent = "Copied";
      setTimeout(function(){ b.textContent = "Copy address"; }, 1500);
    });
  } catch (err) {}
});
if (location.hash === "#claim") openClaim();

/* greeting + clock from the visitor's own time */
function tick(){
  var d = new Date();
  document.getElementById("time").textContent = d.toLocaleTimeString([], {hour:"numeric", minute:"2-digit"});
  document.getElementById("day").textContent = d.toLocaleDateString([], {weekday:"long", day:"numeric", month:"short"});
}
(function(){
  var h = new Date().getHours(), g;
  if (h < 5) g = "Up late?";
  else if (h < 12) g = "Good morning.";
  else if (h < 18) g = "Good afternoon.";
  else g = "Good evening.";
  document.getElementById("greet").textContent = g;
  tick(); setInterval(tick, 20000);
})();
