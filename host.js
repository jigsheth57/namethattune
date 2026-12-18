"use strict";
// Host phone: shows the live answer on an index card and sends scoring commands to the TV.
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const SID = q.get("s"), KEY = q.get("k");
let seenFirst = false, st = null, lastRound = -1, lastSeq = 0, fails = 0, tvAlive = true, busyRound = -1;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function banner(msg) { $("banner").hidden = !msg; $("banner").textContent = msg || ""; }
function row(cls, label, val) { return `<div class="row ${cls}"><span class="lbl">${label}</span><span class="val">${esc(val)}</span></div>`; }

const shown = {};
function bumpScore(id, v) {                       // GSAP count-up + pop when a score changes
  const el = $(id);
  if (shown[id] === undefined || !window.gsap) { el.textContent = v; shown[id] = v; return; }
  if (shown[id] === v) return;
  const o = { n: shown[id] }; shown[id] = v;
  gsap.to(o, { n: v, duration: 0.5, snap: { n: 1 }, onUpdate: () => (el.textContent = o.n) });
  gsap.fromTo(el.parentElement, { scale: 1 }, { scale: 1.15, duration: 0.18, yoyo: true, repeat: 1, clearProps: "transform" });
}
function render() {
  if (!st) return;
  const names = st.names || ["Team 1", "Team 2"], sc = st.scores || [0, 0];
  $("hn1").textContent = $("bn1").textContent = names[0]; $("hn2").textContent = $("bn2").textContent = names[1];
  bumpScore("hs1", sc[0]); bumpScore("hs2", sc[1]);
  const live = st.phase === "playing" || st.phase === "paused";
  $("htimer").textContent = st.phase === "lobby" ? "--" : st.timer;
  $("htimer").classList.toggle("low", live && st.timer <= 10);
  $("hround").textContent = live && st.round ? `TUNE #${st.round}` : "";

  const body = $("card-body"), card = $("card");
  let html;
  if (st.phase === "lobby") {
    $("card-tag").textContent = "HOST CARD";
    html = `<div class="msg">You're the host! 🎤<small>When everyone's ready, tap Start. Each song's answer will appear here.</small></div>`;
  } else if (st.phase === "countdown") {
    $("card-tag").textContent = "GET READY";
    html = `<div class="msg">Here we go… 🎬<small>The first answer shows up as soon as the music starts.</small></div>`;
  } else if (st.phase === "over") {
    $("card-tag").textContent = "GAME OVER";
    const [a, b] = sc, w = a === b ? "It's a tie! 🤝" : `🏆 ${esc(names[a > b ? 0 : 1])} wins!`;
    html = `<div class="msg">${w}<small>${esc(names[0])} ${a} — ${b} ${esc(names[1])}<br>Waiting for the next game…</small></div>`;
  } else if (st.answer) {
    $("card-tag").textContent = `NOW PLAYING · TUNE #${st.round}`;
    const a = st.answer;
    html = row("song", "SONG", a.title) + row("", "MOVIE", `${a.movie} (${a.year})`) + row("", "SINGER", a.singer);
  } else {
    html = `<div class="msg">Loading next tune… 🎧</div>`;
  }
  if (body.dataset.key !== html) {
    body.innerHTML = html; body.dataset.key = html;
    if (st.round !== lastRound) {
      if (window.gsap) gsap.fromTo(card, { y: 50, rotation: -4, opacity: 0, scale: 0.94 }, { y: 0, rotation: -0.6, opacity: 1, scale: 1, duration: 0.45, ease: "back.out(1.6)", clearProps: "opacity,scale" });
      else { card.classList.remove("flip"); void card.offsetWidth; card.classList.add("flip"); }
    }
  }
  lastRound = st.round;

  // button states
  const ready = st.phase === "playing" && st.round !== busyRound;
  for (const id of ["b1", "b2", "bskip", "breplay"]) $(id).disabled = !ready && !(id === "breplay" && st.phase === "playing");
  $("bpause").hidden = !live; $("bpause").textContent = st.phase === "paused" ? "▶ Resume" : "⏸ Pause";
  $("bstart").hidden = st.phase !== "lobby";
  const showGame = st.phase !== "lobby";
  for (const id of ["b1", "b2", "bskip", "breplay"]) $(id).hidden = !showGame;

  // feedback toast when a tune is resolved
  if (st.last && st.last.seq > lastSeq) {
    if (seenFirst) toast(st.last.team >= 0 ? `✅ ${names[st.last.team]} +1` : "⏭ Skipped", st.last.team < 0);
    lastSeq = st.last.seq;
  }
  if (!st.last) lastSeq = 0;
  seenFirst = true;
  banner(!tvAlive ? "⚠️ The game screen isn't responding…" : fails > 3 ? "⚠️ Lost connection — retrying…" : "");
}
let toastT;
function toast(msg, skip) { const t = $("toast"); t.textContent = msg; t.className = "toast" + (skip ? " skip" : ""); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 1300); }

async function poll() {
  try {
    const r = await fetch(`/api/session/${SID}/state?key=${encodeURIComponent(KEY)}`, { cache: "no-store" });
    if (r.status === 403) { document.body.innerHTML = "<p style='padding:30px;font-size:20px'>This host link has expired.<br>Start a new game and scan its QR code again.</p>"; return; }
    const j = await r.json(); fails = 0; tvAlive = j.tvAlive; st = j.state; render();
  } catch (e) { fails++; render(); }
  setTimeout(poll, 500);
}

async function send(cmd) {
  if (!st) return;
  if (cmd === "team1" || cmd === "team2" || cmd === "skip") { busyRound = st.round; render(); }   // lock until the next tune arrives
  if (navigator.vibrate) navigator.vibrate(cmd === "skip" ? 20 : 40);
  try { await fetch(`/api/session/${SID}/cmd?key=${encodeURIComponent(KEY)}`, { method: "POST", body: JSON.stringify({ cmd, round: st.round }) }); }
  catch (e) { busyRound = -1; banner("⚠️ Couldn't reach the game — try again"); }
}
$("b1").onclick = () => send("team1"); $("b2").onclick = () => send("team2");
$("bskip").onclick = () => send("skip"); $("breplay").onclick = () => send("replay");
$("bpause").onclick = () => send("pause"); $("bstart").onclick = () => send("start");

if (!SID || !KEY) document.body.innerHTML = "<p style='padding:30px;font-size:20px'>Scan the QR code shown on the game screen to join as host.</p>";
else {
  poll();
  if (navigator.wakeLock) { const lock = () => navigator.wakeLock.request("screen").catch(() => {}); lock(); document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && lock()); }
}
