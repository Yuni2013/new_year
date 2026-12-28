(() => {
  "use strict";

  // 기준 시간은 한국 표준시(KST, UTC+9)입니다.
  // 2027년 1월 1일 정동진 일출은 약 07:39로 설정했습니다.
  const KST_OFFSET = 9 * 60 * 60 * 1000;
  const NEW_YEAR = Date.UTC(2027, 0, 1, 0, 0, 0) - KST_OFFSET;
  const FIREWORKS_START = NEW_YEAR - 10 * 60 * 1000;
  const FIREWORKS_END = NEW_YEAR + 15 * 60 * 1000;
  const DAWN_START = Date.UTC(2027, 0, 1, 7, 9, 0) - KST_OFFSET;
  const SUNRISE = Date.UTC(2027, 0, 1, 7, 39, 0) - KST_OFFSET;
  const DAYLIGHT = Date.UTC(2027, 0, 1, 8, 10, 0) - KST_OFFSET;

  const scene = document.getElementById("scene");
  const canvas = document.getElementById("skyCanvas");
  const ctx = canvas.getContext("2d");
  const stars = document.getElementById("stars");
  const replayButton = document.getElementById("replayButton");
  const replayControls = document.getElementById("replayControls");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = 0, height = 0, dpr = 1;
  let particles = [];\n  let rockets = [];
  let lastFirework = 0;
  let previewTime = null;
  let lastMidnightBurst = false;

  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");

  function makeStars() {
    stars.innerHTML = "";
    for (let i = 0; i < 105; i++) {
      const star = document.createElement("i");
      star.className = "star";
      star.style.left = (Math.random() * 100) + "%";
      star.style.top = (Math.random() * 100) + "%";
      star.style.opacity = (0.25 + Math.random() * 0.7).toFixed(2);
      star.style.setProperty("--twinkle", (2 + Math.random() * 4) + "s");
      stars.appendChild(star);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function localParts(timestamp) {
    const d = new Date(timestamp + KST_OFFSET);
    return {
      year: d.getUTCFullYear(), month: d.getUTCMonth(), day: d.getUTCDate(),
      hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds()
    };
  }

  function formatClock(timestamp) {
    const p = localParts(timestamp);
    return `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
  }

  function updateCountdown(now) {
    const remaining = Math.max(0, NEW_YEAR - now);
    const days = Math.floor(remaining / 86400000);
    const hours = Math.floor((remaining % 86400000) / 3600000);
    const minutes = Math.floor((remaining % 3600000) / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    $("days").textContent = pad(days);
    $("hours").textContent = pad(hours);
    $("minutes").textContent = pad(minutes);
    $("seconds").textContent = pad(seconds);

    if (now < NEW_YEAR) {
      $("countdownLabel").textContent = "2027년이 시작되기까지";
    } else if (now < DAWN_START) {
      $("countdownLabel").textContent = "새해가 시작되었습니다";
    } else {
      $("countdownLabel").textContent = "첫 해가 떠오르기까지";
      const untilSunrise = Math.max(0, SUNRISE - now);
      $("days").textContent = "00";
      $("hours").textContent = pad(Math.floor(untilSunrise / 3600000));
      $("minutes").textContent = pad(Math.floor((untilSunrise % 3600000) / 60000));
      $("seconds").textContent = pad(Math.floor((untilSunrise % 60000) / 1000));
    }
  }

  function phaseFor(now) {
    if (now < NEW_YEAR) return "night";
    if (now < FIREWORKS_END) return "celebration";
    if (now < DAWN_START) return "night";
    if (now < SUNRISE) return "dawn";
    if (now < DAYLIGHT) return "sunrise";
    return "day";
  }

  function setPhase(now) {
    const phase = phaseFor(now);
    scene.dataset.phase = phase;

    const copy = {
      night: ["THE LAST NIGHT OF 2026", "A NEW<br><em>BEGINNING</em>", "오래 기억될 새로운 시작을 기다리며", "A QUIET NIGHT, A BRIGHT TOMORROW"],
      celebration: ["HELLO, 2027", "HAPPY<br><em>NEW YEAR</em>", "2027년, 새로운 시작을 축하합니다", "MAKE THIS YEAR BEAUTIFUL"],
      dawn: ["THE FIRST MORNING OF 2027", "A NEW<br><em>DAY</em>", "새로운 아침이 천천히 밝아오고 있어요", "THE WORLD IS WAKING UP"],
      sunrise: ["THE FIRST SUNRISE OF 2027", "A NEW<br><em>BEGINNING</em>", "2027년의 첫 해가 떠오릅니다", "HERE'S TO NEW BEGINNINGS"],
      day: ["WELCOME, 2027", "A BRIGHT<br><em>BEGINNING</em>", "새해의 첫 아침이 시작되었습니다", "HAVE A WONDERFUL YEAR"]
    }[phase];

    $("eyebrow").textContent = copy[0];
    $("headline").innerHTML = copy[1];
    $("subline").textContent = copy[2];
    $("phaseCaption").textContent = copy[3];

    if (phase === "celebration" && !lastMidnightBurst && previewTime === null) {
      launchRocket(width * .5, height * .24, 150, "peony");
      launchRocket(width * .27, height * .31, 105, "ring");
      launchRocket(width * .73, height * .29, 115, "willow");
      lastMidnightBurst = true;
    }
  }

  // 로켓이 상승한 뒤 폭발하고, 잔광과 반짝임이 남도록 구성합니다.
  function launchFirework(x, y, count = 75, style = "peony") {
    const palette = [42, 48, 188, 202, 278, 338, 8];
    const hue = palette[Math.floor(Math.random() * palette.length)];
    const ringOffset = Math.random() * Math.PI * 2;

    for (let i = 0; i < count; i++) {
      const angle = style === "ring"
        ? ringOffset + (Math.PI * 2 * i) / count
        : Math.random() * Math.PI * 2;
      const speed = style === "ring"
        ? 2.5 + Math.random() * .45
        : style === "willow"
          ? 1.2 + Math.random() * 2.2
          : 1.4 + Math.random() * 3.7;
      const life = style === "willow" ? 95 + Math.random() * 35 : 55 + Math.random() * 38;

      particles.push({
        x, y, px: x, py: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life, maxLife: life,
        hue: hue + (Math.random() * 24 - 12),
        size: style === "willow" ? 1.1 + Math.random() * 1.3 : 1 + Math.random() * 1.8,
        drag: style === "willow" ? .982 : .986,
        gravity: style === "willow" ? .045 : .035,
        sparkle: Math.random() > .68,
        style
      });
    }
  }

  function launchRocket(x, targetY, count = 82, style) {
    const startY = height + 12;
    const travel = startY - targetY;
    rockets.push({
      x, y: startY, px: x, py: startY,
      vx: (Math.random() - .5) * 1.1,
      vy: -Math.sqrt(2 * .045 * travel) * (.96 + Math.random() * .08),
      targetY, count,
      style: style || ["peony", "ring", "willow"][Math.floor(Math.random() * 3)],
      hue: [42, 190, 278, 338][Math.floor(Math.random() * 4)],
      trail: [],
      travel
    });
  }

  function animateFireworks(frameTime) {
    ctx.clearRect(0, 0, width, height);
    const liveNow = previewTime === null ? Date.now() : previewTime;
    const fireworksActive = liveNow >= FIREWORKS_START && liveNow <= FIREWORKS_END;
    const nearMidnight = liveNow >= NEW_YEAR - 20000 && liveNow <= NEW_YEAR + 20000;

    if (!reducedMotion && fireworksActive && frameTime - lastFirework > (nearMidnight ? 620 : 1050)) {
      const x = width * (.12 + Math.random() * .76);
      const targetY = height * (.12 + Math.random() * .34);
      launchRocket(x, targetY, nearMidnight ? 105 : 72);
      if (nearMidnight && Math.random() > .35) {
        launchRocket(width * (.18 + Math.random() * .64), height * (.16 + Math.random() * .28), 78);
      }
      lastFirework = frameTime;
    }

    // 상승 중인 불꽃의 꼬리와 폭발 순간을 그립니다.
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.px = r.x; r.py = r.y;
      r.x += r.vx; r.y += r.vy;
      r.vy += .045;
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 7) r.trail.shift();

      if (r.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(r.trail[0].x, r.trail[0].y);
        for (let j = 1; j < r.trail.length; j++) ctx.lineTo(r.trail[j].x, r.trail[j].y);
        ctx.strokeStyle = `hsla(${r.hue}, 100%, 76%, .72)`;
        ctx.lineWidth = 2;
        ctx.shadowBlur = 12;
        ctx.shadowColor = `hsl(${r.hue}, 100%, 70%)`;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = "#fff8df";
      ctx.shadowBlur = 16;
      ctx.shadowColor = `hsl(${r.hue}, 100%, 70%)`;
      ctx.fill();

      if (r.y <= r.targetY || r.vy >= -.15) {
        launchFirework(r.x, r.y, r.count, r.style);
        // 폭발 중심에 짧은 빛 번짐을 추가합니다.
        const glow = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, 72);
        glow.addColorStop(0, "rgba(255,245,210,.28)");
        glow.addColorStop(1, "rgba(255,210,150,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(r.x - 72, r.y - 72, 144, 144);
        rockets.splice(i, 1);
      }
    }

    // 불꽃 입자는 중력과 공기 저항을 받아 퍼지고, 짧은 빛의 궤적을 남깁니다.
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.px = p.x; p.py = p.y;
      p.x += p.vx; p.y += p.vy;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.life--;

      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.strokeStyle = `hsla(${p.hue}, 100%, ${p.sparkle ? 88 : 68}%, ${alpha * .82})`;
      ctx.lineWidth = p.sparkle ? 1.6 : 1.05;
      ctx.shadowBlur = p.sparkle ? 12 : 7;
      ctx.shadowColor = `hsla(${p.hue}, 100%, 70%, ${alpha})`;
      ctx.stroke();

      if (p.sparkle && Math.random() > .72) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.15, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,235,${alpha})`;
        ctx.fill();
      }
      if (p.life <= 0) particles.splice(i, 1);
    }
    ctx.restore();

    if (particles.length > 2600) particles.splice(0, particles.length - 2600);
    requestAnimationFrame(animateFireworks);
  }

  function update(now) {
    const effectiveNow = previewTime === null ? now : previewTime;
    updateCountdown(effectiveNow);
    setPhase(effectiveNow);

    const dawnProgress = Math.max(0, Math.min(1, (effectiveNow - DAWN_START) / (DAYLIGHT - DAWN_START)));
    scene.style.setProperty("--dawn", dawnProgress.toFixed(3));
    if (previewTime === null) {
      const p = localParts(now);
      document.title = `${formatClock(now)} — A New Beginning 2027`;
    }
  }

  function setPreview(kind) {
    const times = {
      night: NEW_YEAR - 5 * 60 * 1000,
      midnight: NEW_YEAR + 30 * 1000,
      dawn: DAWN_START + 5 * 60 * 1000,
      sunrise: SUNRISE + 1000
    };
    if (kind === "live") {
      previewTime = null;
      particles = [];
      rockets = [];
      lastMidnightBurst = false;
      replayControls.hidden = true;
      replayButton.textContent = "연출 미리보기 ↗";
      return;
    }
    previewTime = times[kind];
    particles = [];
    rockets = [];
    lastMidnightBurst = false;
    replayControls.hidden = false;
    replayButton.textContent = "미리보기 종료 ×";
    update(Date.now());
    if (kind === "midnight") {
      launchRocket(width * .5, height * .22, 155, "peony");
      launchRocket(width * .25, height * .29, 115, "ring");
      launchRocket(width * .75, height * .27, 125, "willow");
      launchRocket(width * .42, height * .36, 90, "peony");
    }
  }

  replayButton.addEventListener("click", () => {
    if (previewTime !== null) setPreview("live");
    else replayControls.hidden = !replayControls.hidden;
  });
  $("replayNight").addEventListener("click", () => setPreview("night"));
  $("replayMidnight").addEventListener("click", () => setPreview("midnight"));
  $("replayDawn").addEventListener("click", () => setPreview("dawn"));
  $("replaySunrise").addEventListener("click", () => setPreview("sunrise"));
  $("replayLive").addEventListener("click", () => setPreview("live"));

  makeStars();
  resize();
  window.addEventListener("resize", resize);
  update(Date.now());
  setInterval(() => update(Date.now()), 250);
  requestAnimationFrame(animateFireworks);
})();