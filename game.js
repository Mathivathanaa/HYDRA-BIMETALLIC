(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const titleScreen = document.getElementById("title-screen");
  const startBtn = document.getElementById("start-btn");
  const menuBtn = document.getElementById("menu-btn");
  const hud = document.getElementById("hud");
  const hudLevel = document.getElementById("hud-level");
  const hudScore = document.getElementById("hud-score");
  const hudTime = document.getElementById("hud-time");
  const hudState = document.getElementById("hud-state");
  const hudFlow = document.getElementById("hud-flow");
  const hudStrip = document.getElementById("hud-strip");
  const hudBend = document.getElementById("hud-bend");
  const hudTemp = document.getElementById("hud-temp");
  const hudLatches = document.getElementById("hud-latches");
  const hudThroughput = document.getElementById("hud-throughput");
  const hudChute1 = document.getElementById("hud-chute1");
  const hudChute2 = document.getElementById("hud-chute2");
  const hudRisk = document.getElementById("hud-risk");
  const dirBtn = document.getElementById("dir-btn");
  const soundBtn = document.getElementById("sound-btn");
  const restartBtn = document.getElementById("restart-btn");
  const tempSlider = document.getElementById("temp-slider");
  const tutorialBar = document.getElementById("tutorial-bar");
  const tutorialStatus = document.getElementById("tutorial-status");
  const stepStrip = document.getElementById("step-strip");
  const stepHeat = document.getElementById("step-heat");
  const stepLatch = document.getElementById("step-latch");
  const stepFlow = document.getElementById("step-flow");
  const resultScreen = document.getElementById("result-screen");
  const resultEyebrow = document.getElementById("result-eyebrow");
  const resultTitle = document.getElementById("result-title");
  const resultSummary = document.getElementById("result-summary");
  const resultScore = document.getElementById("result-score");
  const replayBtn = document.getElementById("replay-btn");
  const nextLevelBtn = document.getElementById("next-level-btn");
  const resultMenuBtn = document.getElementById("result-menu-btn");
  const levelBadge = document.querySelector(".level-badge");

  // Central game state
  const state = {
    mode: "title", // "title" | "playing"
    width: 0,
    height: 0,
    dpr: 1,
    time: 0,
    lastFrame: 0,
    flow: 100,
    particles: [],
    mist: [],
    latchPulses: [],
    transitionAlpha: 0,
    soundEnabled: true,
    keys: new Set(),
    selectedStrip: 0,
    temperature: 40,
    level: 1,
    score: 0,
    scoreAccum: 0,
    bumps: 0,
    timeRemaining: 120,
    scoreParts: { heat: 0, latch: 0, balance: 0, nav: 0 },
    water: {
      supply: 1.0, // 0.0 to 1.5
      direction: 1, // 1 = forward (intake -> chutes), -1 = reverse
      throughput: 0,
      chute1: 50, // % share going to Chute I
      chute2: 50, // % share going to Chute II
      overflowRisk: 0, // 0 to 100%
    },
    player: {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      radius: 15,
      accel: 1850,
      maxSpeed: 360,
      drag: 9.5,
      angle: 0,
      bumpFlash: 0,
      initialized: false,
    },
  };

  // Circuit nodes (normalized 0..1 coordinates) forming the braided delta network
  const nodes = [
    // Intake
    { id: "in", x: 0.05, y: 0.50, type: "intake", label: "INTAKE" },

    // Tier 1 split
    { id: "n1", x: 0.21, y: 0.27, type: "junction", label: "A1", threshold: 35, active: false },
    { id: "n2", x: 0.23, y: 0.50, type: "relay", label: "B1", threshold: 50, active: false },
    { id: "n3", x: 0.21, y: 0.73, type: "junction", label: "C1", threshold: 40, active: false },

    // Tier 2 braids
    { id: "n4", x: 0.41, y: 0.20, type: "thermal", label: "T1", threshold: 75, requires: "n1", active: false },
    { id: "n5", x: 0.44, y: 0.40, type: "junction", label: "A2", threshold: 60, active: false },
    { id: "n6", x: 0.44, y: 0.60, type: "junction", label: "C2", threshold: 65, active: false },
    { id: "n7", x: 0.41, y: 0.80, type: "thermal", label: "T2", threshold: 85, requires: "n3", active: false },

    // Tier 3 braids
    { id: "n8", x: 0.64, y: 0.28, type: "relay", label: "A3", threshold: 95, requires: "n4", active: false },
    { id: "n9", x: 0.62, y: 0.50, type: "thermal", label: "T3", threshold: 110, active: false },
    { id: "n10", x: 0.64, y: 0.72, type: "relay", label: "C3", threshold: 100, requires: "n7", active: false },

    // Collector manifolds feeding the two output chutes
    { id: "m1", x: 0.80, y: 0.34, type: "collector", label: "M1", threshold: 120, requires: "n8", active: false },
    { id: "m2", x: 0.80, y: 0.66, type: "collector", label: "M2", threshold: 130, requires: "n10", active: false },

    // Two Output Chutes
    { id: "out1", x: 0.94, y: 0.34, type: "chute", label: "CHUTE I" },
    { id: "out2", x: 0.94, y: 0.66, type: "chute", label: "CHUTE II" },
  ];

  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

  // Connected canal paths (cubic Bezier segments with bend offsets)
  const canals = [
    // From intake
    { from: "in", to: "n1", bend: -0.05, width: 22, metal: "brass", flowSpeed: 0.28 },
    { from: "in", to: "n2", bend: 0.00, width: 26, metal: "copper", flowSpeed: 0.32 },
    { from: "in", to: "n3", bend: 0.05, width: 22, metal: "brass", flowSpeed: 0.26 },

    // Tier 1 -> Tier 2 (braided cross-links)
    { from: "n1", to: "n4", bend: -0.04, width: 18, metal: "copper", flowSpeed: 0.24 },
    { from: "n1", to: "n5", bend: 0.03, width: 18, metal: "brass", flowSpeed: 0.25 },
    { from: "n2", to: "n5", bend: -0.03, width: 20, metal: "copper", flowSpeed: 0.30 },
    { from: "n2", to: "n6", bend: 0.03, width: 20, metal: "brass", flowSpeed: 0.29 },
    { from: "n3", to: "n6", bend: -0.03, width: 18, metal: "brass", flowSpeed: 0.25 },
    { from: "n3", to: "n7", bend: 0.04, width: 18, metal: "copper", flowSpeed: 0.23 },

    // Tier 2 -> Tier 3
    { from: "n4", to: "n8", bend: -0.03, width: 18, metal: "brass", flowSpeed: 0.26 },
    { from: "n5", to: "n8", bend: -0.02, width: 18, metal: "copper", flowSpeed: 0.28 },
    { from: "n5", to: "n9", bend: 0.03, width: 18, metal: "brass", flowSpeed: 0.27 },
    { from: "n6", to: "n9", bend: -0.03, width: 18, metal: "copper", flowSpeed: 0.27 },
    { from: "n6", to: "n10", bend: 0.02, width: 18, metal: "brass", flowSpeed: 0.28 },
    { from: "n7", to: "n10", bend: 0.03, width: 18, metal: "copper", flowSpeed: 0.24 },

    // Tier 3 -> Collector Manifolds
    { from: "n8", to: "m1", bend: -0.02, width: 24, metal: "brass", flowSpeed: 0.31 },
    { from: "n9", to: "m1", bend: -0.04, width: 20, metal: "copper", flowSpeed: 0.30 },
    { from: "n9", to: "m2", bend: 0.04, width: 20, metal: "brass", flowSpeed: 0.30 },
    { from: "n10", to: "m2", bend: 0.02, width: 24, metal: "copper", flowSpeed: 0.31 },

    // Collector Manifolds -> Output Chutes
    { from: "m1", to: "out1", bend: 0.0, width: 34, metal: "brass", flowSpeed: 0.38 },
    { from: "m2", to: "out2", bend: 0.0, width: 34, metal: "copper", flowSpeed: 0.38 },
  ];

  // Bimetallic thermal strips bridging the aqueduct network
  const thermalStrips = [
    { id: "S1", from: "n1", to: "n4", mode: "hot", label: "S1 CU+", targetLatch: "n4", requiredBend: 1, bendTarget: 0, bendCurrent: 0 },
    { id: "S2", from: "n4", to: "n8", mode: "hot", label: "S2 CU+", targetLatch: "n8", requiredBend: 1, bendTarget: 0, bendCurrent: 0 },
    { id: "S3", from: "n3", to: "n7", mode: "cold", label: "S3 BR-", targetLatch: "n7", requiredBend: -1, bendTarget: 0, bendCurrent: 0 },
    { id: "S4", from: "n7", to: "n10", mode: "cold", label: "S4 BR-", targetLatch: "n10", requiredBend: -1, bendTarget: 0, bendCurrent: 0 },
    { id: "S5", from: "n5", to: "n6", mode: "hot", label: "S5 BRIDGE", targetLatch: "n6", requiredBend: 1, bendTarget: 0, bendCurrent: 0 },
    { id: "S6", from: "n8", to: "n9", mode: "cold", label: "S6 RELAY", targetLatch: "n9", requiredBend: -1, bendTarget: 0, bendCurrent: 0 },
    { id: "S7", from: "n9", to: "n10", mode: "hot", label: "S7 RELAY", targetLatch: "m2", requiredBend: 1, bendTarget: 0, bendCurrent: 0 },
  ];

  // Lookup map from latch node ID -> connected thermal strip
  const latchStripMap = Object.fromEntries(
    thermalStrips.map((s) => [s.targetLatch, s])
  );

  function bendLabel(bendValue) {
    if (bendValue < -0.5) return "BENT - (COOL)";
    if (bendValue > 0.5) return "BENT + (HOT)";
    return "NEUTRAL (0)";
  }

  function updateStripHud() {
    const strip = thermalStrips[state.selectedStrip];
    if (!strip) {
      hudStrip.textContent = "NONE";
      hudBend.textContent = "—";
      return;
    }
    hudStrip.textContent = strip.label;
    hudBend.textContent = bendLabel(strip.bendTarget);
  }

  // --- Lightweight procedural Web Audio engine (no external files) ---
  let audioCtx = null;
  let waterGain = null;
  let musicInterval = null;

  function initAudio() {
    if (audioCtx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioCtx = new AudioCtx();

    // Soft filtered noise for ambient water flow
    const bufSize = audioCtx.sampleRate * 2;
    const buffer = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    const noise = audioCtx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 420;
    filter.Q.value = 0.8;

    waterGain = audioCtx.createGain();
    waterGain.gain.value = state.soundEnabled ? 0.035 : 0;

    noise.connect(filter);
    filter.connect(waterGain);
    waterGain.connect(audioCtx.destination);
    noise.start();

    // Gentle ambient aqueduct chime sequence
    const notes = [220, 261.63, 293.66, 329.63, 392.0];
    let step = 0;
    musicInterval = setInterval(() => {
      if (!state.soundEnabled || state.mode !== "playing" || !audioCtx) return;
      if (audioCtx.state === "suspended") return;
      playTone(notes[step % notes.length], 1.4, 0.02, "sine");
      step += 1;
    }, 2200);
  }

  function playTone(freq, duration = 0.25, volume = 0.06, type = "triangle") {
    if (!state.soundEnabled || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;
    soundBtn.textContent = state.soundEnabled ? "SFX: ON" : "SFX: OFF";
    soundBtn.classList.toggle("reverse", !state.soundEnabled);
    if (waterGain && audioCtx) {
      waterGain.gain.setTargetAtTime(
        state.soundEnabled && state.mode === "playing" ? 0.035 * state.water.supply : 0,
        audioCtx.currentTime,
        0.15
      );
    }
  }

  function bendSelectedStrip(delta) {
    const strip = thermalStrips[state.selectedStrip];
    if (!strip) return;
    strip.bendTarget = Math.max(-1, Math.min(1, strip.bendTarget + delta));
    playTone(strip.bendTarget > 0 ? 330 : strip.bendTarget < 0 ? 240 : 285, 0.14, 0.045, "triangle");
    updateStripHud();
    updateLatches();
  }

  function cycleStripBend(index) {
    const strip = thermalStrips[index];
    if (!strip) return;
    // Cycle: 0 -> 1 -> -1 -> 0
    if (strip.bendTarget === 0) strip.bendTarget = 1;
    else if (strip.bendTarget === 1) strip.bendTarget = -1;
    else strip.bendTarget = 0;
    playTone(strip.bendTarget > 0 ? 330 : strip.bendTarget < 0 ? 240 : 285, 0.14, 0.045, "triangle");
    updateStripHud();
    updateLatches();
  }

  function getStripGeometry(strip) {
    const a = toPx(nodeMap[strip.from]);
    const b = toPx(nodeMap[strip.to]);
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // Perpendicular unit normal
    const nx = -dy / len;
    const ny = dx / len;
    const maxDeflection = Math.min(46, Math.max(24, len * 0.28));
    const cx = mx + nx * strip.bendCurrent * maxDeflection;
    const cy = my + ny * strip.bendCurrent * maxDeflection;
    return { a, b, cx, cy, nx, ny };
  }

  function findStripAtPoint(px, py) {
    let bestIndex = -1;
    let bestDist = 26;

    for (let i = 0; i < thermalStrips.length; i++) {
      const { a, b, cx, cy } = getStripGeometry(thermalStrips[i]);
      // Sample quadratic Bezier curve to find closest distance
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const u = 1 - t;
        const x = u * u * a.x + 2 * u * t * cx + t * t * b.x;
        const y = u * u * a.y + 2 * u * t * cy + t * t * b.y;
        const d = Math.hypot(px - x, py - y);
        if (d < bestDist) {
          bestDist = d;
          bestIndex = i;
        }
      }
    }
    return bestIndex;
  }

  // Silt islands tucked between braided channels
  const islands = [
    { x: 0.31, y: 0.36, rx: 0.065, ry: 0.048, rot: -0.18 },
    { x: 0.31, y: 0.64, rx: 0.068, ry: 0.050, rot: 0.14 },
    { x: 0.53, y: 0.30, rx: 0.062, ry: 0.042, rot: 0.12 },
    { x: 0.53, y: 0.50, rx: 0.058, ry: 0.045, rot: -0.05 },
    { x: 0.53, y: 0.70, rx: 0.062, ry: 0.042, rot: -0.12 },
    { x: 0.72, y: 0.50, rx: 0.068, ry: 0.060, rot: 0.0 },
  ];

  // Dynamic silted floodgate locks on key braided channels
  const floodgates = [
    { id: "G1", x: 0.53, y: 0.23, lane: "upper", period: 10.5, phase: 0.0, closed: false, anim: 0 },
    { id: "G2", x: 0.53, y: 0.50, lane: "mid", period: 12.0, phase: 4.0, closed: false, anim: 0 },
    { id: "G3", x: 0.53, y: 0.77, lane: "lower", period: 9.5, phase: 2.0, closed: false, anim: 0 },
  ];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;

    state.dpr = dpr;
    state.width = width;
    state.height = height;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!state.player.initialized) {
      state.player.x = width * 0.14;
      state.player.y = height * 0.5;
      state.player.initialized = true;
    } else {
      const margin = state.player.radius + 8;
      state.player.x = Math.max(margin, Math.min(width - margin, state.player.x));
      state.player.y = Math.max(margin, Math.min(height - margin, state.player.y));
    }
  }

  function toPx(node) {
    return { x: node.x * state.width, y: node.y * state.height };
  }

  function getCanalControlPoints(canal) {
    const p0 = toPx(nodeMap[canal.from]);
    const p3 = toPx(nodeMap[canal.to]);
    const mx = (p0.x + p3.x) * 0.5;
    const bendPx = canal.bend * state.height;
    return {
      p0,
      p1: { x: mx, y: p0.y + bendPx },
      p2: { x: mx, y: p3.y + bendPx },
      p3,
    };
  }

  function cubicPoint(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    };
  }

  function seedEffects() {
    state.particles = [];
    for (let i = 0; i < 90; i++) {
      const canalIndex = i % canals.length;
      state.particles.push({
        canalIndex,
        t: Math.random(),
        speed: 0.75 + Math.random() * 0.65,
        size: 1.6 + Math.random() * 2.2,
        lane: (Math.random() - 0.5) * 0.45,
      });
    }

    state.mist = [];
    for (let i = 0; i < 18; i++) {
      state.mist.push({
        x: Math.random(),
        y: 0.18 + Math.random() * 0.64,
        r: 45 + Math.random() * 85,
        speed: 0.004 + Math.random() * 0.006,
        alpha: 0.025 + Math.random() * 0.03,
      });
    }
  }

  function setTemperature(val) {
    state.temperature = Math.max(0, Math.min(150, Math.round(val)));
    tempSlider.value = String(state.temperature);
    hudTemp.textContent = `${state.temperature}°C`;
    hudTemp.style.color =
      state.temperature >= 100
        ? "#ff8447"
        : state.temperature >= 60
        ? "#e7bf78"
        : "#60e0ea";
    updateLatches();
  }

  function toggleFlowDirection() {
    state.water.direction = state.water.direction === 1 ? -1 : 1;
    const isFwd = state.water.direction === 1;
    dirBtn.textContent = isFwd ? "FLOW: FWD ▸" : "FLOW: ◂ REV";
    dirBtn.classList.toggle("reverse", !isFwd);
    updateLevel1Tutorial();
  }

  function getCanalFlowMultiplier(canal) {
    const fromNode = nodeMap[canal.from];
    const toNode = nodeMap[canal.to];
    const fromActive = fromNode.type === "intake" || fromNode.type === "chute" || fromNode.active;
    const toActive = toNode.type === "intake" || toNode.type === "chute" || toNode.active;
    if (fromActive && toActive) return 1.25;
    if (fromActive || toActive) return 0.72;
    return 0.28;
  }

  function updateThroughput() {
    let activeLatches = 0;
    let totalLatches = 0;
    for (const node of nodes) {
      if (typeof node.threshold === "number") {
        totalLatches += 1;
        if (node.active) activeLatches += 1;
      }
    }
    const latchRatio = totalLatches > 0 ? activeLatches / totalLatches : 0;
    const baseRate = 180; // max nominal L/s at full supply & all latches active
    const targetThroughput = Math.round(
      baseRate * state.water.supply * (0.18 + latchRatio * 0.82)
    );
    state.water.throughput = targetThroughput;
    state.flow = Math.round((0.18 + latchRatio * 0.82) * 100);
    hudFlow.textContent = `${state.flow}%`;
    hudThroughput.textContent = `${state.water.direction < 0 ? "-" : ""}${targetThroughput} L/s`;

    // Competing distribution between CHUTE I (upper) and CHUTE II (lower)
    const upperNodes = ["n1", "n4", "n5", "n8", "m1"];
    const lowerNodes = ["n3", "n6", "n7", "n10", "m2"];
    let upperScore = 1; // baseline trickle
    let lowerScore = 1;
    for (const id of upperNodes) {
      if (nodeMap[id].active) upperScore += id === "m1" ? 2 : 1;
    }
    for (const id of lowerNodes) {
      if (nodeMap[id].active) lowerScore += id === "m2" ? 2 : 1;
    }

    // Active silted floodgate locks reduce their lane's flow contribution
    if (floodgates[0].closed) upperScore = Math.max(1, upperScore - 2);
    if (floodgates[2].closed) lowerScore = Math.max(1, lowerScore - 2);

    const totalScore = upperScore + lowerScore;
    state.water.chute1 = Math.round((upperScore / totalScore) * 100);
    state.water.chute2 = 100 - state.water.chute1;
    hudChute1.textContent = `${state.water.chute1}%`;
    hudChute2.textContent = `${state.water.chute2}%`;
    hudChute1.style.color =
      Math.abs(state.water.chute1 - 50) <= 10 ? "#5ee3da" : "#e7bf78";
    hudChute2.style.color =
      Math.abs(state.water.chute2 - 50) <= 10 ? "#5ee3da" : "#e7bf78";

    updateLevel1Tutorial();
  }

  function updateLevel1Tutorial() {
    if (state.level === 2) {
      const alignedCount = thermalStrips.filter(
        (s) => s.bendTarget === s.requiredBend
      ).length;
      const activeLatches = nodes.filter(
        (n) => typeof n.threshold === "number" && n.active
      ).length;
      const step1Done = alignedCount >= 5;
      const step2Done = state.temperature >= 130;
      const step3Done = activeLatches >= 9;
      const step4Done = Math.abs(state.water.chute1 - 50) <= 8;

      stepStrip.innerHTML = `<b>1. Align Strips:</b> ${alignedCount}/5 bent to target`;
      stepHeat.innerHTML = `<b>2. Heat Threshold:</b> Reach <b>130°C</b> (now ${state.temperature}°C)`;
      stepLatch.innerHTML = `<b>3. Activate Latches:</b> ${activeLatches}/9 active`;
      stepFlow.innerHTML = `<b>4. Balance Chutes:</b> Keep <b>C1/C2</b> within <b>42–58%</b>`;

      stepStrip.classList.toggle("done", step1Done);
      stepHeat.classList.toggle("done", step2Done);
      stepLatch.classList.toggle("done", step3Done);
      stepFlow.classList.toggle("done", step4Done);

      if (step1Done && step2Done && step3Done && step4Done) {
        tutorialStatus.textContent = "LEVEL 2 COMPLETE ✓";
        tutorialStatus.classList.add("complete");
        if (state.mode === "playing") finishLevel(true);
      } else {
        tutorialStatus.textContent = "IN PROGRESS";
        tutorialStatus.classList.remove("complete");
      }
      return;
    }

    const s1 = thermalStrips[0];
    const t1 = nodeMap.n4;
    const step1Done = Boolean(s1 && s1.bendTarget === 1);
    const step2Done = state.temperature >= 75;
    const step3Done = Boolean(t1 && t1.active);
    const step4Done =
      (state.water.direction === -1 || state.water.supply !== 1.0) &&
      Math.abs(state.water.chute1 - 50) <= 10;

    stepStrip.classList.toggle("done", step1Done);
    stepHeat.classList.toggle("done", step2Done);
    stepLatch.classList.toggle("done", step3Done);
    stepFlow.classList.toggle("done", step4Done);

    if (step1Done && step2Done && step3Done && step4Done) {
      tutorialStatus.textContent = "TUTORIAL COMPLETE ✓";
      tutorialStatus.classList.add("complete");
      // Advance dynamic silted floodgate locks
    let gateChanged = false;
    for (const g of floodgates) {
      const cyclePos = ((state.time + g.phase) % g.period) / g.period;
      g.warning = cyclePos > 0.44 && cyclePos <= 0.58;
      const shouldClose = cyclePos > 0.58;
      if (shouldClose !== g.closed) {
        g.closed = shouldClose;
        gateChanged = true;
        if (state.mode === "playing") {
          playTone(shouldClose ? 150 : 210, 0.22, 0.045, "sawtooth");
        }
      }
      const target = g.closed ? 1 : 0;
      g.anim += (target - g.anim) * (1 - Math.exp(-6 * dt));
    }
    if (state.transitionAlpha > 0) {
      state.transitionAlpha = Math.max(0, state.transitionAlpha - dt * 1.4);
    }
    if (gateChanged && state.mode === "playing") {
      updateThroughput();
    }

    if (state.mode === "playing") {
        finishLevel(true);
      }
    } else {
      tutorialStatus.textContent = "IN PROGRESS";
      tutorialStatus.classList.remove("complete");
    }
  }

  function updateLatches() {
    let activeCount = 0;
    let totalCount = 0;
    for (const node of nodes) {
      if (typeof node.threshold === "number") {
        totalCount += 1;
        const prev = node.active;
        const linkedStrip = latchStripMap[node.id];
        const heatOk = state.temperature >= node.threshold;
        const bendOk = !linkedStrip || linkedStrip.bendTarget === linkedStrip.requiredBend;
        const prereqOk = !node.requires || Boolean(nodeMap[node.requires] && nodeMap[node.requires].active);
        node.active = heatOk && bendOk && prereqOk;
        if (node.active) activeCount += 1;

        // Visual activation shockwave when latch turns ON
        if (!prev && node.active) {
          state.score += 100;
          state.scoreParts.latch += 100;
          hudScore.textContent = String(state.score);
          playTone(523.25, 0.35, 0.07, "sine");
          playTone(659.25, 0.45, 0.05, "triangle");
          state.latchPulses.push({
            x: node.x,
            y: node.y,
            progress: 0,
            color: linkedStrip && linkedStrip.requiredBend < 0 ? "#5ce6f2" : "#ffcf7d",
          });
        }
      }
    }
    hudLatches.textContent = `${activeCount}/${totalCount}`;
    updateThroughput();
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  function startGame() {
    if (state.mode === "playing") return;
    initAudio();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    state.mode = "playing";
    state.transitionAlpha = 0.85;
    state.flow = 100;
    if (waterGain && audioCtx) {
      waterGain.gain.setTargetAtTime(state.soundEnabled ? 0.035 * state.water.supply : 0, audioCtx.currentTime, 0.2);
    }
    state.timeRemaining = 120;
    hudLevel.textContent = String(state.level);
    hudScore.textContent = String(state.score);
    hudTime.textContent = formatTime(state.timeRemaining);
    titleScreen.classList.add("hidden");
    resultScreen.classList.add("hidden");
    hud.classList.remove("hidden");
    tutorialBar.classList.remove("hidden");
    hudState.textContent = "ACTIVE";
    hudFlow.textContent = `${state.flow}%`;
    updateStripHud();
    setTemperature(state.temperature);
  }

  function resetLevel(targetLevel = state.level) {
    state.level = targetLevel;
    state.score = targetLevel === 1 ? 0 : state.score;
    state.scoreAccum = 0;
    state.bumps = 0;
    if (targetLevel === 1) {
      state.scoreParts = { heat: 0, latch: 0, balance: 0, nav: 0 };
    }
    state.timeRemaining = targetLevel === 2 ? 90 : 120;
    state.temperature = 40;
    state.water.supply = 1.0;
    state.water.direction = 1;
    state.water.overflowRisk = 0;
    state.player.x = state.width * 0.14;
    state.player.y = state.height * 0.5;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.angle = 0;
    state.player.bumpFlash = 0;
    state.keys.clear();
    hudRisk.textContent = "0%";
    hudRisk.style.color = "#5ee3da";
    state.latchPulses = [];
    for (const strip of thermalStrips) {
      strip.bendTarget = 0;
      strip.bendCurrent = 0;
    }
    for (const node of nodes) {
      if (typeof node.threshold === "number") node.active = false;
    }
    dirBtn.textContent = "FLOW: FWD ▸";
    dirBtn.classList.remove("reverse");
    hudScore.textContent = String(state.score);
    hudLevel.textContent = String(state.level);
    hudTime.textContent = formatTime(state.timeRemaining);
    hudTime.style.color = "#e7bf78";
    levelBadge.textContent =
      state.level === 2
        ? "LEVEL 2 — ADVANCED MULTI-NODE AQUEDUCT"
        : "LEVEL 1 — STARTER STAGE";
    state.mode = "title";
    startGame();
  }

  function finishLevel(won, reason = "time") {
    if (state.mode !== "playing") return;
    state.mode = won ? "win" : "lose";
    state.keys.clear();

    if (won) {
      const distBonus = state.level === 2 ? 500 : 250;
      const timeBonus = Math.ceil(state.timeRemaining) * 5;
      const navBonus = Math.max(0, 200 - state.bumps * 10);
      state.scoreParts.balance += distBonus;
      state.scoreParts.nav += navBonus;
      state.score += distBonus + timeBonus + navBonus;
      hudScore.textContent = String(state.score);
      resultEyebrow.textContent = `LEVEL ${state.level} COMPLETE`;
      resultTitle.innerHTML = "OBJECTIVE <span>ACHIEVED</span>";
      resultSummary.textContent = `Latches: +${state.scoreParts.latch} · Heat: +${state.scoreParts.heat} · Balance: +${state.scoreParts.balance} · Nav: +${state.scoreParts.nav} · Time: +${timeBonus}`;
      hudState.textContent = "COMPLETE";
      nextLevelBtn.style.display = state.level === 1 ? "inline-block" : "none";
    } else if (reason === "overflow") {
      resultEyebrow.textContent = `LEVEL ${state.level} FAILED`;
      resultTitle.innerHTML = "CHUTE <span>OVERFLOW</span>";
      resultSummary.textContent =
        "Unbalanced distribution and blocked floodgates caused aqueduct overflow. Rebalance C1/C2 and lower supply to keep risk under 100%.";
      hudState.textContent = "OVERFLOW";
      nextLevelBtn.style.display = "none";
    } else {
      resultEyebrow.textContent = `LEVEL ${state.level} FAILED`;
      resultTitle.innerHTML = "TIME <span>EXPIRED</span>";
      resultSummary.textContent =
        "The aqueduct timer ran out before all required latches and output chutes were balanced.";
      hudState.textContent = "FAILED";
      nextLevelBtn.style.display = "none";
    }

    resultScore.textContent = String(state.score);
    resultScreen.classList.remove("hidden");
  }

  function returnToTitle() {
    state.mode = "title";
    titleScreen.classList.remove("hidden");
    resultScreen.classList.add("hidden");
    hud.classList.add("hidden");
    tutorialBar.classList.add("hidden");
  }

  function update(dt) {
    state.time += dt;

    for (const p of state.particles) {
      const canal = canals[p.canalIndex];
      const flowMult = getCanalFlowMultiplier(canal) * state.water.supply;
      p.t += canal.flowSpeed * p.speed * flowMult * state.water.direction * dt;
      if (p.t >= 1) p.t -= 1;
      if (p.t < 0) p.t += 1;
    }

    for (const m of state.mist) {
      m.x += m.speed * dt;
      if (m.x > 1.15) m.x = -0.15;
    }

    // Smoothly animate thermal strip bending
    const bendLerp = 1 - Math.exp(-10 * dt);
    for (const strip of thermalStrips) {
      strip.bendCurrent += (strip.bendTarget - strip.bendCurrent) * bendLerp;
    }

    // Advance latch activation shockwave rings
    for (let i = state.latchPulses.length - 1; i >= 0; i--) {
      state.latchPulses[i].progress += dt * 1.65;
      if (state.latchPulses[i].progress >= 1) {
        state.latchPulses.splice(i, 1);
      }
    }

    // Advance dynamic silted floodgate locks
    let gateChanged = false;
    for (const g of floodgates) {
      const cyclePos = ((state.time + g.phase) % g.period) / g.period;
      g.warning = cyclePos > 0.44 && cyclePos <= 0.58;
      const shouldClose = cyclePos > 0.58;
      if (shouldClose !== g.closed) {
        g.closed = shouldClose;
        gateChanged = true;
        if (state.mode === "playing") {
          playTone(shouldClose ? 150 : 210, 0.22, 0.045, "sawtooth");
        }
      }
      const target = g.closed ? 1 : 0;
      g.anim += (target - g.anim) * (1 - Math.exp(-6 * dt));
    }
    if (state.transitionAlpha > 0) {
      state.transitionAlpha = Math.max(0, state.transitionAlpha - dt * 1.4);
    }
    if (gateChanged && state.mode === "playing") {
      updateThroughput();
    }

    if (state.mode === "playing") {
      updatePlayer(dt);

      if (state.timeRemaining > 0) {
        state.timeRemaining = Math.max(0, state.timeRemaining - dt);
        hudTime.textContent = formatTime(state.timeRemaining);
        hudTime.style.color = state.timeRemaining <= 20 ? "#ff7b54" : "#e7bf78";
        if (state.timeRemaining === 0) {
          finishLevel(false, "time");
        }
      }

      // Track overflow risk from unbalanced chutes, blocked gates & high supply
      const maxShare = Math.max(state.water.chute1, state.water.chute2);
      const closedGates = floodgates.filter((g) => g.closed).length;
      let riskRate = -9; // safe drain when balanced
      if (maxShare > 72) riskRate = 10 + (maxShare - 72) * 0.6;
      else if (closedGates >= 2 && state.water.supply > 1.1) riskRate = 8;

      state.water.overflowRisk = Math.max(
        0,
        Math.min(100, state.water.overflowRisk + riskRate * dt)
      );
      const riskInt = Math.round(state.water.overflowRisk);
      hudRisk.textContent = `${riskInt}%`;
      hudRisk.style.color =
        riskInt >= 65 ? "#ff6b4a" : riskInt >= 35 ? "#e7bf78" : "#5ee3da";

      if (state.water.overflowRisk >= 100) {
        finishLevel(false, "overflow");
      }

      // Live scoring: accurate heat control & balanced water throughput
      state.scoreAccum += dt;
      if (state.scoreAccum >= 1) {
        state.scoreAccum -= 1;
        const targetTemp = state.level === 2 ? 130 : 75;
        if (Math.abs(state.temperature - targetTemp) <= 15) {
          state.score += 10;
          state.scoreParts.heat += 10;
        }
        if (Math.abs(state.water.chute1 - 50) <= 10) {
          state.score += 15;
          state.scoreParts.balance += 15;
        }
        hudScore.textContent = String(state.score);
      }
    }
  }

  function updatePlayer(dt) {
    const p = state.player;
    const keys = state.keys;

    let ix = 0;
    let iy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) ix -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) ix += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) iy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) iy += 1;

    // Normalize diagonal input
    if (ix !== 0 && iy !== 0) {
      const inv = 1 / Math.SQRT2;
      ix *= inv;
      iy *= inv;
    }

    // Smooth acceleration & damping
    p.vx += ix * p.accel * dt;
    p.vy += iy * p.accel * dt;

    const damping = Math.exp(-p.drag * dt);
    if (ix === 0) p.vx *= damping;
    if (iy === 0) p.vy *= damping;

    const speed = Math.hypot(p.vx, p.vy);
    if (speed > p.maxSpeed) {
      const scale = p.maxSpeed / speed;
      p.vx *= scale;
      p.vy *= scale;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (speed > 12) {
      p.angle = Math.atan2(p.vy, p.vx);
    }

    // Screen boundary restrictions
    const margin = p.radius + 8;
    if (p.x < margin) {
      p.x = margin;
      if (p.vx < 0) p.vx = 0;
    } else if (p.x > state.width - margin) {
      p.x = state.width - margin;
      if (p.vx > 0) p.vx = 0;
    }

    if (p.y < margin) {
      p.y = margin;
      if (p.vy < 0) p.vy = 0;
    } else if (p.y > state.height - margin) {
      p.y = state.height - margin;
      if (p.vy > 0) p.vy = 0;
    }

    if (p.bumpFlash > 0) p.bumpFlash = Math.max(0, p.bumpFlash - dt * 4);
    resolvePlayerCollisions();
  }

  function pushOutFromCircle(p, cx, cy, cr) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const dist = Math.hypot(dx, dy);
    const minDist = p.radius + cr;
    if (dist < minDist && dist > 0.0001) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      p.x += nx * overlap;
      p.y += ny * overlap;
      const vn = p.vx * nx + p.vy * ny;
      if (vn < 0) {
        p.vx -= vn * nx;
        p.vy -= vn * ny;
      }
      if (p.bumpFlash < 0.2) state.bumps += 1;
      p.bumpFlash = 1;
    }
  }

  function resolvePlayerCollisions() {
    const p = state.player;
    const { width, height } = state;

    // 1. Circuit components (nodes & latches)
    for (const node of nodes) {
      if (node.type === "chute") continue;
      const np = toPx(node);
      const nr =
        node.type === "intake"
          ? 22
          : node.type === "collector"
          ? 18
          : node.type === "thermal"
          ? 14
          : 12;
      pushOutFromCircle(p, np.x, np.y, nr);
    }

    // 2. Output chute housings
    for (const id of ["out1", "out2"]) {
      const cp = toPx(nodeMap[id]);
      pushOutFromCircle(p, cp.x, cp.y, 26);
    }

    // 3. Silt island environment obstacles (approximate ellipse boundary)
    for (const isl of islands) {
      const cx = isl.x * width;
      const cy = isl.y * height;
      const rx = isl.rx * width * 0.78 + p.radius;
      const ry = isl.ry * height * 0.78 + p.radius;
      const cos = Math.cos(-isl.rot);
      const sin = Math.sin(-isl.rot);
      const lx = (p.x - cx) * cos - (p.y - cy) * sin;
      const ly = (p.x - cx) * sin + (p.y - cy) * cos;
      const norm = Math.hypot(lx / rx, ly / ry);
      if (norm < 1 && norm > 0.0001) {
        const scale = 1 / norm;
        const nlx = lx * scale;
        const nly = ly * scale;
        const invCos = Math.cos(isl.rot);
        const invSin = Math.sin(isl.rot);
        p.x = cx + nlx * invCos - nly * invSin;
        p.y = cy + nlx * invSin + nly * invCos;
        if (p.bumpFlash < 0.2) state.bumps += 1;
      p.bumpFlash = 1;
      }
    }

    // 4. Thermal strips (sampled quadratic Bezier solid barrier)
    for (const strip of thermalStrips) {
      const { a, b, cx, cy } = getStripGeometry(strip);
      for (let s = 1; s < 10; s++) {
        const t = s / 10;
        const u = 1 - t;
        const sx = u * u * a.x + 2 * u * t * cx + t * t * b.x;
        const sy = u * u * a.y + 2 * u * t * cy + t * t * b.y;
        pushOutFromCircle(p, sx, sy, 6);
      }
    }

    // 5. Closed silted floodgate locks
    for (const g of floodgates) {
      if (g.anim > 0.5) {
        pushOutFromCircle(p, g.x * width, g.y * height, 18);
      }
    }
  }

  function drawBackground() {
    const { width, height } = state;

    // Deep teal-to-verdigris delta basin backdrop
    const bgGrad = ctx.createRadialGradient(
      width * 0.48,
      height * 0.48,
      Math.min(width, height) * 0.08,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    bgGrad.addColorStop(0, "#193a44");
    bgGrad.addColorStop(0.45, "#0f252d");
    bgGrad.addColorStop(1, "#071217");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle engineering blueprint grid
    ctx.save();
    ctx.strokeStyle = "rgba(92, 173, 166, 0.06)";
    ctx.lineWidth = 1;
    const grid = 48;
    for (let x = 0; x < width; x += grid) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += grid) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.restore();

    // Soft atmospheric silt islands with stone terrace rings
    ctx.save();
    for (const isl of islands) {
      const cx = isl.x * width;
      const cy = isl.y * height;
      const rx = isl.rx * width;
      const ry = isl.ry * height;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(isl.rot);

      ctx.fillStyle = "rgba(18, 42, 46, 0.85)";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(74, 163, 154, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.82, ry * 0.78, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "rgba(42, 74, 72, 0.35)";
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.52, ry * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
    ctx.restore();
  }

  function drawCanals() {
    const { time } = state;

    for (const canal of canals) {
      const { p0, p1, p2, p3 } = getCanalControlPoints(canal);
      const rimColor = canal.metal === "brass" ? "#c99b4f" : "#bf6942";
      const rimHighlight = canal.metal === "brass" ? "#efd295" : "#eb9d75";

      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Drop shadow under aqueduct channel
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y + 4);
      ctx.bezierCurveTo(p1.x, p1.y + 4, p2.x, p2.y + 4, p3.x, p3.y + 4);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.42)";
      ctx.lineWidth = canal.width + 12;
      ctx.stroke();

      // Outer bimetallic rim
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = canal.width + 8;
      ctx.stroke();

      // Subtle inner bevel highlight
      ctx.strokeStyle = rimHighlight;
      ctx.lineWidth = canal.width + 4;
      ctx.globalAlpha = 0.25;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Dark stone trough
      ctx.strokeStyle = "#0b2229";
      ctx.lineWidth = canal.width + 1;
      ctx.stroke();

      // Flowing water body
      const flowMult = getCanalFlowMultiplier(canal);
      const wGrad = ctx.createLinearGradient(p0.x, p0.y, p3.x, p3.y);
      if (flowMult > 1) {
        wGrad.addColorStop(0, "#1d7a80");
        wGrad.addColorStop(0.5, "#50d6ce");
        wGrad.addColorStop(1, "#299ba1");
      } else {
        wGrad.addColorStop(0, "#155a61");
        wGrad.addColorStop(0.5, "#33a3a0");
        wGrad.addColorStop(1, "#1e7a80");
      }
      ctx.strokeStyle = wGrad;
      ctx.lineWidth = canal.width - 4;
      ctx.stroke();

      // Animated dashed current sheen (scales with supply & direction)
      ctx.strokeStyle =
        state.water.direction < 0
          ? "rgba(255, 198, 150, 0.30)"
          : "rgba(170, 245, 240, 0.30)";
      ctx.lineWidth = Math.max(2, canal.width * 0.2);
      ctx.setLineDash([12, 18]);
      ctx.lineDashOffset =
        -time *
        55 *
        canal.flowSpeed *
        2.2 *
        flowMult *
        state.water.supply *
        state.water.direction;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
    }
  }

  function drawThermalStrips() {
    const { time } = state;

    for (let i = 0; i < thermalStrips.length; i++) {
      const strip = thermalStrips[i];
      const { a, b, cx, cy, nx, ny } = getStripGeometry(strip);
      const isSelected = state.mode === "playing" && i === state.selectedStrip;
      const isHot = strip.mode === "hot";
      const glow = 0.55 + Math.sin(time * 3 + (isHot ? 0 : Math.PI)) * 0.25;

      // Dynamic color tint based on bend direction
      let stripColor = isHot
        ? `rgba(255, 146, 72, ${glow})`
        : `rgba(82, 214, 224, ${glow})`;
      if (strip.bendTarget > 0.5) stripColor = "#ff914d";
      else if (strip.bendTarget < -0.5) stripColor = "#5ce6f2";

      ctx.save();
      ctx.lineCap = "round";

      // Selection halo
      if (isSelected) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(cx, cy, b.x, b.y);
        ctx.strokeStyle = "rgba(247, 215, 140, 0.35)";
        ctx.lineWidth = 20;
        ctx.stroke();
      }

      // Outer bimetallic casing rail
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(cx, cy, b.x, b.y);
      ctx.strokeStyle = isSelected ? "#e7bf78" : "rgba(12, 20, 24, 0.88)";
      ctx.lineWidth = isSelected ? 12 : 10;
      ctx.stroke();

      // Secondary copper/brass bimetallic inner band
      ctx.strokeStyle = "#16262c";
      ctx.lineWidth = 8;
      ctx.stroke();

      // Glowing thermal conductor strip
      ctx.strokeStyle = stripColor;
      ctx.lineWidth = 4;
      ctx.shadowColor = strip.bendTarget < -0.5 ? "#3ce2f0" : "#ff7b36";
      ctx.shadowBlur = isSelected ? 18 : 10;
      ctx.stroke();

      // Animated thermal pulse ticks
      ctx.strokeStyle = strip.bendTarget < -0.5 ? "#d8fbff" : "#ffe1b8";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 20]);
      ctx.lineDashOffset = -time * (strip.bendTarget < -0.5 ? -40 : 42);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

      // Compact midpoint state badge
      // Advance dynamic silted floodgate locks
    let gateChanged = false;
    for (const g of floodgates) {
      const cyclePos = ((state.time + g.phase) % g.period) / g.period;
      g.warning = cyclePos > 0.44 && cyclePos <= 0.58;
      const shouldClose = cyclePos > 0.58;
      if (shouldClose !== g.closed) {
        g.closed = shouldClose;
        gateChanged = true;
        if (state.mode === "playing") {
          playTone(shouldClose ? 150 : 210, 0.22, 0.045, "sawtooth");
        }
      }
      const target = g.closed ? 1 : 0;
      g.anim += (target - g.anim) * (1 - Math.exp(-6 * dt));
    }
    if (state.transitionAlpha > 0) {
      state.transitionAlpha = Math.max(0, state.transitionAlpha - dt * 1.4);
    }
    if (gateChanged && state.mode === "playing") {
      updateThroughput();
    }

    if (state.mode === "playing") {
        const mx = 0.25 * a.x + 0.5 * cx + 0.25 * b.x;
        const my = 0.25 * a.y + 0.5 * cy + 0.25 * b.y;
        const lx = mx + nx * 16;
        const ly = my + ny * 16;
        const aligned = strip.bendTarget === strip.requiredBend;
        const reqSymbol = strip.requiredBend > 0 ? "+" : "-";
        const tag =
          strip.bendTarget > 0.5
            ? `${strip.id} +${aligned ? " ✓" : ""}`
            : strip.bendTarget < -0.5
            ? `${strip.id} -${aligned ? " ✓" : ""}`
            : `${strip.id} [${reqSymbol}]`;

        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const w = ctx.measureText(tag).width + 10;
        ctx.fillStyle = isSelected
          ? "rgba(231, 191, 120, 0.92)"
          : aligned
          ? "rgba(42, 138, 128, 0.92)"
          : "rgba(11, 22, 27, 0.82)";
        ctx.beginPath();
        ctx.roundRect(lx - w * 0.5, ly - 9, w, 18, 4);
        ctx.fill();

        ctx.fillStyle = isSelected ? "#0e1d22" : aligned ? "#f3ede0" : "#dbe9eb";
        ctx.fillText(tag, lx, ly + 0.5);
      }

      ctx.restore();
    }
  }

  function drawFlowParticles() {
    ctx.save();
    for (const p of state.particles) {
      const canal = canals[p.canalIndex];
      const { p0, p1, p2, p3 } = getCanalControlPoints(canal);
      const pos = cubicPoint(p0, p1, p2, p3, p.t);
      const laneOffset = p.lane * canal.width;

      ctx.fillStyle = "rgba(204, 252, 248, 0.72)";
      ctx.beginPath();
      ctx.arc(pos.x, pos.y + laneOffset, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOutputChutes() {
    const { time, width } = state;
    const chutes = [nodeMap.out1, nodeMap.out2];
    const shares = [state.water.chute1, state.water.chute2];

    for (let i = 0; i < chutes.length; i++) {
      const c = toPx(chutes[i]);
      const share = shares[i];
      const fillRatio = share / 100;
      const chuteW = Math.max(44, width * 0.055);
      const chuteH = 54;
      const accent = i === 0 ? "#e2b462" : "#d97a4f";
      const glowPulse = (0.2 + fillRatio * 0.35) + Math.sin(time * 3.2 + i * 1.4) * 0.1;

      ctx.save();

      // Spillway glow basin (scales with share)
      const glowGrad = ctx.createRadialGradient(
        c.x + 18,
        c.y,
        6,
        c.x + 18,
        c.y,
        chuteH * (0.85 + fillRatio * 0.6)
      );
      glowGrad.addColorStop(0, `rgba(98, 224, 218, ${glowPulse})`);
      glowGrad.addColorStop(1, "rgba(98, 224, 218, 0)");
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(c.x + 18, c.y, chuteH * (0.85 + fillRatio * 0.6), 0, Math.PI * 2);
      ctx.fill();

      // Chute housing
      ctx.fillStyle = "#12262e";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(c.x - chuteW * 0.45, c.y - chuteH * 0.5, chuteW, chuteH, 10);
      ctx.fill();
      ctx.stroke();

      // Active water discharge bar (height scales with share)
      const barH = Math.max(6, (chuteH - 14) * fillRatio);
      ctx.fillStyle = Math.abs(share - 50) <= 10 ? "#5ee3da" : "#3ba8a8";
      ctx.fillRect(
        c.x - chuteW * 0.25,
        c.y + chuteH * 0.5 - 7 - barH,
        chuteW * 0.72,
        barH
      );

      // Chute label & live supply percentage
      ctx.fillStyle = accent;
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(chutes[i].label, c.x + 4, c.y - chuteH * 0.5 - 8);

      ctx.fillStyle = "#f3ede0";
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(`${share}%`, c.x + 4, c.y + chuteH * 0.5 + 15);

      ctx.restore();
    }
  }

  function drawCircuitNodes() {
    const { time } = state;

    for (const node of nodes) {
      if (node.type === "chute") continue;
      const p = toPx(node);
      const pulse = 1 + Math.sin(time * 2.8 + node.x * 10) * 0.08;

      let radius = 12;
      let ringColor = "#d4a459";
      let coreColor = "#4fd1c5";

      if (node.type === "intake") {
        radius = 22;
        ringColor = "#e7bf78";
        coreColor = "#5ee3da";
      } else if (node.type === "collector") {
        radius = 18;
        ringColor = "#c86d44";
        coreColor = "#70e6de";
      } else if (node.type === "thermal") {
        radius = 14;
        ringColor = "#ff9d5c";
        coreColor = "#ffd08a";
      } else if (node.type === "relay") {
        radius = 13;
        ringColor = "#c86d44";
        coreColor = "#60d8d2";
      }

      const isLatch = typeof node.threshold === "number";
      const isActive = !isLatch || node.active;

      ctx.save();

      // Ambient glow ring
      if (isActive) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 1.48 * pulse, 0, Math.PI * 2);
        ctx.fillStyle =
          node.type === "thermal"
            ? "rgba(255, 148, 77, 0.22)"
            : "rgba(79, 209, 197, 0.18)";
        ctx.fill();
      }

      // Outer bimetallic collar
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? "#10232a" : "#0b1418";
      ctx.fill();
      ctx.strokeStyle = isActive ? ringColor : "#394d54";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Inner circuit core
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = isActive ? coreColor : "#25383e";
      ctx.fill();

      // Latch temperature threshold indicator (plus prerequisite if locked by sequence)
      if (isLatch) {
        const prereqNode = node.requires ? nodeMap[node.requires] : null;
        const tag =
          !isActive && prereqNode && !prereqNode.active
            ? `${node.threshold}° ← ${prereqNode.label}`
            : `${node.threshold}°`;
        ctx.fillStyle = isActive ? "#f3ede0" : "rgba(158, 179, 184, 0.72)";
        ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(tag, p.x, p.y - radius - 6);
      }

      // Label below intake / collectors
      if (node.type === "intake" || node.type === "collector") {
        ctx.fillStyle = isActive
          ? "rgba(243, 237, 224, 0.85)"
          : "rgba(158, 179, 184, 0.55)";
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText(node.label, p.x, p.y + radius + 14);
      }

      ctx.restore();
    }
  }

  function drawMistAndVignette() {
    const { width, height } = state;

    ctx.save();
    for (const m of state.mist) {
      const mx = m.x * width;
      const my = m.y * height;
      const grad = ctx.createRadialGradient(mx, my, 4, mx, my, m.r);
      grad.addColorStop(0, `rgba(140, 228, 222, ${m.alpha})`);
      grad.addColorStop(1, "rgba(140, 228, 222, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle edge vignette to focus the delta
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.34,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(3, 10, 14, 0.52)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  function drawPlayer() {
    if (state.mode !== "playing") return;
    const p = state.player;
    const speed = Math.hypot(p.vx, p.vy);
    const pulse = 1 + Math.sin(state.time * 5) * 0.08;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Outer ambient glow
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, p.radius * 2.4 * pulse);
    glow.addColorStop(0, "rgba(231, 191, 120, 0.38)");
    glow.addColorStop(1, "rgba(231, 191, 120, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 2.4 * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Rotate directional cursor chassis
    ctx.rotate(p.angle);

    // Subtle wake/thruster glow when moving
    if (speed > 20) {
      const wakeLen = Math.min(22, speed * 0.06);
      ctx.fillStyle = "rgba(94, 227, 218, 0.55)";
      ctx.beginPath();
      ctx.moveTo(-p.radius * 0.7, -5);
      ctx.lineTo(-p.radius * 0.7 - wakeLen, 0);
      ctx.lineTo(-p.radius * 0.7, 5);
      ctx.closePath();
      ctx.fill();
    }

    // Bimetallic outer ring (flashes copper-red on collision)
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#12262e";
    ctx.fill();
    ctx.strokeStyle = p.bumpFlash > 0.15 ? "#ff7b54" : "#e7bf78";
    ctx.lineWidth = p.bumpFlash > 0.15 ? 4 : 3;
    ctx.stroke();

    // Directional brass nose
    ctx.beginPath();
    ctx.moveTo(p.radius + 7, 0);
    ctx.lineTo(p.radius - 4, -7);
    ctx.lineTo(p.radius - 4, 7);
    ctx.closePath();
    ctx.fillStyle = "#f2d291";
    ctx.fill();

    // Inner glowing core
    ctx.beginPath();
    ctx.arc(0, 0, p.radius * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = "#5ee3da";
    ctx.fill();

    ctx.restore();
  }

  function drawLatchPulses() {
    ctx.save();
    for (const pulse of state.latchPulses) {
      const px = pulse.x * state.width;
      const py = pulse.y * state.height;
      const r = 14 + pulse.progress * 44;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.strokeStyle = pulse.color;
      ctx.globalAlpha = 1 - pulse.progress;
      ctx.lineWidth = 3 * (1 - pulse.progress * 0.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFloodgates() {
    const { width, height } = state;

    for (const g of floodgates) {
      const gx = g.x * width;
      const gy = g.y * height;
      const gateW = 28;
      const gateH = 26;

      ctx.save();
      ctx.translate(gx, gy);

      // Gate warning halo right before locking shut
      if (g.warning && !g.closed) {
        const wPulse = 0.35 + Math.sin(state.time * 12) * 0.25;
        ctx.fillStyle = `rgba(255, 165, 70, ${wPulse})`;
        ctx.beginPath();
        ctx.arc(0, 0, 24, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gate frame
      ctx.strokeStyle = g.closed ? "#c9744d" : g.warning ? "#ffb35c" : "#4aa39a";
      ctx.lineWidth = 2;
      ctx.strokeRect(-gateW * 0.5, -gateH * 0.5, gateW, gateH);

      // Animated sliding silted sluice door
      const doorH = gateH * g.anim;
      if (doorH > 1) {
        ctx.fillStyle = "rgba(138, 92, 62, 0.9)";
        ctx.fillRect(-gateW * 0.5 + 2, -gateH * 0.5 + 2, gateW - 4, doorH - 2);
      }

      // Status tag
      ctx.fillStyle = g.closed ? "#ff9b70" : "rgba(120, 224, 214, 0.78)";
      ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(g.closed ? `${g.id} LOCK` : `${g.id} OPEN`, 0, -gateH * 0.5 - 5);

      ctx.restore();
    }
  }

  function render() {
    drawBackground();
    drawCanals();
    drawThermalStrips();
    drawFlowParticles();
    drawFloodgates();
    drawOutputChutes();
    drawCircuitNodes();
    drawLatchPulses();
    drawPlayer();
    drawMistAndVignette();

    // Smooth level transition fade curtain
    if (state.transitionAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(8, 18, 23, ${state.transitionAlpha})`;
      ctx.fillRect(0, 0, state.width, state.height);
      ctx.restore();
    }
  }

  function loop(timestamp) {
    if (!state.lastFrame) state.lastFrame = timestamp;
    const dt = Math.min((timestamp - state.lastFrame) / 1000, 0.05);
    state.lastFrame = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function init() {
    resize();
    seedEffects();

    window.addEventListener("resize", resize);
    startBtn.addEventListener("click", startGame);
    menuBtn.addEventListener("click", returnToTitle);
    replayBtn.addEventListener("click", () => resetLevel(state.level));
    nextLevelBtn.addEventListener("click", () => resetLevel(2));
    resultMenuBtn.addEventListener("click", returnToTitle);
    dirBtn.addEventListener("click", toggleFlowDirection);
    soundBtn.addEventListener("click", toggleSound);
    restartBtn.addEventListener("click", () => resetLevel(state.level));
    tempSlider.addEventListener("input", () => {
      setTemperature(Number(tempSlider.value));
    });

    window.addEventListener("keydown", (event) => {
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(
          event.code
        )
      ) {
        event.preventDefault();
      }

      if (state.mode === "title" && (event.key === "Enter" || event.key === " ")) {
        startGame();
      } else if (state.mode === "playing") {
        if (event.key === "Escape") {
          state.keys.clear();
          returnToTitle();
        } else if (event.code === "Tab") {
          const dir = event.shiftKey ? -1 : 1;
          state.selectedStrip =
            (state.selectedStrip + dir + thermalStrips.length) % thermalStrips.length;
          updateStripHud();
        } else if (event.key >= "1" && event.key <= String(thermalStrips.length)) {
          state.selectedStrip = Number(event.key) - 1;
          updateStripHud();
        } else if (event.code === "KeyQ") {
          bendSelectedStrip(-1);
        } else if (event.code === "KeyE") {
          bendSelectedStrip(1);
        } else if (event.code === "Space" || event.code === "Enter") {
          cycleStripBend(state.selectedStrip);
        } else if (event.key === "[" || event.key === "-") {
          setTemperature(state.temperature - 5);
        } else if (event.key === "]" || event.key === "=") {
          setTemperature(state.temperature + 5);
        } else if (event.code === "KeyF") {
          toggleFlowDirection();
        } else if (event.code === "KeyM") {
          toggleSound();
        } else if (event.code === "KeyR") {
          resetLevel(state.level);
        } else if (event.code === "KeyZ") {
          state.water.supply = Math.max(0.2, +(state.water.supply - 0.1).toFixed(1));
          updateThroughput();
        } else if (event.code === "KeyX") {
          state.water.supply = Math.min(1.5, +(state.water.supply + 0.1).toFixed(1));
          updateThroughput();
        }
      }

      state.keys.add(event.code);
    });

    canvas.addEventListener("click", (event) => {
      if (state.mode !== "playing") return;
      const rect = canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const hitIndex = findStripAtPoint(px, py);
      if (hitIndex !== -1) {
        if (hitIndex === state.selectedStrip) {
          cycleStripBend(hitIndex);
        } else {
          state.selectedStrip = hitIndex;
          updateStripHud();
        }
      }
    });

    window.addEventListener("keyup", (event) => {
      state.keys.delete(event.code);
    });

    window.addEventListener("blur", () => {
      state.keys.clear();
    });

    requestAnimationFrame(loop);
  }

  init();
})();
