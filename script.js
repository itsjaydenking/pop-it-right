// Simple kid-friendly click game logic for “Pop It Right!”

// Categories with emoji icons
const CATEGORIES = {
  fruits: {
    apple: "🍎",
    banana: "🍌",
    cherry: "🍒",
    grape: "🍇",
    orange: "🍊",
    strawberry: "🍓",
    watermelon: "🍉",
    pineapple: "🍍",
    lemon: "🍋",
    peach: "🍑",
  },
  animals: {
    bunny: "🐰",
    dog: "🐶",
    cat: "🐱",
    lion: "🦁",
    tiger: "🐯",
    panda: "🐼",
    monkey: "🐵",
    fox: "🦊",
    bear: "🐻",
    mouse: "🐭",
  },
  vehicles: {
    car: "🚗",
    taxi: "🚕",
    bus: "🚌",
    truck: "🚚",
    bike: "🚲",
    helicopter: "🚁",
    rocket: "🚀",
    ship: "🚢",
    airplane: "✈️",
    tractor: "🚜",
  },
};

// Utilities
const qs = (s, r = document) => r.querySelector(s);
const qsa = (s, r = document) => [...r.querySelectorAll(s)];
const rand = (min, max) => Math.random() * (max - min) + min;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Bubble class controls each floating bubble
class Bubble {
  constructor(game, name, emoji) {
    this.game = game;
    this.name = name;
    this.emoji = emoji;
    this.clicked = false;

    // Create DOM
    this.el = document.createElement("div");
    this.el.className = "bubble";
    this.el.setAttribute("role", "button");
    this.el.setAttribute("aria-label", name);
    const span = document.createElement("span");
    span.className = "emoji";
    span.textContent = emoji;
    this.el.appendChild(span);

    // Random position/animation
    const pf = this.game.playfield;
    const pw = pf.clientWidth;
    const left = rand(12, Math.max(60, pw - 96));
    this.el.style.left = `${left}px`;
    this.el.style.setProperty("--rise", `${rand(6.5, 9)}s`);
    this.el.style.setProperty("--sway", `${rand(3.2, 4.6)}s`);
    this.el.style.setProperty("--dx", `${rand(24, 64)}px`);

    // Click handler
    this.onClick = (e) => {
      e.stopPropagation();
      if (this.clicked) return;
      this.game.handleClick(this);
    };
    this.el.addEventListener("click", this.onClick);

    // Detect when it floats off the top (miss)
    this.onAnimEnd = (e) => {
      if (e.animationName === "floatUp") {
        this.game.handleMiss(this);
        this.destroy();
      }
    };
    this.el.addEventListener("animationend", this.onAnimEnd);

    pf.appendChild(this.el);
  }

  // Pop bubble; if correct, drop a reward icon
  pop(isCorrect) {
    this.clicked = true;
    this.el.classList.add("popped");
    if (isCorrect) this.dropReward();
    // remove after pop animation
    this.el.addEventListener("animationend", () => this.destroy(), {
      once: true,
    });
  }

  dropReward() {
    const reward = document.createElement("div");
    reward.className = "reward";
    reward.textContent = this.emoji;

    // Position reward where the bubble currently is (visual position)
    const pfRect = this.game.playfield.getBoundingClientRect();
    const bRect = this.el.getBoundingClientRect();
    reward.style.left = `${bRect.left - pfRect.left + 22}px`;
    reward.style.top = `${bRect.top - pfRect.top + 12}px`;

    this.game.playfield.appendChild(reward);
    reward.addEventListener("animationend", () => reward.remove(), {
      once: true,
    });
  }

  destroy() {
    this.el.removeEventListener("click", this.onClick);
    this.el.removeEventListener("animationend", this.onAnimEnd);
    this.el.remove();
  }
}

// Main game controller
class Game {
  constructor() {
    // DOM
    this.playfield = qs("#playfield");
    this.timeBar = qs("#time-bar");
    this.popSfx = qs("#sfx-pop");
    this.scoreEl = qs("#score");
    this.accEl = qs("#accuracy");
    this.targetEmojiEl = qs("#target-emoji");
    this.targetWordEl = qs("#target-word");

    // Screens
    this.screens = {
      start: qs("#start-screen"),
      game: qs("#game-screen"),
      results: qs("#results-screen"),
    };

    // Settings
    this.categoryId = "fruits";
    this.mode = "single"; // 'single' | 'rotate'
    this.roundSeconds = 30;

    // Round state
    this.target = null; // key (e.g., 'apple')
    this.targetEmoji = null;
    this.roundActive = false;
    this.spawnTimer = null;
    this.rotateTimer = null;
    this.endAt = 0;
    this.rafId = null;

    // Score
    this.scoreboard = {
      correctClicks: 0,
      wrongClicks: 0,
      missedTargets: 0,
    };

    // Sound
    this.soundOn = true;
    this.bindUI();
    this.updateHUD();
  }

  bindUI() {
    // Start
    const startBtn = qs("#btn-start");
    startBtn.addEventListener("click", () => {
      // Read settings from start screen
      const cat = qs('input[name="category"]:checked')?.value || "fruits";
      const mode = qs('input[name="mode"]:checked')?.value || "single";
      const len = parseInt(
        qs('input[name="length"]:checked')?.value || "30",
        10
      );
      this.categoryId = cat;
      this.mode = mode;
      this.roundSeconds = len;
      this.startRound();
    });
    startBtn.addEventListener("keyup", (e) => {
      if (e.key === "Enter" || e.key === " ") startBtn.click();
    });

    // Sound toggle
    const soundBtn = qs("#btn-sound");
    soundBtn.addEventListener("click", () => {
      this.soundOn = !this.soundOn;
      soundBtn.textContent = this.soundOn ? "🔊" : "🔇";
      soundBtn.setAttribute("aria-pressed", String(this.soundOn));
    });

    // Results actions
    qs("#btn-next-round").addEventListener("click", () => this.startRound());
    qs("#btn-change-settings").addEventListener("click", () =>
      this.gotoScreen("start")
    );
    qs("#btn-exit").addEventListener("click", () => {
      this.gotoScreen("start");
      this.resetHUD();
    });
  }

  gotoScreen(name) {
    for (const key of Object.keys(this.screens)) {
      this.screens[key].classList.toggle("hidden", key !== name);
    }
  }

  startRound() {
    // Reset state
    this.clearTimers();
    this.clearPlayfield();
    this.scoreboard.correctClicks = 0;
    this.scoreboard.wrongClicks = 0;
    this.scoreboard.missedTargets = 0;
    this.roundActive = true;
    this.setRandomTarget();

    // Show game screen
    this.gotoScreen("game");

    // Timer
    this.endAt = performance.now() + this.roundSeconds * 1000;
    const tick = () => {
      const left = Math.max(0, this.endAt - performance.now());
      const pct = left / (this.roundSeconds * 1000);
      this.updateTimeBar(pct);
      if (left <= 0) {
        cancelAnimationFrame(this.rafId);
        this.endRound();
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);

    // Spawn bubbles
    const spawnRateMs = 400; // base spawn rate
    this.spawnTimer = setInterval(() => this.spawnBubble(), spawnRateMs);

    // Target rotation (Level 2)
    if (this.mode === "rotate") {
      this.rotateTimer = setInterval(() => {
        this.setRandomTarget();
        flashHUD("good");
      }, 8000);
    }

    this.updateHUD();
  }

  endRound() {
    this.roundActive = false;
    this.clearTimers();

    // Tidy remaining bubbles
    this.clearPlayfield();

    // Compute results
    const score = this.scoreboard.correctClicks * 10;
    const total = this.scoreboard.correctClicks + this.scoreboard.wrongClicks;
    const accuracy =
      total > 0
        ? Math.round((this.scoreboard.correctClicks / total) * 100)
        : 100;

    // High score
    const key = "pir-highscore";
    const prev = Number(localStorage.getItem(key) || 0);
    const high = Math.max(prev, score);
    localStorage.setItem(key, String(high));

    // Fill results UI
    qs("#r-correct").textContent = this.scoreboard.correctClicks;
    qs("#r-wrong").textContent = this.scoreboard.wrongClicks;
    qs("#r-missed").textContent = this.scoreboard.missedTargets;
    qs("#r-accuracy").textContent = `${accuracy}%`;
    qs("#r-highscore").textContent = high;

    this.gotoScreen("results");
  }

  clearTimers() {
    if (this.spawnTimer) clearInterval(this.spawnTimer);
    if (this.rotateTimer) clearInterval(this.rotateTimer);
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.spawnTimer = this.rotateTimer = this.rafId = null;
  }

  clearPlayfield() {
    qsa(".bubble", this.playfield).forEach((n) => n.remove());
    qsa(".reward", this.playfield).forEach((n) => n.remove());
  }

  updateTimeBar(pct) {
    if (this.timeBar)
      this.timeBar.style.width = `${Math.max(0, Math.min(1, pct)) * 100}%`;
  }

  // Choose a new random target from the current category
  setRandomTarget() {
    const cat = CATEGORIES[this.categoryId];
    const keys = Object.keys(cat);
    const name = pick(keys);
    this.target = name;
    this.targetEmoji = cat[name];
    // HUD target
    if (this.targetEmojiEl) this.targetEmojiEl.textContent = this.targetEmoji;
    if (this.targetWordEl) this.targetWordEl.textContent = name;
  }

  // Spawn a bubble with a random icon from current category
  spawnBubble() {
    if (!this.roundActive) return;
    const cat = CATEGORIES[this.categoryId];
    const keys = Object.keys(cat);
    const name = pick(keys);
    const emoji = cat[name];
    new Bubble(this, name, emoji);
  }

  handleClick(bubble) {
    if (!this.roundActive) return;
    const isCorrect = bubble.name === this.target;
    bubble.pop(isCorrect);

    if (isCorrect) {
      this.scoreboard.correctClicks++;
      flashHUD("good");
      this.playPop();
    } else {
      this.scoreboard.wrongClicks++;
      flashHUD("bad");
    }
    this.updateHUD();
  }

  handleMiss(bubble) {
    if (!this.roundActive) return;
    // Count as missed only if it matched the current target when it escaped
    if (bubble.name === this.target && !bubble.clicked) {
      this.scoreboard.missedTargets++;
      flashHUD("miss");
      this.updateHUD();
    }
  }

  updateHUD() {
    const score = this.scoreboard.correctClicks * 10;
    const total = this.scoreboard.correctClicks + this.scoreboard.wrongClicks;
    const accuracy =
      total > 0
        ? Math.round((this.scoreboard.correctClicks / total) * 100)
        : 100;

    if (this.scoreEl) this.scoreEl.textContent = score;
    if (this.accEl) this.accEl.textContent = `${accuracy}%`;
  }

  resetHUD() {
    this.target = null;
    this.targetEmoji = null;
    if (this.scoreEl) this.scoreEl.textContent = "0";
    if (this.accEl) this.accEl.textContent = "100%";
    if (this.targetEmojiEl) this.targetEmojiEl.textContent = "❔";
    if (this.targetWordEl) this.targetWordEl.textContent = "—";
    this.updateTimeBar(1);
  }

  playPop() {
    if (!this.soundOn) return;

    // If an <audio> source exists, use it; else tiny synth beep
    if (this.popSfx && this.popSfx.querySelector("source")) {
      try {
        this.popSfx.currentTime = 0;
        this.popSfx.play();
      } catch {}
      return;
    }

    // WebAudio fallback: short blip
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(880, ctx.currentTime);
      g.gain.setValueAtTime(0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.14);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.14);
    } catch {}
  }
}

// Tiny HUD flash utility
function flashHUD(type) {
  const bar = qs(".time-bar");
  if (!bar) return;
  const color =
    type === "good"
      ? "rgba(34,197,94,0.8)"
      : type === "miss"
      ? "rgba(245,158,11,0.9)"
      : "rgba(239,68,68,0.85)";
  bar.style.boxShadow = `0 0 0 3px ${color}`;
  setTimeout(() => (bar.style.boxShadow = "none"), 180);
}

// Init
window.addEventListener("DOMContentLoaded", () => {
  const game = new Game();
});
