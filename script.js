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
  let particles = [];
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
      launchFirework(width * .5, height * .39, 95);
      launchFirework(width * .32, height * .3, 65);
      launchFirework(width * .68, height * .3, 65);
      lastMidnightBurst = true;
    }
  }

  function launchFirework(x, y, count = 55) {
    const hue = [34, 43, 350, 190, 270][Math.floor(Math.random() * 5)];
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.1 + Math.random() * 4.1;
      particles.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 50 + Math.random() * 35, maxLife: 85, hue: hue + (Math.random() * 18 - 9),
        size: 1 + Math.random() * 2, sparkle: Math.random() > .82
      });
    }
  }

  function animateFireworks(now) {
    ctx.clearRect(0, 0, width, height);
    const liveNow = previewTime === null ? Date.now() : previewTime;
    const fireworksActive = liveNow >= FIREWORKS_START && liveNow <= FIREWORKS_END;

    if (!reducedMotion && fireworksActive && now - lastFirework > (liveNow >= NEW_YEAR - 20000 && liveNow <= NEW_YEAR + 20000 ? 420 : 1150)) {
      launchFirework(width * (.16 + Math.random() * .68), height * (.13 + Math.random() * .34), liveNow >= NEW_YEAR - 20000 && liveNow <= NEW_YEAR + 20000 ? 75 : 48);
      lastFirework = now;
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx; p.y += p.vy; p.vx *= .985; p.vy = p.vy * .985 + .025; p.life--;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.beginPath();
      ctx.fillStyle = `hsla(${p.hue}, 95%, ${p.sparkle ? 88 : 68}%, ${alpha})`;
      ctx.shadowBlur = p.sparkle ? 13 : 7;
      ctx.shadowColor = `hsla(${p.hue}, 100%, 70%, ${alpha})`;
      ctx.arc(p.x, p.y, p.size * (p.sparkle ? 1.2 : 1), 0, Math.PI * 2);
      ctx.fill();
      if (p.life <= 0) particles.splice(i, 1);
    }
    ctx.shadowBlur = 0;
    if (particles.length > 1700) particles.splice(0, particles.length - 1700);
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
      lastMidnightBurst = false;
      replayControls.hidden = true;
      replayButton.textContent = "연출 미리보기 ↗";
      return;
    }
    previewTime = times[kind];
    particles = [];
    lastMidnightBurst = false;
    replayControls.hidden = false;
    replayButton.textContent = "미리보기 종료 ×";
    update(Date.now());
    if (kind === "midnight") {
      launchFirework(width * .5, height * .36, 110);
      launchFirework(width * .28, height * .27, 80);
      launchFirework(width * .72, height * .27, 80);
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