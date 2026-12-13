"use strict";

window.portfolioAnimation.createParticles = function (hero, dust) {
  const { TUNE, clamp, compact, easing, phase, smooth, randomSequence } = window.portfolioAnimation;
  const particles = hero.querySelector(".sky-particles");
  const glyphContext = particles.getContext("2d");
  const dustContext = dust.getContext("2d");
  // 画面に載せないCanvasを、低解像度の砂の霞の生成と、文字の画素を読み取る下描きに使う。
  const field = document.createElement("canvas");
  const fieldContext = field.getContext("2d");
  const glyphRaster = document.createElement("canvas");
  const raster = glyphRaster.getContext("2d", { willReadFrequently: true });

  if (!glyphContext || !dustContext || !fieldContext || !raster) return null;

  let dotGroups, fieldPixels, noise, grains;
  let glyphsVisible = false;
  let dustProgress = -1;
  let small;

  // 文字の位置とフォントを一度だけ読み、粒子化と逆再生で同じ座標を使う。
  function sampleGlyphs() {
    const { width: w, height: h } = particles;
    const bounds = hero.getBoundingClientRect();
    const random = randomSequence(1500);
    glyphRaster.width = w;
    glyphRaster.height = h;
    dotGroups = [...hero.querySelectorAll(".hero-dissolve")].map(el => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      const text = el.textContent.trim();
      const size = parseFloat(style.fontSize);
      raster.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      if ("letterSpacing" in raster) raster.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      const metrics = raster.measureText(text);
      const ascent = metrics.fontBoundingBoxAscent ?? size * .8;
      const descent = metrics.fontBoundingBoxDescent ?? size * .2;
      const x = rect.left - bounds.left;
      const y = rect.top - bounds.top + (rect.height + ascent - descent) / 2;
      const left = Math.max(0, Math.floor(x - 2));
      const top = Math.max(0, Math.floor(y - ascent - 2));
      const width = Math.min(w - left, Math.ceil(metrics.width + 5));
      const height = Math.min(h - top, Math.ceil(ascent + descent + 5));
      const dots = [];
      if (width <= 0 || height <= 0) return { color: style.color, dots };
      raster.clearRect(left, top, width, height);
      raster.fillText(text, x, y);
      const { data } = raster.getImageData(left, top, width, height);
      const step = size >= 44 ? (small ? 4 : 5) : (small ? 3 : 2);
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
            radius: (small ? 1.05 : 1.2) + 1.55 * random()
          });
        }
      }
      return { color: style.color, dots };
    });
    // 保持するのは座標だけ。画面大の下描きバッファを解放する。
    glyphRaster.width = 0;
  }

  // スクロールの開始から粒子が見え始めるまでの間に下描きを済ませる。
  function drawGlyphs(progress) {
    if (!dotGroups && progress > 0 && progress < 1) sampleGlyphs();
    if (glyphsVisible) glyphContext.clearRect(0, 0, particles.width, particles.height);
    glyphsVisible = progress > TUNE.glyphStart && progress < 1;
    if (!glyphsVisible) return;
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

  // sin(位置 - 時間) を加法定理で分ける。各画素の位置に依存する項は解像度ごとに一度だけ計算する。
  function prepareDust() {
    const width = field.width = small ? 95 : 155;
    const height = field.height = small ? 104 : 97;
    fieldPixels = fieldContext.createImageData(width, height);
    noise = new Float32Array(fieldPixels.data.length);
    for (let row = 0; row < height; row++) {
      const y = row / height;
      for (let col = 0; col < width; col++) {
        const x = col / width;
        const index = (row * width + col) * 4;
        const strength = Math.cos(26 * y - 4 * x);
        noise[index] = Math.sin(13 * x + 15 * y) * strength;
        noise[index + 1] = Math.cos(13 * x + 15 * y) * strength;
        noise[index + 2] = Math.sin(24 * x - 31 * y);
        noise[index + 3] = Math.cos(24 * x - 31 * y);
      }
    }
    const random = randomSequence(7807);
    grains = Array.from({ length: small ? 730 : 2300 }, () => ({
      x: random() * 1.25 - .64, y: random() * 1.05 - .04,
      angle: random() * Math.PI * 2, speed: .52 + random() * .96,
      size: .37 + random() * 1.01, alpha: .10 + random() * .59,
      light: random() > .39
    }));
  }

  // 低解像度の霞を拡大し、細かな砂粒を上に重ねて質感を保つ。
  function drawDust(progress) {
    if (progress === dustProgress) return;
    dustProgress = progress;
    if (!fieldPixels) prepareDust();
    const { width, height } = field;
    const data = fieldPixels.data;
    const gustCos = Math.cos(18 * progress), gustSin = Math.sin(18 * progress);
    const tintCos = Math.cos(22 * progress), tintSin = Math.sin(22 * progress);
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
        const index = (row * width + col) * 4;
        const gust = noise[index] * gustCos - noise[index + 1] * gustSin;
        const colour = 6 * gust + 4 * (noise[index + 2] * tintCos - noise[index + 3] * tintSin);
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

  // Canvas は同じ寸法を書き戻すだけでも消去される。svh と実際の表示領域は別々に追跡する。
  function resize(w, h, viewportWidth, viewportHeight) {
    if (small !== compact.matches) {
      small = compact.matches;
      fieldPixels = null;
      dustProgress = -1;
      dotGroups = null;
    }
    if (particles.width !== w || particles.height !== h) {
      particles.width = w;
      particles.height = h;
      glyphsVisible = false;
      dotGroups = null;
    }
    if (dust.width !== viewportWidth || dust.height !== viewportHeight) {
      dust.width = viewportWidth;
      dust.height = viewportHeight;
      dustProgress = -1;
    }
  }

  return { drawGlyphs, drawDust, resize, invalidateFont() { dotGroups = null; } };
};
