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
    droplets: [],
  };

  // Braided delta aqueduct channel definitions (normalized 0..1 coordinates)
  const channels = [
    { amp: 0.055, freq: 2.2, phase: 0.0, yBase: 0.30, width: 30, metal: "brass" },
    { amp: 0.065, freq: 1.9, phase: 1.6, yBase: 0.50, width: 38, metal: "copper" },
    { amp: 0.050, freq: 2.5, phase: 3.1, yBase: 0.70, width: 30, metal: "brass" },
  ];

  // Decorative stone arch piers across the aqueduct
  const archPositions = [0.16, 0.38, 0.62, 0.84];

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
  }

  function channelY(channel, nx, t) {
    return (
      (channel.yBase +
        Math.sin(nx * Math.PI * channel.freq + channel.phase) * channel.amp +
        Math.sin(nx * Math.PI * 1.1 - t * 0.4 + channel.phase) * 0.012) *
      state.height
    );
  }

  function seedDroplets() {
    state.droplets = [];
    const count = 48;
    for (let i = 0; i < count; i++) {
      state.droplets.push({
        channelIndex: i % channels.length,
        t: Math.random(),
        speed: 0.045 + Math.random() * 0.045,
        offset: (Math.random() - 0.5) * 14,
        radius: 2 + Math.random() * 2.5,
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

    for (const d of state.droplets) {
      d.t += d.speed * dt;
      if (d.t > 1.05) {
        d.t = -0.05;
      }
    }

    if (state.mode === "playing") {
      // Subtle ambient flow reading
      const pulse = Math.round(97 + Math.sin(state.time * 1.6) * 3);
      if (pulse !== state.flow) {
        state.flow = pulse;
        hudFlow.textContent = `${state.flow}%`;
      }
    }
  }

  function drawBackground() {
    const { width, height } = state;
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, "#0b191f");
    grad.addColorStop(0.5, "#112830");
    grad.addColorStop(1, "#091419");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle silt-island contours of the delta basin
    ctx.save();
    ctx.fillStyle = "rgba(22, 47, 54, 0.5)";
    for (let i = 0; i < 4; i++) {
      const cx = width * (0.2 + i * 0.22);
      const cy = height * (i % 2 === 0 ? 0.39 : 0.61);
      ctx.beginPath();
      ctx.ellipse(cx, cy, width * 0.11, height * 0.065, -0.08 + i * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAqueductArches() {
    const { width, height } = state;
    ctx.save();

    for (const ax of archPositions) {
      const x = ax * width;
      ctx.fillStyle = "#1a2f36";
      ctx.fillRect(x - 10, height * 0.18, 20, height * 0.66);

      // Bimetallic collar band on each pier
      ctx.fillStyle = "#d4a459";
      ctx.fillRect(x - 13, height * 0.48, 26, 6);
      ctx.fillStyle = "#c86d44";
      ctx.fillRect(x - 13, height * 0.50, 26, 4);
    }

    ctx.restore();
  }

  function drawBraidedChannels() {
    const { width, time } = state;
    const steps = 64;

    channels.forEach((ch) => {
      const rimColor = ch.metal === "brass" ? "#d4a459" : "#c86d44";
      const waterGrad = ctx.createLinearGradient(0, 0, width, 0);
      waterGrad.addColorStop(0, "#1c6b70");
      waterGrad.addColorStop(0.5, "#3eb1ab");
      waterGrad.addColorStop(1, "#1e7c7d");

      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const nx = i / steps;
        const x = nx * width;
        const y = channelY(ch, nx, time);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Outer bimetallic rim
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = ch.width + 10;
      ctx.stroke();

      // Inner dark aqueduct trough
      ctx.strokeStyle = "#0f2a30";
      ctx.lineWidth = ch.width + 2;
      ctx.stroke();

      // Flowing water stream
      ctx.strokeStyle = waterGrad;
      ctx.lineWidth = ch.width - 4;
      ctx.stroke();
    });
  }

  function drawDroplets() {
    const { width, time } = state;
    ctx.save();
    ctx.fillStyle = "rgba(182, 247, 242, 0.75)";

    for (const d of state.droplets) {
      const ch = channels[d.channelIndex];
      const x = d.t * width;
      const y = channelY(ch, d.t, time) + d.offset;

      ctx.beginPath();
      ctx.ellipse(x, y, d.radius * 2.2, d.radius * 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawPlayingIndicator() {
    if (state.mode !== "playing") return;
    const { width, height, time } = state;

    ctx.save();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(243, 237, 224, 0.65)";
    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(
      "AQUEDUCT INITIALIZED — READY FOR GAMEPLAY SYSTEMS",
      width / 2,
      height - 28 + Math.sin(time * 2) * 2
    );
    ctx.restore();
  }

  function render() {
    drawBackground();
    drawAqueductArches();
    drawBraidedChannels();
    drawDroplets();
    drawPlayingIndicator();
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
    seedDroplets();

    window.addEventListener("resize", resize);
    startBtn.addEventListener("click", startGame);
    menuBtn.addEventListener("click", returnToTitle);

    window.addEventListener("keydown", (event) => {
      if (state.mode === "title" && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        startGame();
      } else if (state.mode === "playing" && event.key === "Escape") {
        returnToTitle();
      }
    });

    requestAnimationFrame(loop);
  }

  init();
})();
