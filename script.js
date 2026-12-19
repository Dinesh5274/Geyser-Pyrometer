/* =========================================================
   Geyser Pyrometer — 2D Volcanic Platformer
   Controls:
     - Move: Left / Right Arrows or A / D (or touch buttons)
     - Jump: Up Arrow / W / Space (or touch JUMP)
     - Measure Geyser Temperature: E (or touch E)
     - Restart: R (or Restart button)
   ========================================================= */

// ---------- 1. Canvas & DOM References ----------
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("scoreValue");
const bestEl = document.getElementById("bestValue");
const timerEl = document.getElementById("timerValue");
const pyroWidget = document.getElementById("pyrometerWidget");
const pyroReadingEl = document.getElementById("pyroReading");
const progressTextEl = document.getElementById("progressText");
const progressFillEl = document.getElementById("progressFill");

const soundToggleBtn = document.getElementById("soundToggle");
const hudRestartBtn = document.getElementById("hudRestartBtn");

const startOverlay = document.getElementById("startOverlay");
const startBtn = document.getElementById("startBtn");

const endOverlay = document.getElementById("endOverlay");
const endCard = document.getElementById("endCard");
const endBadge = document.getElementById("endBadge");
const endTitle = document.getElementById("endTitle");
const endMessage = document.getElementById("endMessage");
const finalScoreEl = document.getElementById("finalScore");
const finalTimeEl = document.getElementById("finalTime");
const finalGeysersEl = document.getElementById("finalGeysers");
const restartBtn = document.getElementById("restartBtn");

const touchLeftBtn = document.getElementById("touchLeft");
const touchRightBtn = document.getElementById("touchRight");
const touchJumpBtn = document.getElementById("touchJump");
const touchMeasureBtn = document.getElementById("touchMeasure");

// ---------- 2. Game Constants ----------
const WORLD_WIDTH = canvas.width;   // 960
const WORLD_HEIGHT = canvas.height; // 540
const GRAVITY = 1500;               // Pixels per second squared
const MOVE_SPEED = 270;             // Horizontal speed (px/s)
const JUMP_FORCE = -590;            // Upward velocity on jump (px/s)
const COYOTE_TIME = 0.09;           // Grace time (s) after leaving a ledge
const MEASURE_RANGE = 82;           // Distance to measure a geyser with E

// ---------- 3. Sound Synthesizer (Web Audio API) ----------
let audioCtx = null;
let soundEnabled = true;

function playTone(freq, duration, type = "sine", volume = 0.12, slideTo = null) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      audioCtx = new AudioContextClass();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + duration);
    }
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch (_) {
    // Ignore audio errors on restricted browsers
  }
}

const sfx = {
  jump: () => playTone(290, 0.14, "triangle", 0.11, 560),
  scan: () => playTone(640, 0.09, "sine", 0.08, 920),
  measure: () => {
    playTone(523.25, 0.12, "triangle", 0.12, 659.25);
    setTimeout(() => playTone(783.99, 0.18, "triangle", 0.12, 1046.5), 90);
  },
  crystal: () => playTone(880, 0.11, "sine", 0.09, 1320),
  lava: () => playTone(190, 0.35, "sawtooth", 0.14, 55),
  victory: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((note, idx) => {
      setTimeout(() => playTone(note, 0.22, "triangle", 0.12), idx * 95);
    });
  },
};

soundToggleBtn.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  soundToggleBtn.textContent = soundEnabled ? "🔊" : "🔇";
  soundToggleBtn.setAttribute(
    "aria-label",
    soundEnabled ? "Mute sound effects" : "Unmute sound effects"
  );
  soundToggleBtn.blur();
});

hudRestartBtn.addEventListener("click", () => resetGame(true));

// ---------- 4. Persistent Best Score & Formatting ----------
function loadBestScore() {
  try {
    return Number(localStorage.getItem("geyser_pyrometer_best") || 0);
  } catch (_) {
    return 0;
  }
}

function saveBestScore(value) {
  try {
    localStorage.setItem("geyser_pyrometer_best", String(value));
  } catch (_) {
    // Ignore storage errors
  }
}

function formatTime(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// ---------- 5. Level Design Data ----------
const PLATFORMS = [
  // Bottom cliff sections separated by lava pits
  { x: 0, y: 465, w: 220, h: 75, kind: "ground" },
  { x: 330, y: 465, w: 190, h: 75, kind: "ground" },
  { x: 625, y: 465, w: 335, h: 75, kind: "ground" },

  // Elevated volcanic ledges (all vertical steps <= 80px)
  { x: 130, y: 385, w: 160, h: 22, kind: "ledge" },
  { x: 360, y: 310, w: 190, h: 22, kind: "ledge" },
  { x: 790, y: 385, w: 145, h: 22, kind: "ledge" },
  { x: 615, y: 305, w: 140, h: 22, kind: "ledge" },
  { x: 740, y: 225, w: 200, h: 24, kind: "ledge" },
];

// Molten lava hazards (2 canyon pits + 1 surface magma pool)
const LAVA_POOLS = [
  { x: 220, y: 492, w: 110, h: 48 },
  { x: 520, y: 492, w: 105, h: 48 },
  { x: 735, y: 452, w: 85, h: 16 },
];

// Three distinct geysers with different Celsius temperatures
const GEYSER_BLUEPRINT = [
  {
    id: 0,
    name: "Azure Vent",
    tempC: 142,
    points: 100,
    x: 425,
    y: 465,
    color: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.45)",
    steamColor: "rgba(186, 230, 253, 0.78)",
  },
  {
    id: 1,
    name: "Amber Fumarole",
    tempC: 268,
    points: 200,
    x: 455,
    y: 310,
    color: "#fbbf24",
    glow: "rgba(251, 191, 36, 0.48)",
    steamColor: "rgba(254, 240, 138, 0.78)",
  },
  {
    id: 2,
    name: "Crimson Caldera",
    tempC: 415,
    points: 300,
    x: 855,
    y: 225,
    color: "#fb7185",
    glow: "rgba(251, 113, 133, 0.52)",
    steamColor: "rgba(254, 205, 211, 0.82)",
  },
];

// Bonus thermal crystals along platform routes
const CRYSTAL_BLUEPRINT = [
  { x: 210, y: 350 },
  { x: 685, y: 270 },
  { x: 865, y: 350 },
  { x: 685, y: 430 },
];

// Twinkling sky stars
const STARS = Array.from({ length: 44 }, (_, i) => ({
  x: ((i * 197) % 940) + 10,
  y: ((i * 89) % 210) + 14,
  r: (i % 3) * 0.7 + 0.9,
  phase: i * 0.8,
}));

// Floating ambient volcanic embers
const EMBERS = Array.from({ length: 22 }, (_, i) => ({
  x: (i * 47) % WORLD_WIDTH,
  y: (i * 73) % WORLD_HEIGHT,
  speedY: 16 + (i % 5) * 6,
  drift: (i % 3) + 1,
  size: (i % 2) + 1.4,
}));

// ---------- 6. Mutable Game State ----------
const keys = {
  left: false,
  right: false,
  jump: false,
};

let gameState = "start"; // "start" | "playing" | "gameover" | "victory"
let score = 0;
let bestScore = loadBestScore();
let elapsedSeconds = 0;
let lastDisplayedSecond = -1;
let worldTime = 0;
let lastFrameTime = 0;

let player = null;
let geysers = [];
let crystals = [];
let particles = [];
let floatingTexts = [];
let scanBeam = null;
let screenShake = 0;
let lastSensorDisplay = "34°C";

// ---------- 7. Reset & Initialization ----------
function createPlayer() {
  return {
    x: 64,
    y: 417,
    w: 32,
    h: 48,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: false,
    coyoteTimer: 0,
    walkCycle: 0,
    scanFlash: 0,
    alive: true,
  };
}

function resetGame(startImmediately = true) {
  score = 0;
  elapsedSeconds = 0;
  lastDisplayedSecond = -1;
  lastSensorDisplay = "34°C";
  player = createPlayer();
  geysers = GEYSER_BLUEPRINT.map((g) => ({
    ...g,
    measured: false,
    pulseOffset: g.id * 1.9,
  }));
  crystals = CRYSTAL_BLUEPRINT.map((c, idx) => ({
    ...c,
    collected: false,
    bobOffset: idx * 1.3,
  }));
  particles = [];
  floatingTexts = [];
  scanBeam = null;
  screenShake = 0;

  keys.left = false;
  keys.right = false;
  keys.jump = false;

  updateHUD();
  endOverlay.classList.add("hidden");

  if (startImmediately) {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    startOverlay.classList.add("hidden");
    gameState = "playing";
  } else {
    startOverlay.classList.remove("hidden");
    gameState = "start";
  }
}

// ---------- 8. HUD & Live Telemetry Updates ----------
function updateHUD() {
  scoreEl.textContent = String(score);
  if (score > bestScore) {
    bestScore = score;
    saveBestScore(bestScore);
  }
  bestEl.textContent = String(bestScore);
  timerEl.textContent = formatTime(elapsedSeconds);

  const measuredCount = geysers.filter((g) => g.measured).length;
  progressTextEl.textContent = `${measuredCount} / ${geysers.length}`;
  progressFillEl.style.width = `${(measuredCount / geysers.length) * 100}%`;

  geysers.forEach((geyser) => {
    const card = document.getElementById(`card-geyser-${geyser.id}`);
    const tempLabel = document.getElementById(`temp-geyser-${geyser.id}`);
    if (!card || !tempLabel) return;

    if (geyser.measured) {
      card.classList.add("measured");
      tempLabel.textContent = `${geyser.tempC}°C ✓`;
    } else {
      card.classList.remove("measured");
      tempLabel.textContent = "--- °C";
    }
  });
}

function updateLivePyrometerReadout() {
  if (!player) return;
  const near = findNearestGeyser();

  if (near) {
    pyroWidget.classList.add("near-geyser");
    if (near.measured) {
      lastSensorDisplay = `${near.tempC}°C`;
    } else {
      const shimmer = Math.round(Math.sin(worldTime * 9) * 2);
      lastSensorDisplay = `${near.tempC + shimmer}°C?`;
    }
  } else {
    pyroWidget.classList.remove("near-geyser");
    const ambient = 34 + Math.round(Math.sin(worldTime * 2) * 1.5);
    lastSensorDisplay = `${ambient}°C`;
  }
  pyroReadingEl.textContent = lastSensorDisplay;
}

// ---------- 9. Particle & Floating Text Helpers ----------
function spawnParticles(x, y, color, count, speedMin = 40, speedMax = 180, gravity = 320) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = speedMin + Math.random() * (speedMax - speedMin);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 60,
      radius: 2.5 + Math.random() * 3.5,
      color,
      life: 0.45 + Math.random() * 0.45,
      maxLife: 0.9,
      gravity,
    });
  }
}

function addFloatingText(x, y, text, color = "#fde68a") {
  floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 1.35,
    maxLife: 1.35,
  });
}

// ---------- 10. Keyboard & Touch Input Handling ----------
window.addEventListener("keydown", (e) => {
  const code = e.code;

  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(code)) {
    e.preventDefault();
  }

  if (code === "KeyR" && !e.repeat) {
    resetGame(true);
    return;
  }

  if (gameState === "start" && (code === "Enter" || code === "Space") && !e.repeat) {
    resetGame(true);
    return;
  }
  if ((gameState === "gameover" || gameState === "victory") && code === "Enter" && !e.repeat) {
    resetGame(true);
    return;
  }

  if (code === "ArrowLeft" || code === "KeyA") keys.left = true;
  if (code === "ArrowRight" || code === "KeyD") keys.right = true;
  if (code === "ArrowUp" || code === "KeyW" || code === "Space") keys.jump = true;

  if (code === "KeyE" && !e.repeat && gameState === "playing") {
    attemptGeyserMeasurement();
  }
});

window.addEventListener("keyup", (e) => {
  const code = e.code;
  if (code === "ArrowLeft" || code === "KeyA") keys.left = false;
  if (code === "ArrowRight" || code === "KeyD") keys.right = false;
  if (code === "ArrowUp" || code === "KeyW" || code === "Space") keys.jump = false;
});

function bindHoldButton(btn, keyName) {
  if (!btn) return;
  const setDown = (e) => {
    e.preventDefault();
    keys[keyName] = true;
  };
  const setUp = (e) => {
    e.preventDefault();
    keys[keyName] = false;
  };
  btn.addEventListener("pointerdown", setDown);
  btn.addEventListener("pointerup", setUp);
  btn.addEventListener("pointerleave", setUp);
  btn.addEventListener("pointercancel", setUp);
}

bindHoldButton(touchLeftBtn, "left");
bindHoldButton(touchRightBtn, "right");
bindHoldButton(touchJumpBtn, "jump");

if (touchMeasureBtn) {
  touchMeasureBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    if (gameState === "playing") {
      attemptGeyserMeasurement();
    }
  });
}

startBtn.addEventListener("click", () => resetGame(true));
restartBtn.addEventListener("click", () => resetGame(true));

// ---------- 11. Geyser Temperature Measurement (E Key) ----------
function findNearestGeyser() {
  const playerCenterX = player.x + player.w / 2;
  const playerCenterY = player.y + player.h / 2;

  let closest = null;
  let closestDist = Infinity;

  for (const geyser of geysers) {
    const dx = geyser.x - playerCenterX;
    const dy = (geyser.y - 22) - playerCenterY;
    const dist = Math.hypot(dx, dy);
    if (dist <= MEASURE_RANGE && dist < closestDist) {
      closest = geyser;
      closestDist = dist;
    }
  }
  return closest;
}

function attemptGeyserMeasurement() {
  const target = findNearestGeyser();
  const handX = player.x + player.w / 2 + player.facing * 18;
  const handY = player.y + 24;
  player.scanFlash = 0.25;

  if (!target) {
    scanBeam = {
      x1: handX,
      y1: handY,
      x2: handX + player.facing * 56,
      y2: handY - 6,
      color: "#a5b4fc",
      life: 0.16,
    };
    sfx.scan();
    addFloatingText(player.x + player.w / 2, player.y - 12, "Move closer to a geyser!", "#cbd5e1");
    return;
  }

  player.facing = target.x >= player.x + player.w / 2 ? 1 : -1;
  scanBeam = {
    x1: player.x + player.w / 2 + player.facing * 16,
    y1: handY,
    x2: target.x,
    y2: target.y - 18,
    color: target.color,
    life: 0.3,
  };

  if (target.measured) {
    sfx.scan();
    addFloatingText(target.x, target.y - 54, `${target.tempC}°C (Logged)`, target.color);
    return;
  }

  target.measured = true;
  score += target.points;
  pyroReadingEl.textContent = `${target.tempC}°C`;
  sfx.measure();
  spawnParticles(target.x, target.y - 24, target.color, 28, 60, 220, 260);
  addFloatingText(target.x, target.y - 58, `${target.tempC}°C! +${target.points}`, "#fde68a");

  const measuredCount = geysers.filter((g) => g.measured).length;
  if (measuredCount === geysers.length) {
    const timeBonus = Math.max(50, Math.round((90 - Math.min(elapsedSeconds, 80)) * 3));
    score += 250 + timeBonus;
    addFloatingText(
      player.x + player.w / 2,
      player.y - 34,
      `SURVEY COMPLETE! +${250 + timeBonus}`,
      "#6ee7b7"
    );
    updateHUD();
    triggerEndScreen(true, timeBonus);
    return;
  }

  updateHUD();
}

// ---------- 12. Game Over / Winning Screen ----------
function triggerEndScreen(isVictory, timeBonus = 0) {
  gameState = isVictory ? "victory" : "gameover";
  const measuredCount = geysers.filter((g) => g.measured).length;

  endCard.classList.remove("victory", "gameover");
  if (isVictory) {
    endCard.classList.add("victory");
    endBadge.textContent = "SURVEY COMPLETE";
    endTitle.textContent = "You Win!";
    endMessage.textContent =
      `All 3 geysers logged in ${formatTime(elapsedSeconds)}! ` +
      `(+250 completion bonus and +${timeBonus} speed bonus)`;
    restartBtn.textContent = "Play Again";
    sfx.victory();
  } else {
    endCard.classList.add("gameover");
    endBadge.textContent = "EXPEDITION HALTED";
    endTitle.textContent = "Game Over!";
    endMessage.textContent =
      "The scientist touched molten lava! Leap carefully over glowing pits and magma pools.";
    restartBtn.textContent = "Restart Mission";
    sfx.lava();
  }

  finalScoreEl.textContent = String(score);
  finalTimeEl.textContent = formatTime(elapsedSeconds);
  finalGeysersEl.textContent = `${measuredCount} / ${geysers.length}`;
  endOverlay.classList.remove("hidden");
}

// ---------- 13. Physics & Collision Helpers ----------
function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function updatePlayer(dt) {
  let moveDir = 0;
  if (keys.left) moveDir -= 1;
  if (keys.right) moveDir += 1;

  player.vx = moveDir * MOVE_SPEED;
  if (moveDir !== 0) {
    player.facing = moveDir;
    player.walkCycle += dt * 13;
  } else {
    player.walkCycle = 0;
  }

  if (player.scanFlash > 0) {
    player.scanFlash = Math.max(0, player.scanFlash - dt);
  }

  if (player.onGround) {
    player.coyoteTimer = COYOTE_TIME;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  if (keys.jump && player.coyoteTimer > 0) {
    player.vy = JUMP_FORCE;
    player.onGround = false;
    player.coyoteTimer = 0;
    sfx.jump();
    spawnParticles(player.x + player.w / 2, player.y + player.h, "#cbd5e1", 6, 30, 90, 200);
  }

  player.vy = Math.min(player.vy + GRAVITY * dt, 950);

  // Horizontal move & collision
  player.x += player.vx * dt;
  if (player.x < 0) player.x = 0;
  if (player.x + player.w > WORLD_WIDTH) player.x = WORLD_WIDTH - player.w;

  for (const plat of PLATFORMS) {
    if (rectsOverlap(player, plat)) {
      if (player.vx > 0) {
        player.x = plat.x - player.w;
      } else if (player.vx < 0) {
        player.x = plat.x + plat.w;
      }
    }
  }

  // Vertical move & collision
  player.y += player.vy * dt;
  player.onGround = false;

  for (const plat of PLATFORMS) {
    if (rectsOverlap(player, plat)) {
      if (player.vy > 0) {
        player.y = plat.y - player.h;
        player.vy = 0;
        player.onGround = true;
      } else if (player.vy < 0) {
        player.y = plat.y + plat.h;
        player.vy = 0;
      }
    }
  }

  // Thermal crystal pickups
  for (const crystal of crystals) {
    if (crystal.collected) continue;
    const dx = player.x + player.w / 2 - crystal.x;
    const dy = player.y + player.h / 2 - crystal.y;
    if (Math.hypot(dx, dy) < 26) {
      crystal.collected = true;
      score += 25;
      sfx.crystal();
      spawnParticles(crystal.x, crystal.y, "#67e8f9", 12, 40, 140, 180);
      addFloatingText(crystal.x, crystal.y - 16, "+25", "#67e8f9");
      updateHUD();
    }
  }

  // Lava obstacle collision
  const playerHitbox = {
    x: player.x + 5,
    y: player.y + 6,
    w: player.w - 10,
    h: player.h - 6,
  };

  for (const lava of LAVA_POOLS) {
    const lavaHitbox = {
      x: lava.x + 4,
      y: lava.y + 4,
      w: lava.w - 8,
      h: lava.h,
    };
    if (rectsOverlap(playerHitbox, lavaHitbox)) {
      player.alive = false;
      screenShake = 0.35;
      spawnParticles(
        player.x + player.w / 2,
        player.y + player.h - 6,
        "#ff6b1a",
        34,
        80,
        260,
        420
      );
      triggerEndScreen(false);
      return;
    }
  }

  if (player.y > WORLD_HEIGHT + 20) {
    player.alive = false;
    triggerEndScreen(false);
  }
}

// ---------- 14. Ambient Effects & Update Loop ----------
function updateEffects(dt) {
  // Drift ambient volcanic embers upward
  for (const ember of EMBERS) {
    ember.y -= ember.speedY * dt;
    ember.x += Math.sin(worldTime * ember.drift + ember.y * 0.02) * 14 * dt;
    if (ember.y < -10) {
      ember.y = WORLD_HEIGHT + 10;
      ember.x = (ember.x + 137) % WORLD_WIDTH;
    }
  }

  // Distant volcano smoke puffs
  if (Math.random() < dt * 4.5) {
    particles.push({
      x: 380 + (Math.random() - 0.5) * 26,
      y: 205,
      vx: 10 + (Math.random() - 0.5) * 18,
      vy: -28 - Math.random() * 24,
      radius: 7 + Math.random() * 8,
      color: Math.random() > 0.3 ? "rgba(148, 118, 168, 0.34)" : "rgba(251, 146, 60, 0.35)",
      life: 1.4 + Math.random() * 0.8,
      maxLife: 2.2,
      gravity: -8,
    });
  }

  // Lava sparks
  for (const lava of LAVA_POOLS) {
    if (Math.random() < dt * 4.2) {
      particles.push({
        x: lava.x + Math.random() * lava.w,
        y: lava.y + 2,
        vx: (Math.random() - 0.5) * 32,
        vy: -55 - Math.random() * 68,
        radius: 2 + Math.random() * 2.5,
        color: Math.random() > 0.4 ? "#fb923c" : "#fde047",
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
        gravity: 160,
      });
    }
  }

  // Rising geyser steam puffs
  for (const geyser of geysers) {
    const rate = geyser.measured ? 4.8 : 9.0;
    if (Math.random() < dt * rate) {
      particles.push({
        x: geyser.x + (Math.random() - 0.5) * 14,
        y: geyser.y - 26,
        vx: (Math.random() - 0.5) * 26,
        vy: -72 - Math.random() * 72,
        radius: 4 + Math.random() * 5.5,
        color: geyser.steamColor,
        life: 0.65 + Math.random() * 0.5,
        maxLife: 1.15,
        gravity: -25,
      });
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      particles.splice(i, 1);
      continue;
    }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.life -= dt;
    ft.y -= 28 * dt;
    if (ft.life <= 0) {
      floatingTexts.splice(i, 1);
    }
  }

  if (scanBeam) {
    scanBeam.life -= dt;
    if (scanBeam.life <= 0) scanBeam = null;
  }

  if (screenShake > 0) {
    screenShake = Math.max(0, screenShake - dt);
  }
}

// ---------- 15. Rendering Functions ----------
function drawBackground() {
  // Twilight volcanic sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  skyGrad.addColorStop(0, "#120b27");
  skyGrad.addColorStop(0.45, "#2f1749");
  skyGrad.addColorStop(0.8, "#7e2a4b");
  skyGrad.addColorStop(1, "#c2410c");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Twinkling stars
  for (const s of STARS) {
    const alpha = 0.4 + 0.5 * Math.sin(worldTime * 2.2 + s.phase);
    ctx.fillStyle = `rgba(255, 248, 225, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Glowing sunset moon
  const moonGrad = ctx.createRadialGradient(785, 105, 10, 785, 105, 86);
  moonGrad.addColorStop(0, "rgba(254, 240, 138, 0.95)");
  moonGrad.addColorStop(0.45, "rgba(251, 146, 60, 0.35)");
  moonGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = moonGrad;
  ctx.beginPath();
  ctx.arc(785, 105, 86, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#fef3c7";
  ctx.beginPath();
  ctx.arc(785, 105, 28, 0, Math.PI * 2);
  ctx.fill();

  // Distant volcanic peak with glowing crater at x = 380
  const craterGlow = ctx.createRadialGradient(380, 206, 6, 380, 206, 75);
  craterGlow.addColorStop(0, "rgba(255, 115, 29, 0.72)");
  craterGlow.addColorStop(1, "rgba(255, 115, 29, 0)");
  ctx.fillStyle = craterGlow;
  ctx.beginPath();
  ctx.arc(380, 206, 75, 0, Math.PI * 2);
  ctx.fill();

  // Back mountain range + central volcano
  ctx.fillStyle = "#221238";
  ctx.beginPath();
  ctx.moveTo(0, 425);
  ctx.lineTo(105, 275);
  ctx.lineTo(220, 355);
  ctx.lineTo(352, 208);
  ctx.lineTo(408, 208); // flat caldera rim
  ctx.lineTo(540, 358);
  ctx.lineTo(695, 240);
  ctx.lineTo(855, 340);
  ctx.lineTo(960, 265);
  ctx.lineTo(960, 540);
  ctx.lineTo(0, 540);
  ctx.closePath();
  ctx.fill();

  // Glowing lava streak down distant volcano slope
  ctx.strokeStyle = "rgba(255, 107, 26, 0.72)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(376, 210);
  ctx.quadraticCurveTo(368, 250, 384, 290);
  ctx.stroke();

  // Midground canyon ridge
  ctx.fillStyle = "#311840";
  ctx.beginPath();
  ctx.moveTo(0, 455);
  ctx.lineTo(95, 355);
  ctx.lineTo(210, 422);
  ctx.lineTo(335, 350);
  ctx.lineTo(485, 426);
  ctx.lineTo(630, 345);
  ctx.lineTo(790, 415);
  ctx.lineTo(960, 358);
  ctx.lineTo(960, 540);
  ctx.lineTo(0, 540);
  ctx.closePath();
  ctx.fill();

  // Floating background embers
  for (const ember of EMBERS) {
    ctx.fillStyle = "rgba(253, 186, 116, 0.55)";
    ctx.beginPath();
    ctx.arc(ember.x, ember.y, ember.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlatforms() {
  for (const plat of PLATFORMS) {
    const stoneGrad = ctx.createLinearGradient(plat.x, plat.y, plat.x, plat.y + plat.h);
    stoneGrad.addColorStop(0, "#4c3f6e");
    stoneGrad.addColorStop(1, "#221838");
    ctx.fillStyle = stoneGrad;

    ctx.beginPath();
    ctx.roundRect(plat.x, plat.y, plat.w, plat.h, plat.kind === "ledge" ? 8 : 6);
    ctx.fill();

    // Glowing magma fissure veins on tall ground cliffs
    if (plat.kind === "ground") {
      ctx.strokeStyle = "rgba(251, 146, 60, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(plat.x + 26, plat.y + 32);
      ctx.lineTo(plat.x + 48, plat.y + 48);
      ctx.lineTo(plat.x + 40, plat.y + 66);
      ctx.stroke();
    }

    // Vibrant mineral top crust
    const topGrad = ctx.createLinearGradient(plat.x, plat.y, plat.x + plat.w, plat.y);
    topGrad.addColorStop(0, "#10b981");
    topGrad.addColorStop(0.5, "#34d399");
    topGrad.addColorStop(1, "#2dd4bf");
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.roundRect(plat.x, plat.y, plat.w, 7, [6, 6, 2, 2]);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(plat.x + 12, plat.y + 15);
    ctx.lineTo(plat.x + plat.w - 14, plat.y + 15);
    ctx.stroke();
  }
}

function drawLava() {
  for (const lava of LAVA_POOLS) {
    const glowGrad = ctx.createLinearGradient(0, lava.y - 36, 0, lava.y + lava.h);
    glowGrad.addColorStop(0, "rgba(255, 94, 26, 0)");
    glowGrad.addColorStop(0.55, "rgba(255, 94, 26, 0.3)");
    glowGrad.addColorStop(1, "rgba(255, 94, 26, 0.7)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(lava.x - 6, lava.y - 36, lava.w + 12, lava.h + 36);

    const bodyGrad = ctx.createLinearGradient(0, lava.y, 0, lava.y + lava.h);
    bodyGrad.addColorStop(0, "#fde047");
    bodyGrad.addColorStop(0.28, "#ff6b1a");
    bodyGrad.addColorStop(1, "#b91c1c");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(lava.x, lava.y, lava.w, lava.h, 4);
    ctx.fill();

    ctx.fillStyle = "#fef08a";
    const waveCount = Math.max(3, Math.floor(lava.w / 18));
    const step = lava.w / waveCount;
    for (let i = 0; i < waveCount; i++) {
      const bx = lava.x + step * (i + 0.5);
      const bob = Math.sin(worldTime * 5.2 + i * 1.4 + lava.x * 0.05) * 2.5;
      ctx.beginPath();
      ctx.ellipse(bx, lava.y + 3 + bob, step * 0.34, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCrystals() {
  for (const crystal of crystals) {
    if (crystal.collected) continue;
    const bobY = crystal.y + Math.sin(worldTime * 3.5 + crystal.bobOffset) * 5;

    ctx.save();
    ctx.translate(crystal.x, bobY);

    ctx.fillStyle = "rgba(103, 232, 249, 0.25)";
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#67e8f9";
    ctx.strokeStyle = "#ecfeff";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 10);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}

function drawGeysers() {
  const nearbyGeyser = gameState === "playing" ? findNearestGeyser() : null;

  for (const geyser of geysers) {
    const pulse = 0.5 + 0.5 * Math.sin(worldTime * 3.2 + geyser.pulseOffset);

    // Target ring around unmeasured geyser when scientist is in range
    if (!geyser.measured && nearbyGeyser && nearbyGeyser.id === geyser.id) {
      ctx.save();
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(geyser.x, geyser.y - 18, 36 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const aura = ctx.createRadialGradient(
      geyser.x,
      geyser.y - 22,
      4,
      geyser.x,
      geyser.y - 22,
      46 + pulse * 8
    );
    aura.addColorStop(0, geyser.glow);
    aura.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(geyser.x, geyser.y - 22, 54, 0, Math.PI * 2);
    ctx.fill();

    const plumeHeight = (geyser.measured ? 38 : 56) + pulse * 14;
    const plumeGrad = ctx.createLinearGradient(
      geyser.x,
      geyser.y - 22,
      geyser.x,
      geyser.y - 22 - plumeHeight
    );
    plumeGrad.addColorStop(0, geyser.color);
    plumeGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = plumeGrad;
    ctx.beginPath();
    ctx.moveTo(geyser.x - 10, geyser.y - 22);
    ctx.quadraticCurveTo(
      geyser.x - 18 - pulse * 5,
      geyser.y - 22 - plumeHeight * 0.6,
      geyser.x,
      geyser.y - 22 - plumeHeight
    );
    ctx.quadraticCurveTo(
      geyser.x + 18 + pulse * 5,
      geyser.y - 22 - plumeHeight * 0.6,
      geyser.x + 10,
      geyser.y - 22
    );
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#5b487a";
    ctx.beginPath();
    ctx.moveTo(geyser.x - 24, geyser.y);
    ctx.lineTo(geyser.x - 11, geyser.y - 24);
    ctx.lineTo(geyser.x + 11, geyser.y - 24);
    ctx.lineTo(geyser.x + 24, geyser.y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = geyser.color;
    ctx.beginPath();
    ctx.ellipse(geyser.x, geyser.y - 24, 11, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = "center";
    if (geyser.measured) {
      drawPillBadge(geyser.x, geyser.y - 68, `${geyser.tempC}°C ✓`, "#10b981", "#052e16");
    } else if (nearbyGeyser && nearbyGeyser.id === geyser.id) {
      drawPillBadge(geyser.x, geyser.y - 72, "[E] Measure °C", "#fde68a", "#1f1238");
    } else {
      drawPillBadge(
        geyser.x,
        geyser.y - 68,
        `${geyser.name} (?°C)`,
        "rgba(24,19,48,0.88)",
        "#f8fafc",
        geyser.color
      );
    }
  }
}

function drawPillBadge(cx, cy, text, bgColor, textColor, borderColor = null) {
  ctx.font = "bold 12px Segoe UI, sans-serif";
  const paddingX = 10;
  const textWidth = ctx.measureText(text).width;
  const boxW = textWidth + paddingX * 2;
  const boxH = 22;

  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 999);
  ctx.fill();

  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.fillStyle = textColor;
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + 0.5);
  ctx.textBaseline = "alphabetic";
}

function drawScientist() {
  if (!player) return;

  const cx = player.x + player.w / 2;
  const bottomY = player.y + player.h;
  const isMoving = Math.abs(player.vx) > 10;
  const legSwing = player.onGround
    ? isMoving
      ? Math.sin(player.walkCycle) * 5.5
      : 0
    : 4.5;
  const bodyBob = player.onGround
    ? isMoving
      ? Math.abs(Math.sin(player.walkCycle)) * -2.2
      : Math.sin(worldTime * 3.2) * 1.1
    : 0;

  ctx.save();
  ctx.translate(cx, bottomY);
  ctx.scale(player.facing, 1);

  if (player.onGround) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 1, 14, 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Back arm swing
  ctx.save();
  ctx.translate(-5, -27 + bodyBob);
  ctx.rotate((-legSwing * 0.08));
  ctx.fillStyle = "#cbd5e1";
  ctx.beginPath();
  ctx.roundRect(-3, 0, 6, 13, 3);
  ctx.fill();
  ctx.restore();

  // Legs / Boots
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(-9 + legSwing * 0.65, -12, 7, 12);
  ctx.fillRect(2 - legSwing * 0.65, -12, 7, 12);

  // Coat + torso + head group (with subtle bounce)
  ctx.translate(0, bodyBob);

  // White Lab Coat torso
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.roundRect(-12, -33, 24, 23, 5);
  ctx.fill();

  // Blue shirt & tie
  ctx.fillStyle = "#38bdf8";
  ctx.fillRect(-3, -33, 6, 14);
  ctx.fillStyle = "#0284c7";
  ctx.fillRect(-1, -31, 2, 10);

  // Head
  ctx.fillStyle = "#fed7aa";
  ctx.beginPath();
  ctx.arc(0, -40, 10, 0, Math.PI * 2);
  ctx.fill();

  // Hair / Field Cap
  ctx.fillStyle = "#7c2d12";
  ctx.beginPath();
  ctx.arc(-1, -43, 10, Math.PI, Math.PI * 2);
  ctx.fill();

  // Safety Goggles
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(-2, -43, 12, 6);
  ctx.fillStyle = "#67e8f9";
  ctx.fillRect(0, -42, 9, 4);

  // Front Arm + Handheld Pyrometer
  ctx.fillStyle = "#e2e8f0";
  ctx.beginPath();
  ctx.roundRect(4, -29, 12, 6, 3);
  ctx.fill();

  ctx.fillStyle = "#fbbf24";
  ctx.fillRect(13, -31, 9, 7);

  // Glowing pyrometer sensor LED
  ctx.fillStyle = player.scanFlash > 0 ? "#34d399" : "#ef4444";
  ctx.fillRect(21, -29, 3, 3);

  ctx.restore();
}

function drawScanBeam() {
  if (!scanBeam) return;
  const alpha = Math.min(1, scanBeam.life / 0.2);

  ctx.save();
  ctx.strokeStyle = scanBeam.color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 4;
  ctx.shadowColor = scanBeam.color;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(scanBeam.x1, scanBeam.y1);
  ctx.lineTo(scanBeam.x2, scanBeam.y2);
  ctx.stroke();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawParticlesAndText() {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const ft of floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
    ctx.font = "bold 15px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(15, 10, 30, 0.85)";
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }
}

function render() {
  ctx.save();
  if (screenShake > 0) {
    const intensity = screenShake * 18;
    ctx.translate(
      (Math.random() - 0.5) * intensity,
      (Math.random() - 0.5) * intensity
    );
  }

  drawBackground();
  drawLava();
  drawPlatforms();
  drawCrystals();
  drawGeysers();
  drawScientist();
  drawScanBeam();
  drawParticlesAndText();

  ctx.restore();
}

// ---------- 16. Main Game Loop ----------
function gameLoop(timestamp) {
  if (!lastFrameTime) lastFrameTime = timestamp;
  const dt = Math.min((timestamp - lastFrameTime) / 1000, 0.05);
  lastFrameTime = timestamp;
  worldTime += dt;

  if (gameState === "playing") {
    elapsedSeconds += dt;
    const currentSec = Math.floor(elapsedSeconds);
    if (currentSec !== lastDisplayedSecond) {
      lastDisplayedSecond = currentSec;
      timerEl.textContent = formatTime(elapsedSeconds);
    }
    updatePlayer(dt);
    updateLivePyrometerReadout();
  }

  updateEffects(dt);
  render();

  requestAnimationFrame(gameLoop);
}

// Initialize and launch loop
resetGame(false);
requestAnimationFrame(gameLoop);
