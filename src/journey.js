// 空・海岸・砂浜の進捗と入力を同期する。描画処理は particles.js と wave.js に分ける。
(() => {
  "use strict";
  const { TUNE, clamp, compact, css, easing, phase, reduced, smooth, unit,
    createParticles, createWave } = window.portfolioAnimation;

  const root = document.documentElement;
  const main = document.querySelector("main");
  const journey = document.getElementById("journey");
  const pin = journey.querySelector(".flight-pin");
  const anchor = document.getElementById("profile");
  const hero = journey.querySelector(".sky");
  const guide = hero.querySelector(".scroll-note");
  const coast = journey.querySelector(".coast");
  const cloudInterior = journey.querySelector(".cloud-inside");
  const clouds = [...journey.querySelectorAll(".cloud")].map((element, index) => ({
    element,
    speed: TUNE.cloudSpeeds[Math.floor(index / 2)],
    delay: index % 2 ? .035 : 0
  }));
  const about = document.getElementById("about");
  const projects = document.getElementById("projects");
  const collage = document.getElementById("about-photos");
  const contact = document.getElementById("contact");

  const dust = document.querySelector(".sandstorm");
  const particles = createParticles(hero, dust);
  const wave = createWave({ main, contact, anchor, moveToCoast });
  const locked = () => root.classList.contains("intro-active") || wave?.running;
  const nearEnd = () => geometry && root.scrollHeight - root.clientHeight - scrollY <= geometry.waveLead;
  const instant = y => window.scrollTo({ top: y, behavior: "instant" });

  let geometry, lastFlightY;
  let previousNameProgress = 0;
  let paintFrame = 0, needsMeasure = false;
  let dustProgress = 0, dustFadeStart = 0;
  let collageVisible = false, photosStarted, photosTimer = 0;
  // 下向き入力の有効期限と直前のスクロール位置を覚え、座標の変化がその操作に伴うかを判定する。
  let downInputUntil = 0, keyboardInput = false, lastTouchY = null, lastY = scrollY;
  let scene = null;
  let gestureDistance = 0, gestureTime = -Infinity, wheelTailDirection = 0;
  let lastTouchX = null, touchClaimed = false;

  // 砂が全面を覆った後だけ時間でフェードする。逆方向に動いたら直ちに位置に同期する。
  function paintDust(progress, time) {
    if (progress < 1) dustFadeStart = 0;
    if (progress === 1 && dustProgress > 0 && dustProgress < 1) dustFadeStart = time;
    dustProgress = progress;
    const fading = dustFadeStart > 0 && time - dustFadeStart < TUNE.dustFadeMs;
    const active = (progress > 0 && progress < 1) || fading;
    if (dust.dataset.active !== String(active)) dust.dataset.active = String(active);
    if (!active) {
      dustFadeStart = 0;
      return;
    }
    particles.drawDust(progress);
    dust.style.opacity = fading ? unit(1 - easing(time - dustFadeStart, 0, TUNE.dustFadeMs)) : "1";
    if (fading) requestPaint();
  }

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
    // 読み取りを先にまとめ、遅延の書き込みによるスタイル再計算を挟まない。
    const durations = photos.map(photo => {
      const value = getComputedStyle(photo).getPropertyValue("--photo-place-duration").trim();
      return parseFloat(value) * (value.endsWith("ms") ? 1 : 1000);
    });
    let sequenceMs = 0;
    photos.forEach((photo, index) => {
      const start = photo === portrait ? sequenceMs : index * TUNE.photoIntervalMs;
      css(photo, "--photo-delay", start - elapsed + "ms");
      sequenceMs = Math.max(sequenceMs, start + durations[index]);
    });
    clearTimeout(photosTimer);
    photosTimer = setTimeout(finishPhotoPlacement, Math.max(0, sequenceMs - elapsed) + 50);
  }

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

  // 空の文字と雲は海岸に着いた時点で更新を止め、戻るときは同じ進捗から再開する。
  function paintSky(y) {
    const { h, flight, cloudDrift } = geometry;
    const dissolve = phase(y, 0, h * TUNE.glyphDistance);
    particles.drawGlyphs(dissolve);
    css(hero, "--letter-opacity", unit(1 - easing(dissolve, TUNE.glyphStart, TUNE.glyphBlendEnd)));
    const hidden = dissolve >= TUNE.glyphBlendEnd;
    if (hidden !== guide.hasAttribute("aria-hidden")) {
      if (hidden) {
        guide.inert = true;
        guide.setAttribute("aria-hidden", "true");
      } else {
        guide.inert = false;
        guide.removeAttribute("aria-hidden");
      }
    }

    const sky = phase(y, h * .32, flight);
    css(hero, "--clear-sky", unit(easing(sky, .02, .50)));
    for (const { element, speed, delay } of clouds) {
      const travel = phase(sky, .045 + delay, .91);
      const visible = easing(sky, .04 + delay, .25 + delay) * (1 - easing(sky, .59, .79));
      element.style.transform = "translateY(" + (-h * travel * speed * cloudDrift) + "px)";
      element.style.opacity = unit(visible);
    }
    cloudInterior.style.opacity = unit(.90 * easing(sky, .26, .48) * (1 - easing(sky, .48, .72)));

    // 雲を抜けてから減速し、着地時の速度をゼロにする。
    const coastProgress = phase(sky, .77, 1);
    const descent = 1 - (1 - coastProgress) ** 3 * (1 + 3 * coastProgress);
    css(coast, "--coast-y", 100 * (1 - descent) + "%");
    css(coast, "--coast-feather", 38 * (1 - descent) + "%");
  }

  function paintCoast(y) {
    const { flight, h } = geometry;
    const landed = y >= flight;
    if (coast.dataset.landed !== String(landed)) {
      coast.dataset.landed = String(landed);
    }
    const inactive = !landed;
    if (coast.inert !== inactive) coast.inert = inactive;

    // 着地してからの前進時だけ名前の不透明度を遅らせる。波からの復帰と逆再生は即時反映する。
    const name = easing(y - flight, 0, h * TUNE.nameDistance);
    if (name < previousNameProgress || wave.running || !landed) {
      if (coast.dataset.nameEntering) delete coast.dataset.nameEntering;
    } else if (name > previousNameProgress && name < 1 && !coast.dataset.nameEntering) {
      coast.dataset.nameEntering = "true";
    }
    previousNameProgress = name;
    css(coast, "--name-opacity", unit(name));
    css(coast, "--name-y", TUNE.nameRise * (1 - name) + "px");
  }

  // スクロールと描画の予約を一本化する。自動移動したフレーム内でその位置の演出も更新する。
  function requestPaint() {
    if (!paintFrame && (geometry || needsMeasure)) paintFrame = requestAnimationFrame(paint);
  }

  function paint(time) {
    paintFrame = 0;
    if (needsMeasure) measure();
    if (!geometry) return;
    if (scene) advanceScene(time);
    const { flight, dustStart, dustEnd } = geometry;
    const y = scrollY;
    const arrived = y >= dustEnd;
    if (journey.dataset.arrived !== String(arrived)) {
      journey.dataset.arrived = String(arrived);
      css(about, "--about-opacity", arrived ? "1" : "0");
      if (arrived) coast.inert = true;
      lastFlightY = undefined;
    }
    paintDust(phase(y, dustStart, dustEnd), time);
    if (arrived) {
      startPhotoPlacement();
      return;
    }
    if (collage.dataset.photoPlacement === "playing") finishPhotoPlacement();

    // 着地後の静止区間と砂煙中は、背後にある空や海岸を描き直さない。
    const flightY = Math.min(y, geometry.profile);
    if (flightY === lastFlightY) return;
    if (lastFlightY === undefined || lastFlightY < flight || flightY < flight) paintSky(flightY);
    paintCoast(flightY);
    lastFlightY = flightY;
  }

  // 100svh の固定領域と実際の表示領域を区別する。アンカーの top が降下距離、余白を含む位置が停止位置。
  function measure() {
    needsMeasure = false;
    const h = pin.offsetHeight;
    const w = pin.clientWidth;
    if (!w || !h) return;
    const flight = Math.round(parseFloat(getComputedStyle(anchor).top));
    const dustEnd = journey.offsetHeight - h;
    const rootStyle = getComputedStyle(root);
    const dustLength = parseFloat(rootStyle.getPropertyValue("--handoff-length")) * h / 100;
    geometry = {
      h, flight, profile: anchor.offsetTop, dustStart: dustEnd - dustLength, dustEnd,
      viewportHeight: innerHeight,
      cloudDrift: compact.matches ? TUNE.compactCloudDrift : 1,
      waveLead: parseFloat(rootStyle.getPropertyValue("--wave-lead"))
    };
    particles.resize(w, h, root.clientWidth, innerHeight);
    lastFlightY = undefined;
  }

  function refresh() {
    if (!root.classList.contains("journey-enabled")) return;
    needsMeasure = true;
    requestPaint();
  }

  function jumpTo(y) {
    stopScene();
    instant(y);
    lastY = scrollY;
    if (geometry || needsMeasure) {
      cancelAnimationFrame(paintFrame);
      paint(performance.now());
    }
  }

  function moveToCoast() {
    jumpTo(anchor.offsetTop);
  }

  function stopScene() {
    scene = null;
    gestureDistance = 0;
  }

  // 長い本文は自由にスクロールできるよう、固定区間外では近くの区切りだけに吸着する。
  const stops = [
    () => 0,
    () => geometry.profile,
    () => geometry.dustEnd,
    () => projects.getBoundingClientRect().top + scrollY,
    () => contact.getBoundingClientRect().top + scrollY
  ];

  function nextStop(direction) {
    const y = scrollY;
    const ahead = position => direction * (position() - y) > 2;
    const target = direction > 0 ? stops.find(ahead) : stops.findLast(ahead);
    if (!target) return null;
    const inJourney = y < geometry.dustEnd - 2 || (direction < 0 && y <= geometry.dustEnd + 2);
    return inJourney || Math.abs(target() - y) <= geometry.h * TUNE.snapDistance ? target : null;
  }

  // 途中で引き返しても、元の区間と同じ時間でイージングを最後まで再生する。
  function travelTime(from, to) {
    const start = Math.min(from, to);
    if (start < geometry.profile - 2) return to > from ? TUNE.flightTravelMs : TUNE.flightReturnMs;
    return start < geometry.dustEnd - 2 ? TUNE.coastTravelMs : TUNE.sectionTravelMs;
  }

  function startScene(destination, input) {
    const from = scrollY;
    const target = destination();
    const direction = Math.sign(target - from);
    scene = {
      from, target, destination, direction, layout: geometry,
      start: performance.now(), duration: travelTime(from, target)
    };
    gestureDistance = 0;
    downInputUntil = 0;
    wheelTailDirection = input === "wheel" ? direction : 0;
    requestPaint();
  }

  function advanceScene(time) {
    if (scene.layout !== geometry) {
      scene.layout = geometry;
      scene.target = scene.destination();
    }
    const progress = clamp((time - scene.start) / scene.duration);
    instant(scene.from + (scene.target - scene.from) * smooth(progress));
    if (progress < 1) requestPaint();
    else stopScene();
  }

  // 縦方向の入力差 delta（px）を、input（ホイール・タッチ・キー）ごとのしきい値で判定する。
  // 場面移動側で入力を使った場合は true を返し、呼び出し元がブラウザー標準の移動を止める。false なら標準操作に任せる。
  function guideGesture(delta, input) {
    if (!geometry || locked() || !delta) return false;
    const direction = Math.sign(delta);
    const now = performance.now();
    const fresh = now - gestureTime > TUNE.gestureGapMs;
    gestureTime = now;
    if (fresh) {
      gestureDistance = 0;
      wheelTailDirection = 0;
    }
    // 同方向に移動中、または同じホイール操作の慣性が残っている間は、続けて次の場面へ進まないようにする。
    if (scene?.direction === direction) {
      gestureDistance = 0;
      return true;
    }
    if (!scene && input === "wheel" && wheelTailDirection === direction) return true;
    const destination = nextStop(direction);
    if (destination === null) {
      if (scene) stopScene();
      return false;
    }
    if (Math.sign(gestureDistance) !== direction) gestureDistance = 0;
    gestureDistance += delta;
    const threshold = input === "touch" ? TUNE.touchThreshold : TUNE.sceneThreshold;
    if (Math.abs(gestureDistance) < threshold) return true;

    startScene(destination, input);
    return true;
  }

  function startWave(keyboard) {
    if (!geometry || locked()) return;
    stopScene();
    downInputUntil = 0;
    wave.start(keyboard);
  }

  // 下方向への操作を記録し、既に最下部付近なら波を始める。keyboard はキー入力を示す。戻り値はない。
  // 900ms の有効期間は、入力時点で範囲外でも、その操作で範囲に入ったときに波を起動するために使う。
  function noteDownwardInput(keyboard = false) {
    if (!geometry || locked()) return;
    keyboardInput = keyboard;
    downInputUntil = performance.now() + 900;
    if (nearEnd()) startWave(keyboard);
  }

  // 入力イベント。スクロール位置の更新と、入力を演出に使うかどうかの判定を分ける。
  window.addEventListener("scroll", () => {
    if (scrollY > lastY && downInputUntil > performance.now() && nearEnd()) startWave(keyboardInput);
    lastY = scrollY;
    // 自動移動は advanceScene が予約済み。砂浜の本文を読む間は描画を休止する。
    if (!scene && geometry && (scrollY < geometry.dustEnd || journey.dataset.arrived !== "true")) requestPaint();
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
    lastTouchY = y;
    // 1回のスワイプで次の区間まで進めず、同じ指での反転だけは受け付ける。
    if (event.cancelable && vertical && (!touchClaimed || scene) && guideGesture(delta, "touch")) {
      if (scene) touchClaimed = true;
      event.preventDefault();
      return;
    }
    if (touchClaimed || locked()) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (delta > 2) noteDownwardInput();
    else if (delta < -2) downInputUntil = 0;
  }, { passive: false });

  // キー操作。リンクや入力欄の操作を優先し、波の最中の Escape は再生を切り上げて海岸の操作位置に戻す。
  const scrollKeys = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
  const downKeys = new Set(["ArrowDown", "PageDown", "End", " "]);
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && wave?.running && !event.defaultPrevented) {
      event.preventDefault();
      wave.skip();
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
    const profile = link.hash === "#profile";
    const section = profile ? anchor : about;
    if (link.hash !== location.hash) history.pushState(history.state, "", link.hash);
    jumpTo(scrollY + section.getBoundingClientRect().top);
    document.getElementById(profile ? "profile-title" : "about-title").focus({ preventScroll: true });
  });

  // 設定の変更時は、進行中の入力・描画・操作制限を一緒に解除する。
  function configure() {
    const enabled = Boolean(!reduced.matches && particles && wave);
    root.classList.toggle("journey-enabled", enabled);
    wave?.preload(enabled);
    if (enabled) {
      if (collage.dataset.photoPlacement === "pending") {
        if (collageVisibility) collageVisibility.observe(collage);
        else finishPhotoPlacement();
      }
      refresh();
      return;
    }
    wave?.stop();
    stopScene();
    finishPhotoPlacement();
    cancelAnimationFrame(paintFrame);
    geometry = null;
    needsMeasure = false;
    paintFrame = dustProgress = dustFadeStart = previousNameProgress = 0;
    downInputUntil = wheelTailDirection = 0;
    touchClaimed = false;
    dust.dataset.active = "false";
    coast.inert = false;
    delete coast.dataset.nameEntering;
    guide.removeAttribute("aria-hidden");
    guide.inert = false;
  }

  window.addEventListener("pagehide", () => {
    wave?.stop();
    stopScene();
    downInputUntil = 0;
  });
  window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
  window.addEventListener("hashchange", stopScene);
  window.addEventListener("resize", refresh, { passive: true });
  // 静的表示に切り替わると空から砂浜までの高さが変わる。本文では読み位置を、
  // 固定区間の途中では最も近い場面を維持する。初回表示時はブラウザーの履歴復元を優先する。
  reduced.addEventListener("change", () => {
    const aboutTop = about.getBoundingClientRect().top;
    const onCoast = scrollY >= anchor.offsetTop / 2;
    configure();
    if (aboutTop <= 1) {
      jumpTo(scrollY + about.getBoundingClientRect().top - aboutTop);
    } else {
      jumpTo(onCoast ? anchor.offsetTop : 0);
    }
  });
  compact.addEventListener("change", refresh);
  document.addEventListener("hero-font-ready", () => {
    particles?.invalidateFont();
    lastFlightY = undefined;
    requestPaint();
  }, { once: true });
  configure();
})();
