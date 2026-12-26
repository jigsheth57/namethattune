"use strict";
// ---------------- config ----------------
const GAME_SECONDS = 120;                         // game timer
const CLIP_SECONDS = { easy: 10, advanced: 5 };  // how much of each tune is played
const $ = (id) => document.getElementById(id);

// ---------------- state ----------------
let DATA = null;            // { songs, available }
let ctx = null;             // AudioContext (created on first click)
let master = null;
const bufferCache = new Map();
let mode = "easy", queue = [], qi = 0, current = null;
let names = ["Team 1", "Team 2"], scores = [0, 0];
let remaining = GAME_SECONDS, lastTick = 0, timerHandle = null;
let paused = false, running = false, clipSrc = null, clipInfo = null, answerHide = null, lastShownSecond = null;

// ---------------- sounds (synthesised, no files needed) ----------------
function tone(freq, t, dur, { type = "sawtooth", gain = 0.2, attack = 0.01, filter } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = filter; f.Q.value = 2; o.connect(f); node = f; }
  node.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function thump(t, f = 110) {   // tabla/dhol-like hit
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(f * 2.2, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
  g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4);
}
function startFanfare() {      // dhol roll + shehnai-style phrase + big chord
  const t = ctx.currentTime + 0.05;
  for (let i = 0; i < 8; i++) thump(t + i * 0.12 + (i > 4 ? 0.0 : 0), i % 2 ? 90 : 130);
  // Raga Bhairavi-ish ascending phrase (D Eb F G A Bb C D)
  const phrase = [293.66, 311.13, 349.23, 392, 440, 466.16, 523.25, 587.33];
  phrase.forEach((f, i) => tone(f, t + 1 + i * 0.16, 0.34, { gain: 0.16, filter: 1200 }));
  const end = t + 1 + phrase.length * 0.16;
  [293.66, 369.99, 440, 587.33].forEach((f) => tone(f, end, 1.4, { gain: 0.14, attack: 0.03 }));
  thump(end, 100); thump(end + 0.2, 100);
  return 2.9;                  // seconds the fanfare lasts
}
const beep = (f = 880, d = 0.12) => tone(f, ctx.currentTime, d, { type: "square", gain: 0.12 });
function cheer() { const t = ctx.currentTime; [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, t + i * 0.08, 0.35, { type: "triangle", gain: 0.2 })); thump(t, 120); }
function buzz() { tone(150, ctx.currentTime, 0.25, { type: "square", gain: 0.12 }); }
function gong() { const t = ctx.currentTime; [110, 164.8, 220, 277].forEach((f) => tone(f, t, 3, { type: "sine", gain: 0.25, attack: 0.02 })); thump(t, 70); }

// ---------------- audio clip engine ----------------
async function loadBuffer(song) {
  if (bufferCache.has(song.file)) return bufferCache.get(song.file);
  const p = fetch(song.file).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
    .then((ab) => ctx.decodeAudioData(ab));
  bufferCache.set(song.file, p);
  p.catch(() => bufferCache.delete(song.file));
  return p;
}
function stopClip() {
  if (clipSrc) { try { clipSrc.stop(); } catch (e) {} clipSrc = null; }
  $("eq").classList.remove("playing");
}
function playSegment(buffer, offset, len) {
  stopClip();
  const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + 0.05;
  src.buffer = buffer; src.connect(g); g.connect(master);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.05);
  g.gain.setValueAtTime(1, t + len - 0.1); g.gain.linearRampToValueAtTime(0.0001, t + len);
  src.start(t, offset, len);
  clipSrc = src;
  $("eq").classList.add("playing");
  src.onended = () => { if (clipSrc === src) { clipSrc = null; $("eq").classList.remove("playing"); $("stage-text").textContent = "Who knows it? 🤔"; } };
}
function pickOffset(buffer, len) {
  const d = buffer.duration;
  const lo = Math.min(d * 0.1, 20), hi = d - len - Math.min(d * 0.1, 15);   // random spot, avoid very start/end
  return hi > lo ? lo + Math.random() * (hi - lo) : Math.max(0, d - len);
}
async function playTune() {
  const song = queue[qi++];
  if (!song) { endGame(); return; }
  current = song; clipInfo = null; markPlayed(mode, song);
  renderBadge(); publish();
  $("stage-text").textContent = "🎧 Loading…";
  loadBuffer(queue[qi]).catch(() => {});             // preload next
  loadBuffer(queue[qi + 1] || song).catch(() => {});
  try {
    const buf = await loadBuffer(song);
    if (!running || current !== song) return;
    const len = CLIP_SECONDS[mode];
    clipInfo = { buf, offset: pickOffset(buf, len), len };
    $("stage-text").textContent = "🎶 Listen…";
    playSegment(buf, clipInfo.offset, len);
  } catch (e) {
    console.warn("skipping unplayable tune", song, e);
    if (running) playTune();
  }
}
function replay() { if (running && !paused && clipInfo) { $("stage-text").textContent = "🎶 Listen…"; playSegment(clipInfo.buf, clipInfo.offset, clipInfo.len); } }

// ---------------- answer banner ----------------
function showAnswer(song, prefix, ms = 4500) {
  const a = $("answer");
  a.innerHTML = `<div class="a-head">${prefix}</div>` +
    `<div class="a-row"><span>SONG</span>${esc(song.title)}</div>` +
    `<div class="a-row"><span>MOVIE</span>${esc(song.movie)} <em>(${song.year})</em></div>` +
    `<div class="a-row"><span>SINGER</span>${esc(song.singer)}</div>`;
  a.hidden = false; clearTimeout(answerHide); FX.answerIn(a);
  if (ms) answerHide = setTimeout(hideAnswer, ms);
}
// The answer card can be dismissed by its timer or by the host (H / Hide). If a next tune is waiting
// (after a correct answer or a skip), it starts only once the card is gone.
let afterAnswer = null;
function hideAnswer() {
  clearTimeout(answerHide); $("answer").hidden = true; setHost(false);
  const next = afterAnswer; afterAnswer = null;
  if (next && running) next();
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------- game flow ----------------
const show = (id) => { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id)); FX.screen(id); };
// Play history (per mode, oldest first, kept in localStorage) so a new game never repeats a tune
// until the whole library has been heard; after that the least-recently-played come back first.
const histKey = (m) => `ntt-played-${m}`;
function loadHist(m) { try { const h = JSON.parse(localStorage.getItem(histKey(m))); return Array.isArray(h) ? h : []; } catch (e) { return []; } }
const songKey = (s) => `${s.title}|${s.movie}`;      // not the slot number: editing songs.txt shifts those
function markPlayed(m, song) {
  const k = songKey(song), h = loadHist(m).filter((x) => x !== k); h.push(k);
  try { localStorage.setItem(histKey(m), JSON.stringify(h.slice(-500))); } catch (e) { /* private mode: just no memory */ }
}
function buildQueue(m) {
  const ids = new Set(DATA.available[m]), songs = DATA.songs[m].filter((s) => ids.has(s.id));
  const hist = loadHist(m), rank = new Map(hist.map((k, i) => [k, i]));
  const fresh = shuffle(songs.filter((s) => !rank.has(songKey(s))));
  const heard = songs.filter((s) => rank.has(songKey(s))).sort((a, b) => rank.get(songKey(a)) - rank.get(songKey(b)));
  return fresh.concat(heard);
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

let phase = "menu";          // menu | lobby | countdown | playing | paused | over
async function setupGame(m) {                          // reset everything for a fresh game
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination); }
  await ctx.resume();
  mode = m;
  queue = buildQueue(mode); qi = 0;
  if (!queue.length) { $("warn").hidden = false; return false; }
  names = [$("name1").value.trim() || "Team 1", $("name2").value.trim() || "Team 2"];
  scores = [0, 0]; remaining = GAME_SECONDS; paused = false; running = false; current = null; clipInfo = null; lastResult = null;
  $("tn1").textContent = names[0]; $("tn2").textContent = names[1]; $("bn1").textContent = names[0]; $("bn2").textContent = names[1];
  $("mode-badge").textContent = mode === "easy" ? "🎵 EASY · 10 sec" : "🔥 ADVANCED · 5 sec";
  $("round-badge").textContent = ""; $("answer").hidden = true; $("stage-text").textContent = "Get ready…";
  setHost(false); renderScores(); renderTimer();
  loadBuffer(queue[0]).catch(() => {});
  return true;
}

async function beginGame(m) {                          // menu click -> lobby with QR code
  if (!(await setupGame(m))) return;
  await openLobby();
}

async function runGame() {                             // fanfare, 3-2-1, then play
  closeLobby(); show("game"); phase = "countdown"; publish();
  const dur = startFanfare();                         // starting sound
  const cd = $("countdown");
  for (const n of ["3", "2", "1", "GO!"]) {
    cd.textContent = n; cd.hidden = false; cd.style.animation = "none"; FX.countIn(cd, n === "GO!");
    if (n !== "GO!") beep(660, 0.15); else beep(1320, 0.5);
    await sleep(n === "GO!" ? 700 : Math.max(700, dur * 1000 / 4));
  }
  cd.hidden = true;
  running = true; phase = "playing"; lastTick = performance.now();
  timerHandle = setInterval(tick, 100);
  playTune();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tick() {
  const now = performance.now(), held = paused || !!afterAnswer;     // the clock also stops while an answer card is up
  if (!held) remaining -= (now - lastTick) / 1000;
  lastTick = now;
  if (remaining <= 0) { remaining = 0; renderTimer(); endGame(); return; }
  renderTimer();
  const sec = Math.ceil(remaining);
  if (sec <= 10 && sec !== lastShownSecond && !held) beep(sec <= 3 ? 1100 : 800, 0.08);
  if (sec !== lastShownSecond) { publish(); if (sec > 10 && !held) FX.tick($("timer")); }
  lastShownSecond = sec;
}
function renderTimer() {
  const t = $("timer"), s = Math.ceil(remaining);
  t.textContent = s; t.classList.toggle("low", s <= 10);
}
function renderScores() { $("s1").textContent = scores[0]; $("s2").textContent = scores[1]; }

function mark(team) {                                  // team: 0 or 1, or -1 for skip
  if (!running || paused || !current) return;
  const song = current;
  setHost(false); stopClip(); current = null; clipInfo = null;     // this tune is over; the next one waits for the answer card to go
  lastResult = { team, title: song.title, round: qi, seq: ++resultSeq };
  if (team >= 0) {
    const before = scores[team]; scores[team]++; renderScores(); FX.scoreUp(team, before, scores[team]); cheer();
    const el = $("team" + (team + 1)); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 600);
    showAnswer(song, `✅ ${esc(names[team])} got it!`);
  } else { buzz(); showAnswer(song, "⏭ Skipped — it was:"); }
  setHost(true);                                         // the button reads "Hide": hiding it early starts the next tune sooner
  afterAnswer = playTune;
  $("stage-text").textContent = "👀 Here's the answer…";
  publish();
}
let hostShown = false;
function setHost(on) {
  hostShown = on;
  $("btnHost").innerHTML = on ? "🙈 Hide <small>[H]</small>" : "👁 Answer <small>[H]</small>";
}
function toggleHost() {
  if (!running) return;
  if (hostShown) hideAnswer();                          // also starts the next tune if one was waiting
  else if (current) { showAnswer(current, "👁 HOST ONLY", 5000); setHost(true); }   // auto-hides after 5s
}
function togglePause() {
  if (!running) return;
  paused = !paused; $("pause").hidden = !paused;
  phase = paused ? "paused" : "playing"; publish(); FX.pause($("pause"), paused);
  paused ? ctx.suspend() : ctx.resume();
}
function endGame() {
  if (!running) return;
  running = false; phase = "over"; clearInterval(timerHandle); stopClip(); current = null; gong();
  afterAnswer = null; hideAnswer();
  $("pause").hidden = true;
  $("fn1").textContent = names[0]; $("fn2").textContent = names[1]; $("fs1").textContent = 0; $("fs2").textContent = 0;
  $("winner").textContent = scores[0] === scores[1] ? "🤝 It's a tie! Sudden death?" : `🏆 ${names[scores[0] > scores[1] ? 0 : 1]} wins!`;
  show("over"); FX.finale(scores[0], scores[1]); publish();
}

// ---------------- wiring ----------------
$("btn1").onclick = () => mark(0); $("btn2").onclick = () => mark(1);
$("btnSkip").onclick = () => mark(-1); $("btnReplay").onclick = replay; $("btnHost").onclick = toggleHost;
$("again").onclick = async () => { if (await setupGame(mode)) runGame(); };   // same session: host phone stays connected
$("home").onclick = () => { closeSession(); show("menu"); loadSongs(); };
$("lobbyStart").onclick = () => runGame();
$("lobbyBack").onclick = () => { closeSession(); show("menu"); loadSongs(); };
$("qrClose").onclick = () => toggleQrPop(false);
document.querySelectorAll(".mode").forEach((b) => (b.onclick = () => beginGame(b.dataset.mode)));
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  const k = e.key.toLowerCase();
  if (phase === "lobby") { if (k === "enter") runGame(); return; }
  if (k === "q") { toggleQrPop(); return; }
  if (k === "1") mark(0); else if (k === "2") mark(1); else if (k === "s") mark(-1);
  else if (k === "r") replay(); else if (k === "h") toggleHost();
  else if (k === " ") { e.preventDefault(); togglePause(); }
});

// ---------------- host phone (QR code + live link) ----------------
let session = null, lastResult = null, resultSeq = 0, lastCmd = 0, hostConnected = false, pollHandle = null, hbHandle = null, hostUrl = "";
let es = null, esAt = 0, wdHandle = null;      // Server-Sent Events stream from the relay + its watchdog

async function openSession() {
  closeSession();
  try {
    session = await (await fetch("/api/session", { method: "POST", body: "{}" })).json();
    let base = location.origin;
    if (/^(localhost|127\.|\[?::1)/.test(location.hostname)) {   // a phone can't reach "localhost" - use this machine's LAN address
      base = (await (await fetch("/api/info")).json()).lan;
    }
    hostUrl = `${base}/host.html?s=${session.id}&k=${session.hostKey}`;
    lastCmd = 0; hostConnected = false;
    if (typeof EventSource === "function") { connectStream(); wdHandle = setInterval(watchStream, 2000); }
    else pollHandle = setInterval(pollHost, 500);     // very old browser: fall back to polling
    hbHandle = setInterval(publish, 2000);            // heartbeat + resync
  } catch (e) { console.warn("host session unavailable", e); session = null; hostUrl = ""; }
}
function closeSession() {
  clearInterval(pollHandle); clearInterval(hbHandle); clearInterval(wdHandle); closeStream(); session = null; hostUrl = ""; hostConnected = false; lastCmd = 0;
}
function renderQR(el) {
  if (!hostUrl || typeof qrcode !== "function") { el.innerHTML = "<p class='qr-none'>Phone host unavailable<br>(play with the keyboard)</p>"; return; }
  const qr = qrcode(0, "M"); qr.addData(hostUrl); qr.make();
  el.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 3, scalable: true });
}
function renderHostStatus() {
  const txt = hostConnected ? "✅ Host connected!" : "⏳ Waiting for host to scan…";
  $("host-status").textContent = txt; $("host-status").classList.toggle("ok", hostConnected);
  $("qr-status").textContent = txt;
  $("lobbyStart").textContent = hostConnected ? "▶ Start Game" : "▶ Start without phone";
  renderBadge();
}
function renderBadge() {
  if (phase === "lobby" || phase === "menu") return;
  $("round-badge").textContent = (qi ? `Tune #${qi}` : "") + (hostConnected ? "  📱" : "");
}
async function openLobby() {
  await openSession();
  phase = "lobby";
  renderQR($("qr")); $("lobby-url").textContent = hostUrl ? hostUrl.replace(/\?.*/, "") : "";
  $("lobby-mode").textContent = mode === "easy" ? "🎵 Easy · 10-second tunes" : "🔥 Advanced · 5-second tunes";
  renderHostStatus(); show("lobby"); publish();
}
function closeLobby() { if (phase === "lobby") phase = "countdown"; toggleQrPop(false); }
function toggleQrPop(on) {
  const pop = $("qrpop"); on = on === undefined ? pop.hidden : on;
  if (on && session) { renderQR($("qr2")); renderHostStatus(); }
  pop.hidden = !on;
}

function publish() {
  if (!session) return;
  const s = {
    phase, mode, names, scores, round: qi, timer: Math.max(0, Math.ceil(remaining)), total: GAME_SECONDS,
    answer: current ? { title: current.title, movie: current.movie, singer: current.singer, year: current.year } : null,
    last: lastResult,
  };
  const ac = new AbortController(); setTimeout(() => ac.abort(), 4000);   // never let a hung request pile up
  fetch(`/api/session/${session.id}/state?key=${session.tvKey}`, { method: "POST", body: JSON.stringify(s), signal: ac.signal }).catch(() => {});
}
// Phone -> TV: commands and "host connected" pushed over one long-lived SSE connection.
// EventSource reconnects by itself (sending Last-Event-ID so no command is lost); the watchdog
// covers the cases it doesn't (a silently dead connection, a permanent error, a tab that slept).
function closeStream() { if (es) { es.close(); es = null; } }
function connectStream() {
  if (!session) return;
  closeStream();
  esAt = Date.now();
  const src = (es = new EventSource(`/api/session/${session.id}/stream?key=${session.tvKey}&after=${lastCmd}`));
  src.addEventListener("hb", (e) => { esAt = Date.now(); applyHost(JSON.parse(e.data).hostConnected, []); });
  src.addEventListener("cmd", (e) => { esAt = Date.now(); applyHost(hostConnected, [JSON.parse(e.data)]); });
}
function watchStream() {
  if (!session) return;
  if (!es || es.readyState === 2 || Date.now() - esAt > 9000) connectStream();   // closed or silent: rebuild
}
window.addEventListener("online", watchStream);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { esAt = 0; watchStream(); publish(); } });
function applyHost(connected, cmds) {
  if (connected !== hostConnected) {
    hostConnected = connected; renderHostStatus();
    if (hostConnected) publish();                       // phone just joined: send it the current state
  }
  for (const c of cmds) { if (c.n <= lastCmd) continue; lastCmd = c.n; handleHostCmd(c); }
}
async function pollHost() {                              // fallback transport (no EventSource)
  if (!session) return;
  let r;
  try { r = await (await fetch(`/api/session/${session.id}/poll?key=${session.tvKey}&after=${lastCmd}`, { cache: "no-store" })).json(); } catch (e) { return; }
  if (r.cmds) applyHost(r.hostConnected, r.cmds);
}
function handleHostCmd(c) {
  if (c.cmd === "start") { if (phase === "lobby") runGame(); return; }
  if (c.cmd === "pause") { togglePause(); return; }
  if (c.round !== qi) return;                           // stale tap from an earlier tune - ignore
  if (c.cmd === "team1") mark(0); else if (c.cmd === "team2") mark(1);
  else if (c.cmd === "skip") mark(-1); else if (c.cmd === "replay") replay();
}

async function loadSongs() {
  try {
    DATA = await (await fetch("/api/songs", { cache: "no-store" })).json();
  } catch (e) {
    $("warn").hidden = false; $("warn").textContent = "Start the game with:  python3 server.py  (then open http://localhost:8080)"; return;
  }
  for (const m of ["easy", "advanced"]) {
    $("count-" + m).textContent = `${DATA.available[m].length} of ${DATA.songs[m].length} tunes ready`;
  }
  const none = !DATA.available.easy.length && !DATA.available.advanced.length;
  $("warn").hidden = !none;
  if (none) $("warn").textContent = "No audio yet — run:  python3 download.py";
}
loadSongs();   // start fetching the song list first; effects (WebGL etc.) can be slow to initialise
FX.init();
