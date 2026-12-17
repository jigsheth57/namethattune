"use strict";
// ---------------- config ----------------
const GAME_SECONDS = 120;                         // game timer
const CLIP_SECONDS = { easy: 10, advanced: 3 };  // how much of each tune is played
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
  current = song; clipInfo = null;
  $("stage-text").textContent = "🎧 Loading…";
  $("round-badge").textContent = `Tune #${qi}`;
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
  a.hidden = false; clearTimeout(answerHide);
  if (ms) answerHide = setTimeout(() => { a.hidden = true; setHost(false); }, ms);
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------------- game flow ----------------
const show = (id) => { document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id)); };
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

async function beginGame(m) {
  if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination); }
  await ctx.resume();
  mode = m;
  const ids = new Set(DATA.available[mode]);
  queue = shuffle(DATA.songs[mode].filter((s) => ids.has(s.id))); qi = 0;
  if (!queue.length) { $("warn").hidden = false; return; }
  names = [$("name1").value.trim() || "Team 1", $("name2").value.trim() || "Team 2"];
  scores = [0, 0]; remaining = GAME_SECONDS; paused = false; running = false; current = null; clipInfo = null;
  $("tn1").textContent = names[0]; $("tn2").textContent = names[1]; $("bn1").textContent = names[0]; $("bn2").textContent = names[1];
  $("mode-badge").textContent = mode === "easy" ? "🎵 EASY · 10 sec" : "🔥 ADVANCED · 3 sec";
  $("round-badge").textContent = ""; $("answer").hidden = true; $("stage-text").textContent = "Get ready…";
  setHost(false); renderScores(); renderTimer(); show("game");
  loadBuffer(queue[0]).catch(() => {});

  const dur = startFanfare();                         // starting sound
  const cd = $("countdown");
  for (const n of ["3", "2", "1", "GO!"]) {
    cd.textContent = n; cd.hidden = false; cd.style.animation = "none"; void cd.offsetWidth; cd.style.animation = "";
    if (n !== "GO!") beep(660, 0.15); else beep(1320, 0.5);
    await sleep(n === "GO!" ? 700 : Math.max(700, dur * 1000 / 4));
  }
  cd.hidden = true;
  running = true; lastTick = performance.now();
  timerHandle = setInterval(tick, 100);
  playTune();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tick() {
  const now = performance.now();
  if (!paused) remaining -= (now - lastTick) / 1000;
  lastTick = now;
  if (remaining <= 0) { remaining = 0; renderTimer(); endGame(); return; }
  renderTimer();
  const sec = Math.ceil(remaining);
  if (sec <= 10 && sec !== lastShownSecond && !paused) beep(sec <= 3 ? 1100 : 800, 0.08);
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
  setHost(false);
  if (team >= 0) {
    scores[team]++; renderScores(); cheer();
    const el = $("team" + (team + 1)); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 600);
    showAnswer(song, `✅ ${esc(names[team])} got it!`);
  } else { buzz(); showAnswer(song, "⏭ Skipped — it was:"); }
  playTune();
}
let hostShown = false;
function setHost(on) {
  hostShown = on;
  $("btnHost").innerHTML = on ? "🙈 Hide <small>[H]</small>" : "👁 Answer <small>[H]</small>";
}
function toggleHost() {
  if (!running || !current) return;
  if (hostShown) { clearTimeout(answerHide); $("answer").hidden = true; setHost(false); }
  else { showAnswer(current, "👁 HOST ONLY", 5000); setHost(true); }   // auto-hides after 5s
}
function togglePause() {
  if (!running) return;
  paused = !paused; $("pause").hidden = !paused;
  paused ? ctx.suspend() : ctx.resume();
}
function endGame() {
  if (!running) return;
  running = false; clearInterval(timerHandle); stopClip(); current = null; gong();
  clearTimeout(answerHide); $("answer").hidden = true; setHost(false);
  $("pause").hidden = true;
  $("fn1").textContent = names[0]; $("fn2").textContent = names[1]; $("fs1").textContent = scores[0]; $("fs2").textContent = scores[1];
  $("winner").textContent = scores[0] === scores[1] ? "🤝 It's a tie! Sudden death?" : `🏆 ${names[scores[0] > scores[1] ? 0 : 1]} wins!`;
  show("over");
}

// ---------------- wiring ----------------
$("btn1").onclick = () => mark(0); $("btn2").onclick = () => mark(1);
$("btnSkip").onclick = () => mark(-1); $("btnReplay").onclick = replay; $("btnHost").onclick = toggleHost;
$("again").onclick = () => beginGame(mode);
$("home").onclick = () => { show("menu"); loadSongs(); };
document.querySelectorAll(".mode").forEach((b) => (b.onclick = () => beginGame(b.dataset.mode)));
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  const k = e.key.toLowerCase();
  if (k === "1") mark(0); else if (k === "2") mark(1); else if (k === "s") mark(-1);
  else if (k === "r") replay(); else if (k === "h") toggleHost();
  else if (k === " ") { e.preventDefault(); togglePause(); }
});

async function loadSongs() {
  try {
    DATA = await (await fetch("/api/songs", { cache: "no-store" })).json();
  } catch (e) {
    $("warn").hidden = false; $("warn").textContent = "Start the game with:  python3 serve.py  (then open http://localhost:8000)"; return;
  }
  for (const m of ["easy", "advanced"]) {
    $("count-" + m).textContent = `${DATA.available[m].length} of ${DATA.songs[m].length} tunes ready`;
  }
  const none = !DATA.available.easy.length && !DATA.available.advanced.length;
  $("warn").hidden = !none;
  if (none) $("warn").textContent = "No audio yet — run:  python3 download.py";
}
loadSongs();
