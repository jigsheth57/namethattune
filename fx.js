/*!
 * Visual effects layer: GSAP (motion), Lenis (smooth scrolling) and vanilla ports of React Bits effects
 * (https://reactbits.dev — MIT + Commons Clause, by David Haz): Aurora, SplitText, CountUp, ClickSpark, SpotlightCard.
 * Everything degrades gracefully: if a library fails to load, the game still works, just without the extras.
 * Respects prefers-reduced-motion.
 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const noop = () => {};
  const FX = { init: noop, screen: noop, scoreUp: noop, countIn: noop, answerIn: noop, pause: noop, finale: noop, spark: noop, tick: noop, stage: noop };
  window.FX = FX;
  if (!window.gsap) return;                                   // libs missing -> plain game
  const g = window.gsap;
  if (window.SplitText) g.registerPlugin(window.SplitText);
  const REDUCE = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const GOLD = ["#ffcf40", "#ff9f1c", "#ff2e88", "#fff3d6", "#14d3c0"];
  g.defaults({ overwrite: "auto" });

  // ---------- SplitText effects (presets from the React Bits SplitText component) ----------
  const waveEase = (t) => 1 - Math.cos(t * Math.PI * 1.5) * Math.pow(1 - t, 1.2);
  function effect(name, em) {
    switch (name) {
      case "blur": return { from: { opacity: 0, filter: `blur(${Math.round(em * 1.4) / 10}px)` }, to: { opacity: 1, filter: "blur(0px)" }, ease: "power2.out" };
      case "flip": { const s = { transformPerspective: em * 6, transformOrigin: "50% 100%" }; return { from: { ...s, opacity: 0, rotationX: -90 }, to: { ...s, opacity: 1, rotationX: 0 }, ease: "power3.out" }; }
      case "pop": return { from: { opacity: 0, scale: 0 }, to: { opacity: 1, scale: 1 }, ease: "back.out(1.6)" };
      case "wave": return { from: { opacity: 0, y: em * 0.45 }, to: { opacity: 1, y: 0 }, ease: waveEase };
      default: return { from: { opacity: 0, y: 40 }, to: { opacity: 1, y: 0 }, ease: "power3.out" };   // rise
    }
  }
  const splits = new WeakMap();
  function splitReveal(el, name, o) {
    if (!el) return null;
    o = Object.assign({ duration: 1, stagger: 0.035, delay: 0 }, o);
    if (REDUCE || !window.SplitText) { g.set(el, { opacity: 1 }); return null; }
    splits.get(el)?.revert();
    const sp = window.SplitText.create(el, { type: "chars,words", charsClass: "char", wordsClass: "word" });
    el.classList.add("split");
    splits.set(el, sp);
    const em = parseFloat(getComputedStyle(el).fontSize) || 16, fx = effect(name, em);
    return g.fromTo(sp.chars, { ...fx.from, willChange: "transform, opacity" },
      { ...fx.to, duration: o.duration, ease: fx.ease, stagger: o.stagger, delay: o.delay, clearProps: "willChange" });
  }

  // ---------- CountUp (GSAP tween of a number) ----------
  function countTo(el, from, to, dur) {
    if (!el) return;
    if (REDUCE || from === to) { el.textContent = to; return; }
    const o = { v: from };
    g.to(o, { v: to, duration: dur ?? 0.6, ease: "power2.out", snap: { v: 1 }, onUpdate: () => (el.textContent = o.v), onComplete: () => (el.textContent = to) });
  }

  // ---------- ClickSpark / confetti (canvas, star + dot + streak shapes, gravity) ----------
  let canvas, c2d, bursts = [], sparkRaf = 0;
  const GRAVITY = 520;
  function starPath(x, y, r, rot) {
    const pinch = r * 0.16;
    c2d.beginPath(); c2d.moveTo(x + Math.cos(rot) * r, y + Math.sin(rot) * r);
    for (let i = 1; i <= 4; i++) {
      const a = rot + (i * Math.PI) / 2, mid = a - Math.PI / 4;
      c2d.quadraticCurveTo(x + Math.cos(mid) * pinch, y + Math.sin(mid) * pinch, x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    c2d.closePath();
  }
  function sizeCanvas() { if (!canvas) return; canvas.width = innerWidth; canvas.height = innerHeight; }
  function spark(x, y, opts) {
    if (REDUCE || !canvas) return;
    const o = Object.assign({ count: 18, radius: 150, size: 16, life: 0.9, colors: GOLD, gravity: 1 }, opts);
    const sparks = Array.from({ length: o.count }, (_, i) => ({
      a: (i / o.count) * Math.PI * 2 + Math.random() * 0.4, reach: 0.55 + Math.random() * 0.6, shape: ["star", "dot", "line"][i % 3],
      color: o.colors[(Math.random() * o.colors.length) | 0], rot: Math.random() * Math.PI, size: o.size * (0.6 + Math.random() * 0.7),
    }));
    bursts.push({ x, y, t0: performance.now(), o, sparks });
    if (bursts.length > 40) bursts.shift();
    if (!sparkRaf) sparkRaf = requestAnimationFrame(drawSparks);
  }
  function drawSparks(now) {
    sparkRaf = 0; c2d.clearRect(0, 0, canvas.width, canvas.height);
    bursts = bursts.filter((b) => (now - b.t0) / 1000 < b.o.life);
    for (const b of bursts) {
      const s = (now - b.t0) / 1000, p = s / b.o.life, e = 1 - Math.pow(1 - p, 3), fade = 1 - p * p;
      for (const k of b.sparks) {
        const d = b.o.radius * k.reach * e, x = b.x + Math.cos(k.a) * d, y = b.y + Math.sin(k.a) * d + 0.5 * GRAVITY * b.o.gravity * s * s * 0.25;
        c2d.globalAlpha = Math.max(0, fade); c2d.fillStyle = c2d.strokeStyle = k.color;
        if (k.shape === "star") { starPath(x, y, k.size * (1 - p * 0.5), k.rot + p * 3); c2d.fill(); }
        else if (k.shape === "dot") { c2d.beginPath(); c2d.arc(x, y, k.size * 0.3 * (1 - p * 0.4), 0, 7); c2d.fill(); }
        else { c2d.lineWidth = 3; c2d.beginPath(); c2d.moveTo(x, y); c2d.lineTo(x + Math.cos(k.a) * k.size * (1 - p), y + Math.sin(k.a) * k.size * (1 - p)); c2d.stroke(); }
      }
    }
    c2d.globalAlpha = 1;
    if (bursts.length) sparkRaf = requestAnimationFrame(drawSparks);
    else c2d.clearRect(0, 0, canvas.width, canvas.height);
  }
  const center = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  // ---------- Spotlight (pointer-following glow on cards; from React Bits SpotlightCard) ----------
  function spotlight(el, color) {
    el.classList.add("spot");
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", e.clientX - r.left + "px"); el.style.setProperty("--my", e.clientY - r.top + "px"); el.style.setProperty("--spot", "1");
    });
    el.addEventListener("pointerleave", () => el.style.setProperty("--spot", "0"));
    if (color) el.style.setProperty("--spot-color", color);
  }

  // ---------- Lenis: smooth scrolling on screens that overflow (small windows) ----------
  let lenis = null;
  function lenisFor(screen) {
    lenis?.destroy(); lenis = null;
    const inner = screen && screen.querySelector(":scope > .inner");
    if (!window.Lenis || !inner) return;
    lenis = new window.Lenis({ wrapper: screen, content: inner, autoRaf: false, lerp: 0.09, smoothWheel: true });
  }
  function wrapScreens() {            // give long screens a scrollable inner container
    for (const id of ["menu", "lobby", "over"]) {
      const s = $(id); if (!s || s.querySelector(":scope > .inner")) continue;
      const inner = document.createElement("div"); inner.className = "inner";
      [...s.children].filter((c) => !c.classList.contains("mandala")).forEach((c) => inner.appendChild(c));
      s.appendChild(inner); s.classList.add("scrolls");
    }
  }

  // ---------- screen transitions ----------
  const INTROS = {
    menu(s) {
      splitReveal($("title-main"), "rise", { duration: 1.1, stagger: 0.04 });
      g.from(s.querySelectorAll(".title .small, .tagline, .teams-setup, .hint"), { opacity: 0, y: 24, duration: 0.7, stagger: 0.12, delay: 0.25, ease: "power3.out", clearProps: "transform,opacity" });
      g.from(s.querySelectorAll(".mode"), { opacity: 0, y: 60, scale: 0.9, duration: 0.8, stagger: 0.15, delay: 0.5, ease: "back.out(1.5)", clearProps: "transform,opacity" });
    },
    lobby(s) {
      splitReveal(s.querySelector(".lobby-title"), "blur", { duration: 0.9, stagger: 0.03 });
      g.from(s.querySelector(".qr-card"), { scale: 0.6, opacity: 0, rotation: -8, duration: 0.9, delay: 0.2, ease: "back.out(1.7)", clearProps: "transform,opacity" });
      g.from(s.querySelectorAll(".steps li, .host-status, .lobby-url, .lobby-mode"), { opacity: 0, x: 40, duration: 0.6, stagger: 0.12, delay: 0.4, ease: "power3.out", clearProps: "transform,opacity" });
      g.from(s.querySelectorAll(".over-buttons .btn"), { opacity: 0, y: 30, duration: 0.5, stagger: 0.1, delay: 0.8, clearProps: "transform,opacity" });
    },
    game(s) {
      g.from(s.querySelectorAll(".topbar > *"), { opacity: 0, y: -40, duration: 0.6, stagger: 0.1, ease: "power3.out", clearProps: "transform,opacity" });
      g.from(s.querySelectorAll(".scoreboard .team"), { opacity: 0, x: (i) => (i ? 120 : -120), duration: 0.8, ease: "power3.out", clearProps: "transform,opacity" });
      g.from(s.querySelectorAll(".controls .btn"), { opacity: 0, y: 60, duration: 0.6, stagger: 0.07, delay: 0.2, ease: "back.out(1.4)", clearProps: "transform,opacity" });
    },
    over(s) {
      splitReveal(s.querySelector(".over-title"), "pop", { duration: 0.8, stagger: 0.05 });
      g.from(s.querySelectorAll(".final .team"), { opacity: 0, y: 80, scale: 0.85, duration: 0.8, stagger: 0.2, delay: 0.3, ease: "back.out(1.5)", clearProps: "transform,opacity" });
      g.from("#winner", { opacity: 0, scale: 0.4, duration: 0.9, delay: 1.2, ease: "elastic.out(1,0.5)", clearProps: "transform,opacity" });
      g.from(s.querySelectorAll(".over-buttons .btn"), { opacity: 0, y: 30, duration: 0.5, stagger: 0.1, delay: 1.5, clearProps: "transform,opacity" });
    },
  };
  FX.screen = function (id) {
    const s = $(id); if (!s) return;
    lenisFor(s.classList.contains("scrolls") ? s : null);
    if (FX.aurora) FX.aurora.set({ opacity: id === "game" ? 0.45 : 0.9 });
    if (REDUCE) return;
    g.killTweensOf(s.querySelectorAll("*"));
    (INTROS[id] || noop)(s);
  };

  // ---------- gameplay hooks ----------
  FX.scoreUp = function (team, from, to) {
    const el = $("s" + (team + 1)), card = $("team" + (team + 1));
    countTo(el, from, to, 0.5);
    if (!REDUCE) {
      g.fromTo(card, { scale: 1 }, { scale: 1.1, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out", clearProps: "transform" });
      g.fromTo(el, { color: "#ffcf40" }, { color: "#ffffff", duration: 0.9, clearProps: "color" });
    }
    const [x, y] = center(card); spark(x, y, { count: 22, radius: 190, size: 20 });
  };
  FX.countIn = function (el, last) {                         // 3 · 2 · 1 · GO
    if (REDUCE) return;
    el.style.animation = "none";
    g.fromTo(el, { scale: 2.4, opacity: 0, rotation: -6 }, { scale: 1, opacity: 1, rotation: 0, duration: 0.55, ease: "back.out(2)" });
    g.to(el, { scale: 0.85, opacity: 0.0, duration: 0.3, delay: 0.62, ease: "power2.in" });
    if (last) { const [x, y] = [innerWidth / 2, innerHeight / 2]; spark(x, y, { count: 36, radius: 420, size: 28 }); }
  };
  FX.answerIn = function (el) {
    if (REDUCE) return;
    g.fromTo(el, { y: 40, scale: 0.88, rotation: -2, opacity: 0 }, { y: 0, scale: 1, rotation: 0, opacity: 1, duration: 0.45, ease: "back.out(1.6)", clearProps: "transform,opacity" });
    g.from(el.querySelectorAll(".a-row"), { opacity: 0, x: -30, duration: 0.35, stagger: 0.08, delay: 0.12, ease: "power2.out", clearProps: "transform,opacity" });
  };
  FX.pause = function (el, on) {
    if (REDUCE || !on) return;
    g.fromTo(el, { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(1.7)", clearProps: "transform,opacity" });
  };
  FX.tick = function (el) {                                  // once per second
    if (REDUCE) return;
    g.fromTo(el, { scale: 1.08 }, { scale: 1, duration: 0.35, ease: "power2.out", clearProps: "transform" });
  };
  FX.stage = function (el) {
    if (REDUCE) return;
    g.fromTo(el, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out", clearProps: "transform,opacity" });
  };
  FX.finale = function (s1, s2) {                            // game-over: count scores up + confetti
    countTo($("fs1"), 0, s1, 1.2); countTo($("fs2"), 0, s2, 1.2);
    if (REDUCE) return;
    const win = s1 === s2 ? null : s1 > s2 ? "#over .final .t1" : "#over .final .t2";
    let n = 0;
    const burst = () => {
      const x = innerWidth * (0.15 + Math.random() * 0.7), y = innerHeight * (0.15 + Math.random() * 0.4);
      spark(x, y, { count: 30, radius: 260, size: 24, life: 1.4, gravity: 3 });
      if (++n < 9) g.delayedCall(0.28, burst);
    };
    g.delayedCall(1.0, burst);
    if (win) g.fromTo(win, { boxShadow: "0 0 0 rgba(255,207,64,0)" }, { boxShadow: "0 0 7vw rgba(255,207,64,.9)", duration: 0.8, delay: 1.2, yoyo: true, repeat: 3, clearProps: "boxShadow" });
  };
  FX.spark = spark;
  FX.center = center;

  // ---------- init ----------
  FX.init = function () {
    // aurora backdrop
    const host = $("aurora");
    if (host && window.createAurora) {
      FX.aurora = window.createAurora(host, { colorStops: ["#ff9f1c", "#ff2e88", "#ffcf40", "#ff6b1a"], amplitude: 1.15, blend: 0.6, speed: 0.7,
        height: 0.42, glow: 0.7, brightness: 0.95, layers: 2, direction: "bottom", opacity: 0.9, dpr: 1.25 });
      if (!FX.aurora) host.remove();
    }
    // spark canvas
    canvas = $("sparks"); if (canvas) { c2d = canvas.getContext("2d"); sizeCanvas(); addEventListener("resize", sizeCanvas); }
    // click sparks anywhere (like ClickSpark)
    addEventListener("pointerdown", (e) => spark(e.clientX, e.clientY, { count: 10, radius: 70, size: 12, life: 0.55 }));
    // spotlight on mode cards + title shimmer
    document.querySelectorAll(".mode").forEach((m) => spotlight(m, m.dataset.mode === "advanced" ? "rgba(255,46,136,.55)" : "rgba(255,207,64,.5)"));
    document.querySelectorAll(".btn").forEach((b) => {
      b.addEventListener("pointerenter", () => !REDUCE && g.to(b, { y: -4, duration: 0.2, ease: "power2.out" }));
      b.addEventListener("pointerleave", () => !REDUCE && g.to(b, { y: 0, duration: 0.3, ease: "power2.out" }));
    });
    if (!REDUCE) {
      g.to(".title .big", { "--shift": "45%", duration: 3, yoyo: true, repeat: -1, ease: "sine.inOut" });  // shimmer
    }
    wrapScreens();
    g.ticker.add((t) => lenis && lenis.raf(t * 1000));        // GSAP's ticker drives Lenis (single frame driver)
    g.ticker.lagSmoothing(0);
    FX.screen("menu");
  };
})();
