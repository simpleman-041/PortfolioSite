(() => {
  "use strict";

  // Animation timings and distances
  const TUNE = Object.freeze({
    glyphDistance: 1.50,
    sceneThreshold: 48,
    touchThreshold: 36,
    gestureGapMs: 180,
    flightTravelMs: 2700,
    flightReturnMs: 2200,
    coastTravelMs: 1450,
    sectionTravelMs: 560,
    glyphStart: .20,
    glyphBlendEnd: .50,
    glyphSpreadEnd: .60,
    glyphFadeStart: .57,
    cloudSpeeds: [0.95, 1.55, 2.05],
    dustFadeMs: 225,
    dustDensityEnd: .82,
    dustGrainDensityEnd: .51,
    dustCoverStart: .77,
    photoIntervalMs: 340,
    waveDecorDelayMs: 1500,
    wavePushRampMs: 100,
    waveTextDelayMs: 1100,
    waveTextStaggerMs: 150,
    waveLiftFactor: .70,
    waveSwaySpeed: .60,
    waveCoverMs: 2300,
    waveTotalMs: 3200,
    waveOpacity: .48,
    waveCoveredOpacity: .87,
    waveVeilStart: .83
  });

  // Page elements and drawing surfaces
  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width: 720px), (pointer: coarse)");
  const main = document.querySelector("main");
  const journey = document.getElementById("journey");
  const pin = journey.querySelector(".flight-pin");
  const anchor = document.getElementById("profile");
  const hero = journey.querySelector(".sky");
  const guide = hero.querySelector(".scroll-note");
  const coast = journey.querySelector(".coast");
  const clouds = [...journey.querySelectorAll(".cloud")];
  const about = document.getElementById("about");
  const projects = document.getElementById("projects");
  const collage = document.getElementById("about-photos");
  const contact = document.getElementById("contact");
  const waveText = [...contact.querySelectorAll("#contact-title, #contact-message, #contact-email, .ending-note")].reverse();
  const particles = hero.querySelector("canvas");
  const dust = document.querySelector(".sandstorm");
  const wave = document.querySelector(".wave-cover");
  const water = wave.querySelector(".wave-water");
  const texture = wave.querySelector(".wave-texture");
  const glyphContext = particles.getContext("2d");
  const dustContext = dust.getContext("2d");
  const waterContext = water.getContext("2d");
  const field = document.createElement("canvas");
  const fieldContext = field.getContext("2d");
  const glyphRaster = document.createElement("canvas");
  const raster = glyphRaster.getContext("2d", { willReadFrequently: true });

  // Progress and drawing state
  const clamp = value => Math.min(1, Math.max(0, value));
  const phase = (value, start, end) => clamp((value - start) / (end - start));
  const smooth = value => value * value * (3 - 2 * value);
  const css = (node, name, value) => node.style.setProperty(name, value);
  const unit = value => value.toFixed(3);
  const instant = y => window.scrollTo({ top: y, behavior: "instant" });
  const locked = () => root.classList.contains("intro-active") || waveState !== null;
  const nearEnd = () => root.scrollHeight - root.clientHeight - scrollY <= geometry?.waveLead;
  const easing = (value, start, end) => smooth(phase(value, start, end));

  let geometry;
  let previousNameProgress = 0;
  let dotGroups = [];
  let grains = [];
  let foam = [];
  let fieldPixels;
  let paintFrame = 0, refreshFrame = 0;
  let dustProgress = 0, dustFadeStart = 0;
  let collageVisible = false, photosStarted, photosTimer = 0;
  let waveFrame = 0, waveState = null;
  let downInputUntil = 0, keyboardInput = false, lastTouchY = null, lastY = scrollY;
  let sceneFrame = 0, sceneDirection = 0;
  let gestureDistance = 0, gestureTime = -Infinity, wheelTailDirection = 0;
  let lastTouchX = null, touchClaimed = false;

  function randomSequence(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Hero lettering
  // Read the rendered text once per layout change. Original colours and glyphs
  // follow the browser's active font, including when a web font arrives later.
  function sampleGlyphs(w, h) {
    particles.width = glyphRaster.width = w;
    particles.height = glyphRaster.height = h;
    const random = randomSequence(1500);
    dotGroups = [...hero.querySelectorAll(".hero-dissolve")].map(el => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const pinRect = pin.getBoundingClientRect();
      const text = el.textContent.trim();
      const size = parseFloat(style.fontSize);
      raster.clearRect(0, 0, w, h);
      raster.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      if ("letterSpacing" in raster) raster.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      const metrics = raster.measureText(text);
      const ascent = metrics.fontBoundingBoxAscent ?? size * .8;
      const descent = metrics.fontBoundingBoxDescent ?? size * .2;
      const x = rect.left - pinRect.left;
      const y = rect.top - pinRect.top + (rect.height + ascent - descent) / 2;
      raster.fillText(text, x, y);
      const left = Math.max(0, Math.floor(x - 2));
      const top = Math.max(0, Math.floor(y - ascent - 2));
      const width = Math.min(w - left, Math.ceil(metrics.width + 5));
      const height = Math.min(h - top, Math.ceil(ascent + descent + 5));
      const dots = [];
      if (width <= 0 || height <= 0) return { color: style.color, dots };
      const { data } = raster.getImageData(left, top, width, height);
      const step = size >= 44 ? (compact.matches ? 4 : 5) : (compact.matches ? 3 : 2);
      const spread = Math.min(w, h) * (size >= 44 ? .32 : .22);
      for (let row = 0; row < height; row += step) {
        const offset = Math.floor(random() * step);
        for (let col = offset; col < width; col += step) {
          if (data[(row * width + col) * 4 + 3] < 110) continue;
          const angle = random() * 2 * Math.PI;
          const speed = spread * (.24 + .76 * random());
          dots.push({
            x: left + col, y: top + row,
            vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
            radius: (compact.matches ? 1.05 : 1.2) + 1.55 * random()
          });
        }
      }
      return { color: style.color, dots };
    });
  }

  function drawGlyphs(progress) {
    glyphContext.clearRect(0, 0, particles.width, particles.height);
    if (progress <= TUNE.glyphStart || progress >= 1) return;
    const travel = .72 * easing(progress, TUNE.glyphStart, TUNE.glyphSpreadEnd)
      + .28 * phase(progress, TUNE.glyphSpreadEnd, 1);
    glyphContext.globalAlpha = easing(progress, TUNE.glyphStart, TUNE.glyphBlendEnd)
      * (1 - easing(progress, TUNE.glyphFadeStart, 1));
    for (const { color, dots } of dotGroups) {
      glyphContext.fillStyle = color;
      glyphContext.beginPath();
      for (const dot of dots) {
        const x = dot.x + dot.vx * travel;
        const y = dot.y + dot.vy * travel;
        const radius = dot.radius * (1 - travel * .24);
        glyphContext.moveTo(x + radius, y);
        glyphContext.arc(x, y, radius, 0, Math.PI * 2);
      }
      glyphContext.fill();
    }
    glyphContext.globalAlpha = 1;
  }

  // Sand transition
  // The low-resolution haze has an uneven, permeable leading edge.
  // Fine grains on top use the same scroll progress but travel at different speeds.
  function drawDust(progress) {
    const { width, height } = field;
    const data = fieldPixels.data;
    const density = easing(progress, 0, TUNE.dustDensityEnd);
    const grainDensity = easing(progress, 0, TUNE.dustGrainDensityEnd);
    const full = easing(progress, TUNE.dustCoverStart, 1);
    const advance = progress * 1.32 - .18;
    for (let row = 0; row < height; row++) {
      const y = row / height;
      const streak = Math.sin(y * 28 + progress * 5) * .044 + Math.sin(y * 12 - progress * 3) * .069;
      const front = advance + streak + (.5 - y) * .13;
      for (let col = 0; col < width; col++) {
        const x = col / width;
        const coverage = smooth(clamp((front - x + .17) / .37));
        const gust = Math.sin(13 * x + 15 * y - 18 * progress) * Math.cos(26 * y - 4 * x);
        const colour = 6 * gust + 4 * Math.sin(24 * x - 31 * y - 22 * progress);
        const index = (row * width + col) * 4;
        data[index] = 235 + colour;
        data[index + 1] = 191 + colour * 1.5;
        data[index + 2] = 143 + colour * 2;
        data[index + 3] = 255 * density * (full + (1 - full) * coverage * (.85 + .13 * gust));
      }
    }
    fieldContext.putImageData(fieldPixels, 0, 0);
    const w = dust.width;
    const h = dust.height;
    dustContext.clearRect(0, 0, w, h);
    dustContext.drawImage(field, 0, 0, w, h);
    for (const grain of grains) {
      const x = grain.x + progress * grain.speed;
      if (x < 0 || x > 1 || x > advance + .30) continue;
      const y = grain.y + .026 * Math.sin(grain.angle + progress * 6) + progress * .04;
      dustContext.fillStyle = grain.light ? "#fff3d2" : "#985d33";
      dustContext.globalAlpha = grain.alpha * grainDensity * (1 - .55 * full);
      dustContext.beginPath();
      dustContext.ellipse(x * w, y * h, grain.size * 1.65, grain.size * .66, -.14, 0, 2 * Math.PI);
      dustContext.fill();
    }
    dustContext.globalAlpha = 1;
  }

  function paintDust(progress, time) {
    if (progress < 1) dustFadeStart = 0;
    if (progress === 1 && dustProgress > 0 && dustProgress < 1) dustFadeStart = time;
    const fading = dustFadeStart > 0 && time - dustFadeStart < TUNE.dustFadeMs;
    dust.dataset.active = String((progress > 0 && progress < 1) || fading);
    if (progress > 0 && progress < 1) {
      dust.style.opacity = "1";
      if (progress !== dustProgress) drawDust(progress);
    } else if (fading) {
      if (dustProgress < 1) drawDust(1);
      dust.style.opacity = unit(1 - easing(time - dustFadeStart, 0, TUNE.dustFadeMs));
      requestPaint();
    } else {
      dustFadeStart = 0;
    }
    dustProgress = progress;
  }

  function requestPaint() {
    if (!paintFrame && geometry && !reduced.matches) paintFrame = requestAnimationFrame(paint);
  }

  // About photo placement
  function finishPhotoPlacement() {
    clearTimeout(photosTimer);
    collageVisibility?.disconnect();
    photoUpdates.disconnect();
    collage.dataset.photoPlacement = "done";
  }

  function schedulePhotoPlacement() {
    const photos = [...collage.querySelectorAll(":scope > figure:not(.collage-shell, .collage-stone, .collage-portrait)")];
    const portrait = collage.querySelector(".collage-portrait");
    if (portrait) photos.push(portrait);
    const elapsed = performance.now() - photosStarted;
    let sequenceMs = 0;
    photos.forEach((photo, index) => {
      const start = photo === portrait ? sequenceMs : index * TUNE.photoIntervalMs;
      const duration = getComputedStyle(photo).getPropertyValue("--photo-place-duration").trim();
      const durationMs = parseFloat(duration) * (duration.endsWith("ms") ? 1 : 1000);
      css(photo, "--photo-delay", start - elapsed + "ms");
      sequenceMs = Math.max(sequenceMs, start + durationMs);
    });
    clearTimeout(photosTimer);
    photosTimer = setTimeout(finishPhotoPlacement, Math.max(0, sequenceMs - elapsed) + 50);
  }

  // Preserve the same timeline if portfolio.js replaces the saved figures
  // with the equivalent JSON content partway through the sequence.
  const photoUpdates = new MutationObserver(schedulePhotoPlacement);
  const collageVisibility = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
    collageVisible = entry.isIntersecting;
    if (!collageVisible && collage.dataset.photoPlacement === "playing") finishPhotoPlacement();
    requestPaint();
  }) : null;

  function startPhotoPlacement() {
    if (!collageVisible || collage.dataset.photoPlacement !== "pending") return;
    const rect = collage.getBoundingClientRect();
    if (rect.top >= geometry.viewportHeight || rect.bottom <= 0) return;
    photosStarted = performance.now();
    schedulePhotoPlacement();
    collage.dataset.photoPlacement = "playing";
    photoUpdates.observe(collage, { childList: true });
  }

  // Scroll progress and viewport measurements
  function paint(time) {
    paintFrame = 0;
    const { h, flight, dustStart, dustEnd, cloudDrift } = geometry;
    const y = scrollY;
    const arrived = y >= dustEnd;
    if (journey.dataset.arrived !== String(arrived)) {
      journey.dataset.arrived = String(arrived);
      css(about, "--about-opacity", arrived ? "1" : "0");
      if (arrived) coast.inert = true;
    }
    paintDust(phase(y, dustStart, dustEnd), time);
    if (arrived) {
      startPhotoPlacement();
      return;
    }
    if (collage.dataset.photoPlacement === "playing") finishPhotoPlacement();

    const dissolve = phase(y, 0, h * TUNE.glyphDistance);
    css(hero, "--letter-opacity", unit(1 - easing(dissolve, TUNE.glyphStart, TUNE.glyphBlendEnd)));
    const showGuide = dissolve < TUNE.glyphBlendEnd;
    guide.tabIndex = showGuide ? 0 : -1;
    if (showGuide) guide.removeAttribute("aria-hidden");
    else guide.setAttribute("aria-hidden", "true");
    drawGlyphs(dissolve);

    const sky = phase(y, h * .32, flight);
    css(hero, "--clear-sky", unit(easing(sky, .02, .50)));
    for (const [index, cloud] of clouds.entries()) {
      const level = Math.floor(index / 2);
      const offset = index % 2 ? .035 : 0;
      const travel = phase(sky, .045 + offset, .91);
      const visible = easing(sky, .04 + offset, .25 + offset) * (1 - easing(sky, .59, .79));
      css(cloud, "--cloud-y", -h * travel * TUNE.cloudSpeeds[level] * cloudDrift + "px");
      css(cloud, "--cloud-o", unit(visible));
    }
    css(journey, "--cloud-interior", unit(.90 * easing(sky, .26, .48) * (1 - easing(sky, .48, .72))));

    const coastProgress = phase(sky, .77, 1);
    // Reach peak descent speed earlier and taper smoothly to a stop.
    const descent = 1 - (1 - coastProgress) ** 3 * (1 + 3 * coastProgress);
    const landed = y >= flight;
    css(coast, "--coast-y", 100 * (1 - descent) + "%");
    css(coast, "--coast-feather", 38 * (1 - descent) + "%");
    coast.dataset.landed = String(landed);
    coast.inert = !landed;
    const name = easing(y - flight, 0, h * .19);
    // Extend only the incoming opacity. Reverse travel, direct landings and
    // returns behind the wave still follow their original scroll positions.
    if (name < previousNameProgress || waveState || !landed) {
      delete coast.dataset.nameEntering;
    } else if (name > previousNameProgress && name < 1) {
      coast.dataset.nameEntering = "true";
    }
    previousNameProgress = name;
    css(coast, "--name-opacity", unit(name));
    css(coast, "--name-y", 24 * (1 - name) + "px");
    css(coast, "--profile-visible", landed ? "visible" : "hidden");
  }

  function measure() {
    refreshFrame = 0;
    if (!root.classList.contains("journey-enabled")) return;
    const h = pin.offsetHeight;
    const w = pin.clientWidth;
    if (!w || !h) return;
    const flight = Math.round(parseFloat(getComputedStyle(anchor).top) -
      h * (matchMedia("(max-width: 720px)").matches ? .20 : .24));
    const dustEnd = journey.offsetHeight - h;
    const rootStyle = getComputedStyle(root);
    const dustLength = parseFloat(rootStyle.getPropertyValue("--handoff-length")) * h / 100;
    geometry = {
      h, flight, dustStart: dustEnd - dustLength, dustEnd,
      viewportWidth: root.clientWidth, viewportHeight: innerHeight,
      cloudDrift: compact.matches ? .78 : 1,
      waveLead: parseFloat(rootStyle.getPropertyValue("--wave-lead"))
    };
    sampleGlyphs(w, h);
    dust.width = root.clientWidth;
    dust.height = innerHeight;
    field.width = compact.matches ? 95 : 155;
    field.height = compact.matches ? 104 : 97;
    fieldPixels = fieldContext.createImageData(field.width, field.height);
    const random = randomSequence(7807);
    grains = Array.from({ length: compact.matches ? 730 : 2300 }, () => ({
      x: random() * 1.25 - .64, y: random() * 1.05 - .04,
      angle: random() * Math.PI * 2, speed: .52 + random() * .96,
      size: .37 + random() * 1.01, alpha: .10 + random() * .59,
      light: random() > .39
    }));
    foam = Array.from({ length: compact.matches ? 85 : 205 }, () => ({
      x: random(), distance: random() ** 2, radius: .5 + random() * 2.4
    }));
    dustProgress = 0;
    dustFadeStart = 0;
    requestPaint();
  }

  function refresh() {
    if (!refreshFrame) refreshFrame = requestAnimationFrame(measure);
  }

  // Wave drawing and return to the coast
  // Moving surface and foam share the same curve. The texture samples only
  // the water below the original photo's shoreline, keeping that edge hidden.
  function drawWave(progress, time) {
    const { width: w, height: h } = water;
    const ctx = waterContext;
    const crest = h * (1.14 - 1.32 * progress);
    const ripple = (x, offset = 0) => crest + offset
      + h * .033 * Math.sin(x / w * Math.PI * 2 - time * 3.4)
      + h * .010 * Math.sin(x / w * Math.PI * 5 + time * 4.1)
      + h * .003 * Math.sin(x / w * Math.PI * 15 - time * 5.8);
    function surface(offset) {
      ctx.beginPath();
      ctx.moveTo(0, ripple(0, offset));
      for (let x = 6; x < w; x += 6) ctx.lineTo(x, ripple(x, offset));
      ctx.lineTo(w, ripple(w, offset));
    }

    ctx.clearRect(0, 0, w, h);
    if (crest > h * 1.05) return;
    ctx.save();
    surface(0);
    ctx.lineTo(w, h * 1.3);
    ctx.lineTo(0, h * 1.3);
    ctx.closePath();
    ctx.clip();
    const gradient = ctx.createLinearGradient(0, crest, 0, crest + h * .7);
    gradient.addColorStop(0, "#8ed4c7");
    gradient.addColorStop(.25, "#278b99");
    gradient.addColorStop(1, "#104e66");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    if (texture.naturalWidth) {
      const sourceTop = Math.round(texture.naturalHeight * .34);
      const sourceHeight = texture.naturalHeight - sourceTop;
      const scale = Math.max((w + 20) / texture.naturalWidth, h * 1.39 / sourceHeight);
      const textureWidth = texture.naturalWidth * scale;
      ctx.globalAlpha = .78;
      ctx.drawImage(texture, 0, sourceTop, texture.naturalWidth, sourceHeight,
        (w - textureWidth) / 2 + Math.sin(time * 1.6) * 8,
        crest - h * .15, textureWidth, sourceHeight * scale);
    }
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    surface(0);
    for (const [width, alpha] of [[18, .12], [12, .24], [6, .38]]) {
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    const bands = [{ offset: 4, width: 3, alpha: .51 }, { offset: 12, width: 2, alpha: .32 }, { offset: 28, width: 1.4, alpha: .19 }];
    ctx.strokeStyle = "#e1fff9";
    for (const band of bands) {
      ctx.setLineDash([16 + band.offset, 8, 31, 5]);
      ctx.lineDashOffset = -time * (25 + band.offset);
      surface(band.offset);
      ctx.globalAlpha = band.alpha * .2;
      ctx.lineWidth = band.width + 5;
      ctx.stroke();
      ctx.globalAlpha = band.alpha;
      ctx.lineWidth = band.width;
      ctx.stroke();
    }
    ctx.fillStyle = "#edfffb";
    for (const bubble of foam) {
      const x = ((bubble.x + time * (.014 + bubble.distance * .022)) % 1) * w;
      const y = ripple(x, 5 + bubble.distance * h * .105) + Math.sin(x + time * 6) * 2;
      ctx.globalAlpha = (1 - bubble.distance) * .48;
      ctx.beginPath();
      ctx.ellipse(x, y, bubble.radius * 1.4, bubble.radius * .53, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function createFloaters() {
    const elements = [...waveText, ...contact.querySelectorAll(".contact-decor img")];
    return elements.map((element, index) => {
      const style = getComputedStyle(element);
      const delay = index < waveText.length
        ? TUNE.waveTextDelayMs + index * TUNE.waveTextStaggerMs : TUNE.waveDecorDelayMs;
      return {
        element, delay, phase: index * 2.4, rate: 1 + .13 * Math.sin(index * 1.7),
        weight: Number(style.getPropertyValue("--wave-weight") || 1),
        liftScale: Number(style.getPropertyValue("--wave-lift-scale") || 1),
        drift: 0, tilt: 0, offsetX: 0, offsetY: 0, vx: 0, vy: 0
      };
    });
  }

  function updateFloaters(time, progress) {
    const { floaters, lastTime } = waveState;
    waveState.lastTime = time;
    // Read the rendered boxes together, including rotation and responsive layout.
    const boxes = floaters.map(body => body.element.getBoundingClientRect());
    const forces = boxes.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const dx = (a.left + a.right - b.left - b.right) / 2;
        const dy = (a.top + a.bottom - b.top - b.bottom) / 2;
        const overlapX = (a.width + b.width) / 2 - Math.abs(dx);
        const overlapY = (a.height + b.height) / 2 - Math.abs(dy);
        const depth = Math.min(overlapX, overlapY);
        if (depth <= 0) continue;
        // Blend contact normals near corners and limit pressure on deep overlaps.
        const horizontal = easing(overlapY - overlapX, -12, 12);
        const pressure = 440 * Math.tanh(depth / 14);
        const fx = pressure * horizontal * Math.tanh(dx / 8);
        const fy = pressure * (1 - horizontal) * Math.tanh(dy / 8);
        forces[i].x += fx;
        forces[j].x -= fx;
        forces[i].y += fy;
        forces[j].y -= fy;
      }
    }

    for (const [index, body] of floaters.entries()) {
      if (time <= body.delay) continue;
      const age = time - body.delay;
      const dt = Math.min(50, age, time - lastTime) / 1000;
      const push = easing(age, 0, TUNE.wavePushRampMs) * progress * body.weight;
      const sway = age / 138 * TUNE.waveSwaySpeed * body.rate + body.phase;
      const drift = 13 * push * (.78 * Math.sin(sway) + .22 * Math.sin(.53 * sway + body.phase));
      const spin = age / 315 / body.rate + 1.3 * body.phase;
      const tilt = 2.7 * push * (.8 * Math.sin(spin) + .2 * Math.sin(.63 * spin + body.phase));
      const follow = -Math.expm1(-dt / .08);
      body.drift += (drift - body.drift) * follow;
      body.tilt += (tilt - body.tilt) * follow;

      // Damped contact response preserves velocity between frames.
      const steps = Math.max(1, Math.ceil(dt * 120));
      const step = dt / steps;
      for (let n = 0; n < steps; n++) {
        body.vx += (forces[index].x - 32 * body.offsetX - 12 * body.vx) * step;
        body.vy += (forces[index].y - 32 * body.offsetY - 12 * body.vy) * step;
        body.offsetX += body.vx * step;
        body.offsetY += body.vy * step;
      }
      const lift = -.24 * innerHeight * TUNE.waveLiftFactor * body.weight * body.liftScale
        * easing(time, body.delay, TUNE.waveCoverMs);
      css(body.element, "--wave-motion", `translate(${body.drift + body.offsetX}px, ${lift + body.offsetY}px) rotate(${body.tilt}deg)`);
    }
  }

  function stopWave() {
    if (!waveState) return;
    const { crossed, keyboard, priorFocus, floaters } = waveState;
    waveState = null;
    cancelAnimationFrame(waveFrame);
    root.classList.remove("wave-running");
    wave.dataset.active = "false";
    contact.style.removeProperty("--wave-text-opacity");
    for (const body of floaters) body.element.style.removeProperty("--wave-motion");
    if (!root.classList.contains("intro-active")) main.inert = false;
    downInputUntil = 0;
    const target = crossed ? (keyboard || priorFocus ? anchor : null) : priorFocus;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }

  function moveToCoast() {
    instant(scrollY + anchor.getBoundingClientRect().top);
    lastY = scrollY;
    requestPaint();
  }

  function startWave(keyboard) {
    if (locked() || reduced.matches || !geometry) return;
    waveState = {
      start: performance.now(), crossed: false, keyboard,
      priorFocus: main.contains(document.activeElement) ? document.activeElement : null
    };
    downInputUntil = 0;
    css(wave, "--wave-opacity", "0");
    wave.dataset.active = "true";
    main.inert = true;
    root.classList.add("wave-running");
    waveState.floaters = createFloaters();
    waveState.lastTime = 0;
    waveFrame = requestAnimationFrame(waveTick);
  }

  function waveTick(now) {
    const scale = compact.matches ? .74 : 1;
    const width = Math.round(geometry.viewportWidth * scale);
    const height = Math.round(geometry.viewportHeight * scale);
    if (water.width !== width || water.height !== height) {
      water.width = width;
      water.height = height;
      if (waveState.crossed) moveToCoast();
    }
    const time = now - waveState.start;
    const covered = time >= TUNE.waveCoverMs;
    const withdraw = easing(time, TUNE.waveCoverMs, TUNE.waveTotalMs);
    const progress = easing(time, 0, TUNE.waveCoverMs);
    const veil = easing(progress, TUNE.waveVeilStart, 1);
    css(wave, "--wave-opacity", unit((TUNE.waveOpacity + (TUNE.waveCoveredOpacity - TUNE.waveOpacity) * veil) * (1 - withdraw)));
    drawWave(progress, time / 1000);

    if (covered && !waveState.crossed) {
      waveState.crossed = true;
      if (location.hash) history.replaceState(history.state, "", location.href.split("#")[0]);
      moveToCoast();
    }
    if (!covered && time >= Math.min(TUNE.waveDecorDelayMs, TUNE.waveTextDelayMs)) {
      updateFloaters(time, progress);
      css(contact, "--wave-text-opacity", unit(1 - easing(progress, .68, .96)));
    }
    if (time >= TUNE.waveTotalMs) stopWave();
    else waveFrame = requestAnimationFrame(waveTick);
  }

  // Scroll input and accessibility settings
  function stopScene() {
    cancelAnimationFrame(sceneFrame);
    sceneFrame = 0;
    sceneDirection = 0;
    gestureDistance = 0;
  }

  // Read tall content normally. Only its section boundaries and the two
  // pinned journeys take over a vertical gesture.
  const stops = [
    () => 0,
    () => anchor.offsetTop,
    () => geometry.dustEnd,
    () => projects.getBoundingClientRect().top + scrollY,
    () => contact.getBoundingClientRect().top + scrollY
  ];

  function nextStop(direction) {
    const target = (direction > 0 ? stops : [...stops].reverse())
      .find(position => direction * (position() - scrollY) > 2);
    if (target === undefined) return null;
    const inJourney = scrollY < geometry.dustEnd - 2 ||
      (direction < 0 && scrollY <= geometry.dustEnd + 2);
    return inJourney || Math.abs(target() - scrollY) <= geometry.h * .35 ? target : null;
  }

  function guideGesture(delta, input) {
    if (!geometry || !root.classList.contains("journey-enabled") || locked() || !delta) return false;
    const direction = Math.sign(delta);
    const now = performance.now();
    const fresh = now - gestureTime > TUNE.gestureGapMs;
    gestureTime = now;
    if (fresh) {
      gestureDistance = 0;
      wheelTailDirection = 0;
    }
    if (sceneFrame && sceneDirection === direction) return true;
    if (!sceneFrame && input === "wheel" && wheelTailDirection === direction) return true;
    const destination = nextStop(direction);
    if (destination === null) {
      if (sceneFrame) stopScene();
      return false;
    }
    if (Math.sign(gestureDistance) !== direction) gestureDistance = 0;
    gestureDistance += delta;
    const threshold = input === "touch" ? TUNE.touchThreshold : TUNE.sceneThreshold;
    if (Math.abs(gestureDistance) < threshold) return true;

    stopScene();
    const from = scrollY;
    let layout = geometry;
    let target = destination();
    const isFlight = Math.min(from, target) < anchor.offsetTop - 2;
    const flightTime = direction > 0 ? TUNE.flightTravelMs : TUNE.flightReturnMs;
    const duration = isFlight ? flightTime :
      Math.min(from, target) < geometry.dustEnd - 2 ? TUNE.coastTravelMs : TUNE.sectionTravelMs;
    sceneDirection = direction;
    downInputUntil = 0;
    wheelTailDirection = input === "wheel" ? direction : 0;
    function advance(time) {
      if (layout !== geometry) {
        layout = geometry;
        target = destination();
      }
      const progress = clamp((time - now) / duration);
      instant(from + (target - from) * smooth(progress));
      requestPaint();
      if (progress < 1) sceneFrame = requestAnimationFrame(advance);
      else stopScene();
    }
    sceneFrame = requestAnimationFrame(advance);
    return true;
  }

  function noteDownwardInput(keyboard = false) {
    if (reduced.matches || locked()) return;
    keyboardInput = keyboard;
    downInputUntil = performance.now() + 900;
    if (nearEnd()) startWave(keyboard);
  }

  window.addEventListener("scroll", () => {
    if (scrollY > lastY && downInputUntil > performance.now() && nearEnd()) startWave(keyboardInput);
    lastY = scrollY;
    requestPaint();
  }, { passive: true });

  window.addEventListener("wheel", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    if (event.cancelable && guideGesture(delta, "wheel")) {
      event.preventDefault();
      return;
    }
    if (event.deltaY > 0) noteDownwardInput();
    else downInputUntil = 0;
    if (locked() && event.cancelable) event.preventDefault();
  }, { passive: false });

  window.addEventListener("touchstart", event => {
    lastTouchY = event.touches.length === 1 ? event.touches[0].clientY : null;
    lastTouchX = event.touches.length === 1 ? event.touches[0].clientX : null;
    touchClaimed = false;
    gestureDistance = 0;
  }, { passive: true });

  window.addEventListener("touchmove", event => {
    if (event.touches.length !== 1 || lastTouchY === null) return;
    const y = event.touches[0].clientY;
    const x = event.touches[0].clientX;
    const delta = lastTouchY - y;
    const vertical = Math.abs(delta) >= Math.abs(lastTouchX - x);
    lastTouchX = x;
    if (event.cancelable && (touchClaimed || (vertical && guideGesture(delta, "touch")))) {
      if (sceneFrame) touchClaimed = true;
      lastTouchY = y;
      event.preventDefault();
      return;
    }
    if (lastTouchY - y > 2) noteDownwardInput();
    else if (y - lastTouchY > 2) downInputUntil = 0;
    lastTouchY = y;
    if (locked() && event.cancelable) event.preventDefault();
  }, { passive: false });

  const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
  const downKeys = new Set(["ArrowDown", "PageDown", "End", " "]);
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" || event.key === "Tab") stopScene();
    if (event.defaultPrevented || !scrollKeys.has(event.key) || event.altKey || event.metaKey || event.ctrlKey) return;
    if (locked()) {
      event.preventDefault();
      return;
    }
    if (event.target instanceof Element && event.target.closest("button,input,textarea,select,[contenteditable]")) return;
    if (event.key === " " && event.target instanceof Element && event.target.closest("a[href]")) return;
    if (event.key === "Home" || event.key === "End") stopScene();
    else {
      const direction = downKeys.has(event.key) && !event.shiftKey ? 1 : -1;
      if (guideGesture(direction * TUNE.sceneThreshold, "keyboard")) {
        event.preventDefault();
        return;
      }
    }
    if (downKeys.has(event.key) && !event.shiftKey) noteDownwardInput(true);
    else downInputUntil = 0;
    if (locked()) event.preventDefault();
  });

  function configure() {
    const enabled = !reduced.matches && glyphContext && raster && dustContext && fieldContext && waterContext;
    root.classList.toggle("journey-enabled", Boolean(enabled));
    if (enabled) {
      if (collage.dataset.photoPlacement === "pending") {
        if (collageVisibility) collageVisibility.observe(collage);
        else finishPhotoPlacement();
      }
      refresh();
      return;
    }
    stopWave();
    stopScene();
    finishPhotoPlacement();
    dust.dataset.active = "false";
    coast.inert = false;
    guide.removeAttribute("aria-hidden");
    guide.removeAttribute("tabindex");
    cancelAnimationFrame(paintFrame);
    paintFrame = 0;
  }

  window.addEventListener("pagehide", stopWave);
  window.addEventListener("pagehide", stopScene);
  window.addEventListener("hashchange", stopScene);
  window.addEventListener("resize", refresh, { passive: true });
  reduced.addEventListener("change", configure);
  compact.addEventListener("change", refresh);
  if (document.fonts && !document.fonts.check('300 16px "Montserrat"')) {
    document.fonts.load('300 16px "Montserrat"').then(() => {
      if (geometry && !reduced.matches) {
        sampleGlyphs(pin.clientWidth, pin.offsetHeight);
        requestPaint();
      }
    }).catch(() => {}); // Initial measurements already cover the fallback font.
  }
  configure();
})();
