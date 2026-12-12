// スクロール位置と入力をもとに、空から海岸、砂煙、Aboutの写真、最後の波を制御する。
// Canvas 2D API で粒子や波を描き、requestAnimationFrame で描画の直前に更新する。DOMの見た目は styles.css に渡す。
(() => {
  "use strict";

  // Animation timings and distances
  // 演出の調整値。名前が Ms で終わる値はミリ秒。進捗に使う小数は、その区間の開始を0、終了を1とした割合。
  const TUNE = Object.freeze({
    // 文字粒子の区間を画面高の何倍にするか。大きいほど消え切るまでのスクロール距離が長くなる。
    glyphDistance: 1.50,
    // ホイールとタッチに必要な入力距離。値を増やすと小さな入力では場面移動しにくくなる。
    sceneThreshold: 48,
    touchThreshold: 36,
    // 入力の間隔がこの時間を超えたら次の操作として扱う。長くすると短い間隔の入力がひと続きになりやすい。
    gestureGapMs: 180,
    // 空から海岸、海岸から空、海岸とAboutの間、ほかの区間の順に移動時間を指定する。長いほど移動がゆっくりになる。
    flightTravelMs: 2700,
    flightReturnMs: 2200,
    coastTravelMs: 1450,
    sectionTravelMs: 560,
    // 粒子化の開始、元の文字との切り替え完了、主な拡散の完了、粒子が薄れ始める進捗。値を上げると対応する変化が後ろへずれる。
    glyphStart: .20,
    glyphBlendEnd: .50,
    glyphSpreadEnd: .60,
    glyphFadeStart: .57,
    // 奥・中間・手前の雲の移動量の倍率。手前を大きくすると遠近感が強まる。
    cloudSpeeds: [0.95, 1.55, 2.05],
    // 砂煙が全面を覆った後に消える時間と、霞・砂粒の濃さが最大になる進捗、全面を覆い始める進捗。
    // 時間を増やすと長く残り、進捗のしきい値を増やすと各変化が遅くなる。
    dustFadeMs: 225,
    dustDensityEnd: .82,
    dustGrainDensityEnd: .51,
    dustCoverStart: .77,
    // Aboutの通常の写真が動き出す間隔。長くすると一枚ずつ現れる間が広がる。各写真の移動時間は styles.css。
    photoIntervalMs: 340,
    // 波の開始を基準にした装飾写真・文字の遅延。文字の間隔を長くすると、下から上へ動き始める時間差が広がる。
    // 押す力の立ち上がり時間を長くすると、揺れや傾きの目標がゆっくり大きくなる。
    waveDecorDelayMs: 1500,
    wavePushRampMs: 100,
    waveTextDelayMs: 1100,
    waveTextStaggerMs: 150,
    // 上昇量と横揺れの速度の倍率。値を増やすとそれぞれ高く浮き上がる、または左右に速く揺れる。
    waveLiftFactor: .70,
    waveSwaySpeed: .60,
    // 動き始めてから薄くなるまでの最短時間。長くすると浮遊を見せる時間が延びる。
    waveVisibleDriftMs: 250,
    // 波で覆うまでの時間と、波が消えるまでの総時間。差が海岸を見せながら波を薄くする時間になる。
    waveCoverMs: 2300,
    waveTotalMs: 3200,
    // 通常時と全面を覆った時の不透明度。veil の開始進捗を上げると、波が濃くなり始めるのが遅くなる。
    waveOpacity: .48,
    waveCoveredOpacity: .87,
    waveVeilStart: .83
  });

  // Page elements and drawing surfaces
  // index.html から各場面の要素を参照する。見出し・案内・装飾をこの順に分けることで、操作と描画を別々に制御できる。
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
  // DOMの並びを逆にし、画面下側にある案内から上側の見出しへ時間差を付ける。
  const waveText = [...contact.querySelectorAll("#contact-title, #contact-message, #contact-email, .ending-note")].reverse();
  const particles = hero.querySelector("canvas");
  const dust = document.querySelector(".sandstorm");
  const wave = document.querySelector(".wave-cover");
  const water = wave.querySelector(".wave-water");
  const texture = wave.querySelector(".wave-texture");
  // デコードが終わった時刻。未完了の間は Canvas のグラデーションだけで波を描く。
  let textureReadyAt = Infinity;
  // 波の画像を一度だけ読み込む。引数・戻り値はなく、HTMLの data-src を実際の src に設定する。
  const prepareWaveTexture = () => {
    if (texture.hasAttribute("src")) return;
    texture.src = texture.dataset.src;
    texture.decode().then(() => { textureReadyAt = performance.now(); }).catch(() => {});
  };
  // IntersectionObserver は要素が画面付近に入ったとき知らせる。下側の余裕を増やすほど画像を早く取りに行く。
  const wavePreload = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting) || reduced.matches) return;
    prepareWaveTexture();
    wavePreload.disconnect();
  }, { rootMargin: "0px 0px 60% 0px" }) : null;
  const glyphContext = particles.getContext("2d");
  const dustContext = dust.getContext("2d");
  const waterContext = water.getContext("2d");
  // 画面に載せないCanvasを、低解像度の砂の霞の生成と、文字の画素を読み取る下描きに使う。
  const field = document.createElement("canvas");
  const fieldContext = field.getContext("2d");
  const glyphRaster = document.createElement("canvas");
  const raster = glyphRaster.getContext("2d", { willReadFrequently: true });

  // Progress and drawing state
  // value を0〜1に収め、phase は start〜end の位置を進捗に変換する。smooth は端で変化がゆるやかな曲線を返す。
  const clamp = value => Math.min(1, Math.max(0, value));
  const phase = (value, start, end) => clamp((value - start) / (end - start));
  const smooth = value => value * value * (3 - 2 * value);
  // css は node にスタイルを書き込み、unit は数値を小数3桁の文字列にする。instant は y へ即時にスクロールする。
  const css = (node, name, value) => node.style.setProperty(name, value);
  const unit = value => value.toFixed(3);
  const instant = y => window.scrollTo({ top: y, behavior: "instant" });
  // locked は操作制限中、nearEnd は波の起動範囲内かを返す。easing は区間を phase と smooth で滑らかな進捗にする。
  const locked = () => root.classList.contains("intro-active") || waveState !== null;
  const nearEnd = () => root.scrollHeight - root.clientHeight - scrollY <= geometry?.waveLead;
  const easing = (value, start, end) => smooth(phase(value, start, end));

  // geometry は計測済みの画面寸法と場面の境界。名前の前回進捗は、海岸へ進んでいるか判定するために保持する。
  let geometry;
  let previousNameProgress = 0;
  // 文字・砂・泡の粒の配置と、砂の色や透明度を書き込む画素バッファ。画面の寸法が変わったときに再計算する。
  let dotGroups = [];
  let grains = [];
  let foam = [];
  let fieldPixels;
  // フレームIDは予約の重複防止とキャンセルに使う。再生中の時刻・入力の履歴は、各演出をまたいで保持する。
  let paintFrame = 0, refreshFrame = 0;
  // 砂煙の前回進捗とフェード開始時刻、コラージュの表示状態と開始時刻を保持する。
  let dustProgress = 0, dustFadeStart = 0;
  let collageVisible = false, photosStarted, photosTimer = 0;
  // waveState は波の開始時刻や浮遊要素の位置などをまとめ、停止時に null に戻す。
  let waveFrame = 0, waveState = null;
  // 下向き入力の有効期限と直前のスクロール位置を覚え、座標の変化がその操作に伴うかを判定する。
  let downInputUntil = 0, keyboardInput = false, lastTouchY = null, lastY = scrollY;
  let sceneFrame = 0, sceneDirection = 0;
  let gestureDistance = 0, gestureTime = -Infinity, wheelTailDirection = 0;
  let lastTouchX = null, touchClaimed = false;

  // seed から0以上1未満の疑似乱数を順に返す関数を作る。同じ seed で描き直すと粒の配置を再現できる。
  function randomSequence(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Hero lettering
  // Read the rendered text once per layout change. Original colours and glyphs
  // follow the browser's active font, including when a web font arrives later.
  // 文字の粒子化。幅 w・高さ h（px）の描画領域で文字を下描きし、濃い画素を dotGroups に記録する。戻り値はない。
  // 実際のフォントと位置を参照するため、切り替え直前の文字と粒の形が揃う。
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

  // 粒子化の progress（0〜1）から各粒の位置・透明度を求めて描く。戻り値はない。
  // 前のフレームの位置に加算せず進捗から計算するので、上に戻すと粒が元の文字へ集まる。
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
  // 砂煙。progress（0〜1）から進行方向に濃くなる低解像度の霞を作り、拡大した上に細かな砂粒を描く。戻り値はない。
  // 霞を画面と同じ解像度で毎回計算せず、砂粒を別に重ねて質感を保つ。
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

  // progress とフレーム時刻 time（ms）から砂煙の表示を管理する。戻り値はない。
  // 覆い切った後はスクロールが止まっても描画を予約し、経過時間で砂煙を消す。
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

  // 次の描画フレームに paint を一度だけ予約する。引数・戻り値はない。
  function requestPaint() {
    if (!paintFrame && geometry && !reduced.matches) paintFrame = requestAnimationFrame(paint);
  }

  // About photo placement
  // Aboutの写真配置を完了状態にする。タイマーと監視を解除し、上下に移動しても演出を繰り返さない。引数・戻り値はない。
  function finishPhotoPlacement() {
    clearTimeout(photosTimer);
    collageVisibility?.disconnect();
    photoUpdates.disconnect();
    collage.dataset.photoPlacement = "done";
  }

  // 写真ごとのCSS遅延と全体の終了時刻を設定する。引数・戻り値はない。
  // 貝・石は対象外。人物写真は直前の写真が収まってから始め、既に経過した時間は遅延から引く。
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
  // MutationObserver は portfolio.js による写真の差し替えを検知し、同じ開始時刻を使って新しい写真に遅延を設定する。
  const photoUpdates = new MutationObserver(schedulePhotoPlacement);
  const collageVisibility = "IntersectionObserver" in window ? new IntersectionObserver(([entry]) => {
    collageVisible = entry.isIntersecting;
    if (!collageVisible && collage.dataset.photoPlacement === "playing") finishPhotoPlacement();
    requestPaint();
  }) : null;

  // コラージュが見え、状態が pending の場合に配置演出を始める。開始時刻を記録し、引数・戻り値はない。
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
  // スクロールと画面の同期。time はフレームの時刻（ms）。現在の scrollY を各場面の進捗に変換し、CSSやCanvasを更新する。戻り値はない。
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

    // 空の演出の終盤で海岸を出す。到達付近で変化がゆるむ曲線を使い、画面が止まる直前の減速を表す。
    const coastProgress = phase(sky, .77, 1);
    // Reach peak descent speed earlier and taper smoothly to a stop.
    const descent = 1 - (1 - coastProgress) ** 3 * (1 + 3 * coastProgress);
    const landed = y >= flight;
    css(coast, "--coast-y", 100 * (1 - descent) + "%");
    css(coast, "--coast-feather", 38 * (1 - descent) + "%");
    coast.dataset.landed = String(landed);
    coast.inert = !landed;
    // 名前が現れる区間は着地後の画面高の19%。.19 を増やすと位置と不透明度が変わる区間が長くなり、24 は上昇距離（px）。
    // 前進時に有効になる不透明度の追従時間は、styles.css の data-name-entering に対応するルールで調整できる。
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

  // CSSで決まった高さと境界を実測し、geometry と描画用の粒を作り直す。引数・戻り値はない。
  // 毎フレームの描画とは分けて、画面サイズの変化など計り直す必要があるときに呼ぶ。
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
      viewportHeight: innerHeight,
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

  // リサイズなどで連続して呼ばれても、次のフレームで measure を一度だけ実行する。引数・戻り値はない。
  function refresh() {
    if (!refreshFrame) refreshFrame = requestAnimationFrame(measure);
  }

  // Wave drawing and return to the coast
  // Moving surface and foam share the same curve. The texture samples only
  // the water below the original photo's shoreline, keeping that edge hidden.
  // 波頭の描画と接触判定に使う曲線。waveCrest は画面高に対する波頭のY座標を、waveRipple は横位置 x（0〜1）と time（秒）で変わるうねりを返す。
  // waveRipple は周期の異なるサイン波を重ねる。各項の先頭の係数を大きくすると、上下のうねりが大きくなる。
  const waveCrest = progress => 1.14 - 1.32 * progress;
  const waveRipple = (x, time) => .033 * Math.sin(x * Math.PI * 2 - time * 3.4)
    + .010 * Math.sin(x * Math.PI * 5 + time * 4.1)
    + .003 * Math.sin(x * Math.PI * 15 - time * 5.8);
  // 泡の帯と波頭を透かす線の設定。offset は波頭からの距離、width は線の太さ、alpha は不透明度を表す。
  const waveBands = [{ offset: 4, width: 3, alpha: .51 }, { offset: 12, width: 2, alpha: .32 }, { offset: 28, width: 1.4, alpha: .19 }];
  const waveEdgeStrokes = [[18, .12], [12, .24], [6, .38]];

  // 覆いの進捗 progress（0〜1）と経過 time（秒）を使って波の1フレームを描く。戻り値はない。
  // Path2Dで波頭の形を共有し、水面の切り抜きと泡を同じ輪郭に沿わせる。
  function drawWave(progress, time) {
    const { width: w, height: h } = water;
    const ctx = waterContext;
    const crest = h * waveCrest(progress);
    const ripple = x => crest + h * waveRipple(x / w, time);

    ctx.clearRect(0, 0, w, h);
    if (crest > h * 1.05) return;
    // Reuse one curve for the water clip, the eroded edge and all foam bands.
    const edgeBottom = crest + h * .046;
    const showSurface = edgeBottom + Math.max(34, h * .105 + 11) >= 0;
    const surface = new Path2D();
    if (showSurface) {
      surface.moveTo(0, ripple(0));
      for (let x = 6; x < w; x += 6) surface.lineTo(x, ripple(x));
      surface.lineTo(w, ripple(w));
    }
    ctx.save();
    if (edgeBottom >= 0) {
      const area = new Path2D(surface);
      area.lineTo(w, h * 1.3);
      area.lineTo(0, h * 1.3);
      area.closePath();
      ctx.clip(area);
    }
    const gradient = ctx.createLinearGradient(0, crest, 0, crest + h * .7);
    gradient.addColorStop(0, "#8ed4c7");
    gradient.addColorStop(.25, "#278b99");
    gradient.addColorStop(1, "#104e66");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    // 波が先に始まった場合は、画像が使えるようになってから180msでなじませ、途中で水面が急に切り替わるのを避ける。
    const arrival = textureReadyAt - waveState.start;
    const textureOpacity = arrival <= 0 ? 1 : Number.isFinite(arrival) ? easing(time * 1000, arrival, arrival + 180) : 0;
    if (textureOpacity > 0) {
      const sourceTop = Math.round(texture.naturalHeight * .34);
      const sourceHeight = texture.naturalHeight - sourceTop;
      const scale = Math.max((w + 20) / texture.naturalWidth, h * 1.39 / sourceHeight);
      const textureWidth = texture.naturalWidth * scale;
      ctx.globalAlpha = .78 * textureOpacity;
      ctx.drawImage(texture, 0, sourceTop, texture.naturalWidth, sourceHeight,
        (w - textureWidth) / 2 + Math.sin(time * 1.6) * 8,
        crest - h * .15, textureWidth, sourceHeight * scale);
    }
    ctx.restore();

    if (!showSurface) return;
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    for (const [width, alpha] of waveEdgeStrokes) {
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.stroke(surface);
    }
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = "#e1fff9";
    for (const band of waveBands) {
      ctx.setLineDash([16 + band.offset, 8, 31, 5]);
      ctx.lineDashOffset = -time * (25 + band.offset);
      ctx.translate(0, band.offset);
      ctx.globalAlpha = band.alpha * .2;
      ctx.lineWidth = band.width + 5;
      ctx.stroke(surface);
      ctx.globalAlpha = band.alpha;
      ctx.lineWidth = band.width;
      ctx.stroke(surface);
      ctx.translate(0, -band.offset);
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

  // 浮遊する要素の初期状態を配列で返す。引数はなく、文字は下から順番に、装飾写真は同じ遅延で動き出す。
  // phase と rate は揺れのずれと速さ、weight と liftScale は揺れや上昇の強さ、vx・vy は衝突で変わる速度を保持する。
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
        drift: 0, tilt: 0, offsetX: 0, offsetY: 0, vx: 0, vy: 0,
        x: 0, y: 0, wetSince: Infinity
      };
    });
  }

  // body の中心と、回転した要素を囲む長方形の半幅・半高さを更新する。戻り値はない。
  // 矩形は画面の横・縦方向に揃えるため、傾いた画像同士でも重なりを比較しやすい。
  function updateFloaterBounds(body) {
    const radians = body.baseAngle + body.tilt * Math.PI / 180;
    const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians));
    body.centerX = body.baseX + body.x * body.baseCos - body.y * body.baseSin;
    body.centerY = body.baseY + body.x * body.baseSin + body.y * body.baseCos;
    body.halfWidth = (body.width * cos + body.height * sin) / 2;
    body.halfHeight = (body.width * sin + body.height * cos) / 2;
  }

  // floaters の寸法と元の中心座標を実測して保存する。戻り値はない。
  // 現在の演出による移動量を実測位置から引き、画面サイズが変わっても変形を二重に数えないようにする。
  function measureFloaters(floaters) {
    const pageY = scrollY;
    for (const body of floaters) {
      const style = getComputedStyle(body.element);
      const rect = body.element.getBoundingClientRect();
      body.width = parseFloat(style.width);
      body.height = parseFloat(style.height);
      // CSS individual rotation is applied outside the animated transform.
      body.baseAngle = (parseFloat(style.rotate) || 0) * Math.PI / 180;
      body.baseCos = Math.cos(body.baseAngle);
      body.baseSin = Math.sin(body.baseAngle);
      body.baseX = rect.left + rect.width / 2 - body.x * body.baseCos + body.y * body.baseSin;
      body.baseY = rect.top + rect.height / 2 + pageY - body.x * body.baseSin - body.y * body.baseCos;
      updateFloaterBounds(body);
    }
    waveState.measureFloaters = false;
  }

  // floaters の各組を比べ、重なっている要素に逆向きの力を加える。力を各要素に書き込み、戻り値はない。
  // 角では横と縦の力を混ぜ、深く重なっても力が急増しないようにして、位置を瞬時に補正する代わりに滑らかに押し合う。
  function applyContactForces(floaters) {
    for (const body of floaters) body.forceX = body.forceY = 0;
    for (let i = 0; i < floaters.length; i++) {
      for (let j = i + 1; j < floaters.length; j++) {
        const a = floaters[i], b = floaters[j];
        const dx = a.centerX - b.centerX;
        const dy = a.centerY - b.centerY;
        const overlapX = a.halfWidth + b.halfWidth - Math.abs(dx);
        const overlapY = a.halfHeight + b.halfHeight - Math.abs(dy);
        const depth = Math.min(overlapX, overlapY);
        if (depth <= 0) continue;
        // Blend contact normals near corners and limit pressure on deep overlaps.
        const horizontal = easing(overlapY - overlapX, -12, 12);
        const pressure = 440 * Math.tanh(depth / 14);
        const fx = pressure * horizontal * Math.tanh(dx / 8);
        const fy = pressure * (1 - horizontal) * Math.tanh(dy / 8);
        a.forceX += fx;
        b.forceX -= fx;
        a.forceY += fy;
        b.forceY -= fy;
      }
    }

  }

  // 波の経過 time（ms）と覆いの進捗 progress（0〜1）で、要素の位置・揺れ・傾き・透明度を更新する。戻り値はない。
  function updateFloaters(time, progress) {
    const { floaters, lastTime } = waveState;
    waveState.lastTime = time;
    if (waveState.measureFloaters) {
      measureFloaters(floaters);
    }
    applyContactForces(floaters);
    const { viewportWidth, viewportHeight } = waveState;
    const pageY = scrollY;
    const crest = waveCrest(progress);
    for (const body of floaters) {
      const depth = body.centerY + body.halfHeight - pageY;
      const waveY = viewportHeight * (crest + waveRipple(clamp(body.centerX / viewportWidth), time / 1000));
      if (waveY <= depth && body.wetSince === Infinity) body.wetSince = time;
      if (time <= body.delay) continue;
      const age = time - body.delay;
      // dt はフレーム間の秒数。フレームが遅れたときも一度に進める量に上限を設けて、要素の急な飛びを抑える。
      const dt = Math.min(50, age, time - lastTime) / 1000;
      const push = easing(age, 0, TUNE.wavePushRampMs) * progress * body.weight;
      const sway = age / 138 * TUNE.waveSwaySpeed * body.rate + body.phase;
      const drift = 13 * push * (.78 * Math.sin(sway) + .22 * Math.sin(.53 * sway + body.phase));
      const spin = age / 315 / body.rate + 1.3 * body.phase;
      const tilt = 2.7 * push * (.8 * Math.sin(spin) + .2 * Math.sin(.63 * spin + body.phase));
      // 現在の揺れを残しつつ目標に近づける。.08 秒を大きくすると追従が緩やかになる。
      const follow = -Math.expm1(-dt / .08);
      body.drift += (drift - body.drift) * follow;
      body.tilt += (tilt - body.tilt) * follow;

      // Damped contact response preserves velocity between frames.
      // 衝突による位置のずれを、戻す力と速度を弱める力で解消する。フレーム内を小さな刻みに分け、揺れを安定させる。
      const steps = Math.max(1, Math.ceil(dt * 120));
      const step = dt / steps;
      for (let n = 0; n < steps; n++) {
        body.vx += (body.forceX - 32 * body.offsetX - 12 * body.vx) * step;
        body.vy += (body.forceY - 32 * body.offsetY - 12 * body.vy) * step;
        body.offsetX += body.vx * step;
        body.offsetY += body.vy * step;
      }
      const lift = -.24 * viewportHeight * TUNE.waveLiftFactor * body.weight * body.liftScale
        * easing(time, body.delay, TUNE.waveCoverMs);
      body.x = body.drift + body.offsetX;
      body.y = lift + body.offsetY;
      updateFloaterBounds(body);
      body.element.style.transform = `translate(${body.x}px, ${body.y}px) rotate(${body.tilt}deg)`;
      // 波に触れ、かつ浮いている時間を確保してから薄くする。条件を満たす時刻は要素ごとに異なる。
      const fadeStart = Math.max(body.wetSince, body.delay + TUNE.waveVisibleDriftMs);
      if (time > fadeStart && fadeStart < TUNE.waveCoverMs) {
        body.element.style.opacity = unit(1 - easing(time, fadeStart, TUNE.waveCoverMs));
      }
    }
  }

  // 終了処理。スタイル・監視・操作制限を解除し、必要に応じてフォーカスを戻す。引数・戻り値はない。
  function stopWave() {
    if (!waveState) return;
    const { crossed, keyboard, priorFocus, floaters, resizeObserver } = waveState;
    waveState = null;
    cancelAnimationFrame(waveFrame);
    root.classList.remove("wave-running");
    root.style.removeProperty("--wave-gutter");
    wave.dataset.active = "false";
    resizeObserver?.disconnect();
    for (const body of floaters) {
      body.element.style.removeProperty("transform");
      body.element.style.removeProperty("opacity");
    }
    if (!root.classList.contains("intro-active")) main.inert = false;
    downInputUntil = 0;
    const target = crossed ? (keyboard || priorFocus ? anchor : null) : priorFocus;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }

  // プロフィールのアンカーに即時移動し、同じフレームで海岸を描画する。引数・戻り値はない。
  // 次のフレームまで待つと、波が薄れ始めたときに海岸の代わりに砂浜などが一瞬見えることがある。
  function moveToCoast() {
    instant(scrollY + anchor.getBoundingClientRect().top);
    lastY = scrollY;
    // Reveal the landed scene in the same frame as the covered scroll jump.
    cancelAnimationFrame(paintFrame);
    paint(performance.now());
  }

  // 波が覆った時点の場面切り替えを一度だけ行う。履歴を増やさずURLのハッシュを消し、海岸へ移動する。引数・戻り値はない。
  function crossWave() {
    if (waveState.crossed) return;
    waveState.crossed = true;
    if (location.hash) history.replaceState(history.state, "", location.href.split("#")[0]);
    for (const { element } of waveState.floaters) element.style.opacity = "0";
    moveToCoast();
  }

  // 終幕の波を開始し、再生状態とCanvasの表示を準備する。keyboard は終了後のフォーカス復帰に使う。戻り値はない。
  // 本文は inert で操作対象から外し、ResizeObserver が要素のサイズ変化を通知したら当たり判定用の寸法を計り直す。
  function startWave(keyboard) {
    if (locked() || reduced.matches || !geometry) return;
    prepareWaveTexture();
    waveState = {
      start: performance.now(), crossed: false, keyboard,
      viewportWidth: innerWidth, viewportHeight: innerHeight,
      priorFocus: main.contains(document.activeElement) ? document.activeElement : null
    };
    downInputUntil = 0;
    css(wave, "--wave-width", waveState.viewportWidth + "px");
    css(wave, "--wave-opacity", "0");
    wave.dataset.active = "true";
    main.inert = true;
    css(root, "--wave-gutter", innerWidth - document.body.offsetWidth + "px");
    root.classList.add("wave-running");
    waveState.floaters = createFloaters();
    waveState.lastTime = 0;
    waveState.measureFloaters = true;
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => { if (waveState) waveState.measureFloaters = true; });
      observer.observe(contact);
      for (const { element } of waveState.floaters) observer.observe(element);
      waveState.resizeObserver = observer;
    }
    waveFrame = requestAnimationFrame(waveTick);
  }

  // now（描画フレームの時刻、ms）から波を進める。覆う、海岸へ切り替える、波を薄くする、の順で進み、戻り値はない。
  // 描画解像度だけを画面に応じて落とし、波のCSS上の幅はスクロールバー分も含めて画面全体を覆う。
  function waveTick(now) {
    const scale = compact.matches ? .74 : 1;
    if (waveState.viewportWidth !== innerWidth || waveState.viewportHeight !== innerHeight) {
      waveState.viewportWidth = innerWidth;
      waveState.viewportHeight = innerHeight;
      css(wave, "--wave-width", waveState.viewportWidth + "px");
      waveState.measureFloaters = true;
      if (waveState.crossed) moveToCoast();
    }
    const width = Math.round(waveState.viewportWidth * scale);
    const height = Math.round(waveState.viewportHeight * scale);
    if (water.width !== width || water.height !== height) {
      water.width = width;
      water.height = height;
    }
    const time = now - waveState.start;
    const covered = time >= TUNE.waveCoverMs;
    const withdraw = easing(time, TUNE.waveCoverMs, TUNE.waveTotalMs);
    const progress = easing(time, 0, TUNE.waveCoverMs);
    const veil = easing(progress, TUNE.waveVeilStart, 1);
    css(wave, "--wave-opacity", unit((TUNE.waveOpacity + (TUNE.waveCoveredOpacity - TUNE.waveOpacity) * veil) * (1 - withdraw)));
    drawWave(progress, time / 1000);

    if (covered) crossWave();
    if (!covered && time >= Math.min(TUNE.waveDecorDelayMs, TUNE.waveTextDelayMs)) {
      updateFloaters(time, progress);
    }
    if (time >= TUNE.waveTotalMs) stopWave();
    else waveFrame = requestAnimationFrame(waveTick);
  }

  // Scroll input and accessibility settings
  // 自動スクロールの予約と入力の累積を取り消す。引数・戻り値はない。
  function stopScene() {
    cancelAnimationFrame(sceneFrame);
    sceneFrame = 0;
    sceneDirection = 0;
    gestureDistance = 0;
  }

  // Read tall content normally. Only its section boundaries and the two
  // pinned journeys take over a vertical gesture.
  // 停止位置は関数として並べ、呼ぶ時点でのページ内座標（px）を求める。画像や画面サイズの変化で位置がずれても追従できる。
  const stops = [
    () => 0,
    () => anchor.offsetTop,
    () => geometry.dustEnd,
    () => projects.getBoundingClientRect().top + scrollY,
    () => contact.getBoundingClientRect().top + scrollY
  ];

  // direction（下は1、上は-1）から次の停止位置を求める関数を返す。固定演出区間の外で目的地が遠い場合は null を返し、通常のスクロールに任せる。
  function nextStop(direction) {
    const target = (direction > 0 ? stops : [...stops].reverse())
      .find(position => direction * (position() - scrollY) > 2);
    if (target === undefined) return null;
    const inJourney = scrollY < geometry.dustEnd - 2 ||
      (direction < 0 && scrollY <= geometry.dustEnd + 2);
    return inJourney || Math.abs(target() - scrollY) <= geometry.h * .35 ? target : null;
  }

  // 縦方向の入力差 delta（px）を、input（ホイール・タッチ・キー）ごとのしきい値で判定する。
  // 場面移動側で入力を使った場合は true を返し、呼び出し元がブラウザー標準の移動を止める。false なら標準操作に任せる。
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
    // 同方向に移動中、または同じホイール操作の慣性が残っている間は、続けて次の場面へ進まないようにする。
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
    // time（フレーム時刻、ms）に対応するスクロール位置を設定する。再計測時は同じ目的地を求め直し、最後に予約を解除する。戻り値はない。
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

  // 下方向への操作を記録し、既に最下部付近なら波を始める。keyboard はキー入力を示す。戻り値はない。
  // 900ms の有効期間は、入力時点で範囲外でも、その操作で範囲に入ったときに波を起動するために使う。
  function noteDownwardInput(keyboard = false) {
    if (reduced.matches || locked()) return;
    keyboardInput = keyboard;
    downInputUntil = performance.now() + 900;
    if (nearEnd()) startWave(keyboard);
  }

  // 入力イベント。スクロール位置の更新と、入力を演出に使うかどうかの判定を分ける。
  window.addEventListener("scroll", () => {
    if (scrollY > lastY && downInputUntil > performance.now() && nearEnd()) startWave(keyboardInput);
    lastY = scrollY;
    requestPaint();
  }, { passive: true });

  // ホイールの単位（ピクセル・行・ページ）をピクセル相当に揃える。横方向や修飾キー付きの操作はブラウザーに任せる。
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

  // 指が1本の縦スワイプを対象にし、既に演出に使ったジェスチャーをブラウザーのスクロールと二重に処理しない。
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

  // キー操作。リンクや入力欄の操作を優先し、波の最中の Escape は再生を切り上げて海岸の操作位置に戻す。
  const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
  const downKeys = new Set(["ArrowDown", "PageDown", "End", " "]);
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && waveState && !event.defaultPrevented) {
      event.preventDefault();
      waveState.keyboard = true;
      crossWave();
      stopWave();
      return;
    }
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

  // スキップリンクは移動後に見出しへフォーカスを渡す。preventScroll でフォーカスによる二度目のスクロールを防ぐ。
  main.querySelector(".keyboard-nav").addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    stopScene();
    const profile = link.hash === "#profile";
    const section = profile ? anchor : about;
    if (link.hash !== location.hash) history.pushState(history.state, "", link.hash);
    instant(scrollY + section.getBoundingClientRect().top);
    if (geometry && root.classList.contains("journey-enabled")) {
      cancelAnimationFrame(paintFrame);
      paint(performance.now());
    }
    document.getElementById(profile ? "profile-title" : "about-title").focus({ preventScroll: true });
  });

  // OSなどの動きを減らす設定とCanvasの利用可否に応じて演出を有効化する。引数・戻り値はない。
  // 演出を外す際は再生や監視を止め、通常の縦スクロールとリンク操作に復帰させる。
  function configure() {
    const enabled = !reduced.matches && glyphContext && raster && dustContext && fieldContext && waterContext;
    root.classList.toggle("journey-enabled", Boolean(enabled));
    if (enabled) {
      if (!texture.hasAttribute("src")) wavePreload?.observe(contact);
      if (collage.dataset.photoPlacement === "pending") {
        if (collageVisibility) collageVisibility.observe(collage);
        else finishPhotoPlacement();
      }
      refresh();
      return;
    }
    wavePreload?.disconnect();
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

  // ページの履歴移動・リサイズ・設定変更を監視し、再生の停止や再計測につなげる。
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
