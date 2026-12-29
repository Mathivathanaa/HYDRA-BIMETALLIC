(() => {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const titleScreen = document.getElementById("title-screen");
  const startBtn = document.getElementById("start-btn");
  const menuBtn = document.getElementById("menu-btn");
  const hud = document.getElementById("hud");
  const hudState = document.getElementById("hud-state");
  const hudFlow = document.getElementById("hud-flow");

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
    keys: new Set(),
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
      initialized: false,
    },
  };

  // Circuit nodes (normalized 0..1 coordinates) forming the braided delta network
  const nodes = [
    // Intake
    { id: "in", x: 0.05, y: 0.50, type: "intake", label: "INTAKE" },

    // Tier 1 split
    { id: "n1", x: 0.21, y: 0.27, type: "junction", label: "A1" },
    { id: "n2", x: 0.23, y: 0.50, type: "relay", label: "B1" },
    { id: "n3", x: 0.21, y: 0.73, type: "junction", label: "C1" },

    // Tier 2 braids
    { id: "n4", x: 0.41, y: 0.20, type: "thermal", label: "T1" },
    { id: "n5", x: 0.44, y: 0.40, type: "junction", label: "A2" },
    { id: "n6", x: 0.44, y: 0.60, type: "junction", label: "C2" },
    { id: "n7", x: 0.41, y: 0.80, type: "thermal", label: "T2" },

    // Tier 3 braids
    { id: "n8", x: 0.64, y: 0.28, type: "relay", label: "A3" },
    { id: "n9", x: 0.62, y: 0.50, type: "thermal", label: "T3" },
    { id: "n10", x: 0.64, y: 0.72, type: "relay", label: "C3" },

    // Collector manifolds feeding the two output chutes
    { id: "m1", x: 0.80, y: 0.34, type: "collector", label: "M1" },
    { id: "m2", x: 0.80, y: 0.66, type: "collector", label: "M2" },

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
    { from: "n1", to: "n4", mode: "hot", label: "CU+" },
    { from: "n4", to: "n8", mode: "hot", label: "CU+" },
    { from: "n3", to: "n7", mode: "cold", label: "BR-" },
    { from: "n7", to: "n10", mode: "cold", label: "BR-" },
    { from: "n5", to: "n6", mode: "hot", label: "BRIDGE" },
    { from: "n8", to: "n9", mode: "cold", label: "" },
    { from: "n9", to: "n10", mode: "hot", label: "" },
  ];

  // Silt islands tucked between braided channels
  const islands = [
    { x: 0.31, y: 0.36, rx: 0.065, ry: 0.048, rot: -0.18 },
    { x: 0.31, y: 0.64, rx: 0.068, ry: 0.050, rot: 0.14 },
    { x: 0.53, y: 0.30, rx: 0.062, ry: 0.042, rot: 0.12 },
    { x: 0.53, y: 0.50, rx: 0.058, ry: 0.045, rot: -0.05 },
    { x: 0.53, y: 0.70, rx: 0.062, ry: 0.042, rot: -0.12 },
    { x: 0.72, y: 0.50, rx: 0.068, ry: 0.060, rot: 0.0 },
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

  function startGame() {
    if (state.mode === "playing") return;
    state.mode = "playing";
    state.flow = 100;
    titleScreen.classList.add("hidden");
    hud.classList.remove("hidden");
    hudState.textContent = "ACTIVE";
    hudFlow.textContent = `${state.flow}%`;
  }

  function returnToTitle() {
    state.mode = "title";
    titleScreen.classList.remove("hidden");
    hud.classList.add("hidden");
  }

  function update(dt) {
    state.time += dt;

    for (const p of state.particles) {
      const canal = canals[p.canalIndex];
      p.t += canal.flowSpeed * p.speed * dt;
      if (p.t >= 1) {
        p.t -= 1;
      }
    }

    for (const m of state.mist) {
      m.x += m.speed * dt;
      if (m.x > 1.15) m.x = -0.15;
    }

    if (state.mode === "playing") {
      updatePlayer(dt);

      const pulse = Math.round(97 + Math.sin(state.time * 1.8) * 3);
      if (pulse !== state.flow) {
        state.flow = pulse;
        hudFlow.textContent = `${state.flow}%`;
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
      const wGrad = ctx.createLinearGradient(p0.x, p0.y, p3.x, p3.y);
      wGrad.addColorStop(0, "#155a61");
      wGrad.addColorStop(0.5, "#33a3a0");
      wGrad.addColorStop(1, "#1e7a80");
      ctx.strokeStyle = wGrad;
      ctx.lineWidth = canal.width - 4;
      ctx.stroke();

      // Animated dashed current sheen
      ctx.strokeStyle = "rgba(170, 245, 240, 0.26)";
      ctx.lineWidth = Math.max(2, canal.width * 0.2);
      ctx.setLineDash([12, 18]);
      ctx.lineDashOffset = -time * 55 * canal.flowSpeed * 2.2;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.restore();
    }
  }

  function drawThermalStrips() {
    const { time } = state;

    for (const strip of thermalStrips) {
      const a = toPx(nodeMap[strip.from]);
      const b = toPx(nodeMap[strip.to]);
      const isHot = strip.mode === "hot";
      const glow = 0.55 + Math.sin(time * 3 + (isHot ? 0 : Math.PI)) * 0.25;

      ctx.save();
      ctx.lineCap = "butt";

      // Casing rail
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.strokeStyle = "rgba(12, 20, 24, 0.85)";
      ctx.lineWidth = 10;
      ctx.stroke();

      // Glowing thermal conductor strip
      ctx.strokeStyle = isHot
        ? `rgba(255, 146, 72, ${glow})`
        : `rgba(82, 214, 224, ${glow})`;
      ctx.lineWidth = 4;
      ctx.shadowColor = isHot ? "#ff7b36" : "#3ce2f0";
      ctx.shadowBlur = 12;
      ctx.stroke();

      // Animated thermal pulse ticks
      ctx.strokeStyle = isHot ? "#ffe1b8" : "#d8fbff";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 20]);
      ctx.lineDashOffset = -time * (isHot ? 42 : -36);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.shadowBlur = 0;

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

    for (let i = 0; i < chutes.length; i++) {
      const c = toPx(chutes[i]);
      const chuteW = Math.max(44, width * 0.055);
      const chuteH = 54;
      const accent = i === 0 ? "#e2b462" : "#d97a4f";
      const glowPulse = 0.35 + Math.sin(time * 3.2 + i * 1.4) * 0.15;

      ctx.save();

      // Spillway glow basin
      const glowGrad = ctx.createRadialGradient(
        c.x + 18,
        c.y,
        6,
        c.x + 18,
        c.y,
        chuteH * 1.15
      );
      glowGrad.addColorStop(0, `rgba(98, 224, 218, ${glowPulse})`);
      glowGrad.addColorStop(1, "rgba(98, 224, 218, 0)");
      ctx.fillStyle = glowGrad;
      ctx.beginPath();
      ctx.arc(c.x + 18, c.y, chuteH * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Chute housing
      ctx.fillStyle = "#12262e";
      ctx.strokeStyle = accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(c.x - chuteW * 0.45, c.y - chuteH * 0.5, chuteW, chuteH, 10);
      ctx.fill();
      ctx.stroke();

      // Active water discharge bar
      ctx.fillStyle = "#52d1cc";
      ctx.fillRect(c.x - chuteW * 0.25, c.y - 12, chuteW * 0.72, 24);

      // Chute label
      ctx.fillStyle = accent;
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(chutes[i].label, c.x + 4, c.y - chuteH * 0.5 - 8);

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

      ctx.save();

      // Ambient glow ring
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 1.45 * pulse, 0, Math.PI * 2);
      ctx.fillStyle =
        node.type === "thermal"
          ? "rgba(255, 148, 77, 0.14)"
          : "rgba(79, 209, 197, 0.13)";
      ctx.fill();

      // Outer bimetallic collar
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#10232a";
      ctx.fill();
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Inner circuit core
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = coreColor;
      ctx.fill();

      // Label below intake / collectors
      if (node.type === "intake" || node.type === "collector") {
        ctx.fillStyle = "rgba(243, 237, 224, 0.85)";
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

    // Bimetallic outer ring
    ctx.beginPath();
    ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#12262e";
    ctx.fill();
    ctx.strokeStyle = "#e7bf78";
    ctx.lineWidth = 3;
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

  function render() {
    drawBackground();
    drawCanals();
    drawThermalStrips();
    drawFlowParticles();
    drawOutputChutes();
    drawCircuitNodes();
    drawPlayer();
    drawMistAndVignette();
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

    window.addEventListener("keydown", (event) => {
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)
      ) {
        event.preventDefault();
      }

      if (state.mode === "title" && (event.key === "Enter" || event.key === " ")) {
        startGame();
      } else if (state.mode === "playing" && event.key === "Escape") {
        state.keys.clear();
        returnToTitle();
      }

      state.keys.add(event.code);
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
