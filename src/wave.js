"use strict";

// 終幕の描画、接触判定と操作制限をまとめる。復帰先へのスクロールだけを呼び出し側に任せる。
window.portfolioAnimation.createWave = function ({ main, contact, anchor, moveToCoast }) {
  const { TUNE, clamp, compact, css, easing, randomSequence, reduced, unit } = window.portfolioAnimation;
  const root = document.documentElement;
  // DOMの並びを逆にし、画面下側にある案内から上側の見出しへ時間差を付ける。
  const waveText = [...contact.querySelectorAll("#contact-title, #contact-message, #contact-email, .ending-note")].reverse();
  const wave = document.querySelector(".wave-cover");
  const water = wave.querySelector(".wave-water");
  const texture = wave.querySelector(".wave-texture");
  const waterContext = water.getContext("2d");
  if (!waterContext || !window.Path2D) return null;
  let waveFrame = 0, waveState = null;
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
  // 波頭の描画と接触判定に使う曲線。waveCrest は画面高に対する波頭のY座標を、waveRipple は横位置 x（0〜1）と time（秒）で変わるうねりを返す。
  // waveRipple は周期の異なるサイン波を重ねる。各項の先頭の係数を大きくすると、上下のうねりが大きくなる。
  const waveCrest = progress => 1.14 - 1.32 * progress;
  const waveRipple = (x, time) => .033 * Math.sin(x * Math.PI * 2 - time * 3.4)
    + .010 * Math.sin(x * Math.PI * 5 + time * 4.1)
    + .003 * Math.sin(x * Math.PI * 15 - time * 5.8);
  // 泡の帯と波頭を透かす線の設定。offset は波頭からの距離、width は線の太さ、alpha は不透明度を表す。
  const waveBands = [
    { offset: 4, width: 3, alpha: .51, dash: [20, 8, 31, 5] },
    { offset: 12, width: 2, alpha: .32, dash: [28, 8, 31, 5] },
    { offset: 28, width: 1.4, alpha: .19, dash: [44, 8, 31, 5] }
  ];
  const waveEdgeStrokes = [[18, .12], [12, .24], [6, .38]];
  const waveMargin = 10; // 写真の横揺れ（±8px）と波頭の線の半幅（9px）を含む余白。

  function createFoam(small) {
    // 旧版の乱数列で砂粒（1粒7回、初期値7807）を生成し終えた時点の値。
    // 砂煙を経由しない場合も、同じ配置から泡を動かす。
    const random = randomSequence(small ? 170881725 : 3737680643);
    return Array.from({ length: small ? 85 : 205 }, () => ({
      x: random(), distance: random() ** 2, radius: .5 + random() * 2.4
    }));
  }

  // 波頭から復帰時の画面下端までを同じCanvasに収め、海の写真は描き直さずに全体を動かす。
  // top はCanvas上の波頭の基準位置。.046 は waveRipple の振幅の合計。
  function prepareWater(w, h) {
    const top = Math.ceil(h * .046) + waveMargin;
    water.width = w + waveMargin * 2;
    water.height = top + Math.ceil(h * (1 - waveCrest(1))) + 1;
    water.style.width = 100 * water.width / w + "%";
    water.style.height = 100 * water.height / h + "%";
    const gradient = waterContext.createLinearGradient(0, top, 0, top + h * .7);
    gradient.addColorStop(0, "#8ed4c7");
    gradient.addColorStop(.25, "#278b99");
    gradient.addColorStop(1, "#104e66");
    return { w, h, top, gradient, foam: createFoam(compact.matches), textureOpacity: -1 };
  }

  // 写真は砂の写らない下部だけを使う。波より遅れて届いた場合は180msでなじませる。
  function paintWater(surface, height, opacity, leftY, rightY) {
    const { h, top, gradient } = waveState.water;
    const ctx = waterContext;
    const area = new Path2D(surface);
    // 横揺れ用の余白にも水面を延ばす。破線の起点は画面左端に保つ。
    area.lineTo(water.width, rightY);
    area.lineTo(water.width, height);
    area.lineTo(0, height);
    area.lineTo(0, leftY);
    area.closePath();
    ctx.clearRect(0, 0, water.width, height);
    ctx.save();
    ctx.clip(area);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, water.width, height);
    if (opacity > 0) {
      const sourceTop = Math.round(texture.naturalHeight * .34);
      const sourceHeight = texture.naturalHeight - sourceTop;
      const scale = Math.max(water.width / texture.naturalWidth, h * 1.39 / sourceHeight);
      const textureWidth = texture.naturalWidth * scale;
      ctx.globalAlpha = .78 * opacity;
      ctx.drawImage(texture, 0, sourceTop, texture.naturalWidth, sourceHeight,
        (water.width - textureWidth) / 2, top - h * .15, textureWidth, sourceHeight * scale);
    }
    ctx.restore();
  }

  // 時刻は秒。初回と写真の読み込み中を除き、変形する波頭と泡の帯だけを再描画する。
  function drawWave(progress, time) {
    const { w, h, top, foam } = waveState.water;
    const dx = Math.sin(time * 1.6) * 8 - waveMargin;
    const dy = h * waveCrest(progress) - top;
    water.style.transform = `translate3d(${100 * dx / water.width}%, ${100 * dy / water.height}%, 0)`;

    const arrival = textureReadyAt - waveState.start;
    const opacity = arrival <= 0 ? 1 : Number.isFinite(arrival) ? easing(time * 1000, arrival, arrival + 180) : 0;
    const redrawAll = opacity !== waveState.water.textureOpacity;
    const bandHeight = 2 * top + 34;
    if (!redrawAll && (dy + bandHeight < 0 || dy > h)) return;
    // 旧版と同じ画面左端から6px刻みで採り、写真の横揺れを描画位置だけで相殺する。
    const ripple = x => top + h * waveRipple(x / w, time);
    const surface = new Path2D();
    surface.moveTo(-dx, ripple(0));
    for (let x = 6; x < w; x += 6) surface.lineTo(x - dx, ripple(x));
    surface.lineTo(w - dx, ripple(w));
    paintWater(surface, redrawAll ? water.height : bandHeight, opacity, ripple(0), ripple(w));
    waveState.water.textureOpacity = opacity;

    const ctx = waterContext;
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
      ctx.setLineDash(band.dash);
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
      const y = ripple(x) + Math.sin(x + time * 6) * 2;
      ctx.globalAlpha = (1 - bubble.distance) * .48;
      ctx.beginPath();
      ctx.ellipse(x - dx, y, bubble.radius * 1.4, bubble.radius * .53, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 浮遊する要素の初期状態を配列で返す。引数はなく、文字は下から順番に、装飾写真は同じ遅延で動き出す。
  // phase と rate は揺れのずれと速さ、weight と liftScale は揺れや上昇の強さ、vx・vy は衝突で変わる速度を保持する。
  function createFloaters() {
    const elements = [...waveText, ...contact.querySelectorAll(".contact-decor img")];
    return elements.map((element, index) => ({
      element,
      delay: index < waveText.length
        ? TUNE.waveTextDelayMs + index * TUNE.waveTextStaggerMs : TUNE.waveDecorDelayMs,
      phase: index * 2.4, rate: 1 + .13 * Math.sin(index * 1.7),
      drift: 0, tilt: 0, offsetX: 0, offsetY: 0, vx: 0, vy: 0,
      x: 0, y: 0, wetSince: Infinity
    }));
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
  function measureFloaters(floaters, pageY) {
    for (const body of floaters) {
      const style = getComputedStyle(body.element);
      const rect = body.element.getBoundingClientRect();
      body.weight = Number(style.getPropertyValue("--wave-weight") || 1);
      body.liftScale = Number(style.getPropertyValue("--wave-lift-scale") || 1);
      body.width = parseFloat(style.width);
      body.height = parseFloat(style.height);
      body.baseAngle = (parseFloat(style.rotate) || 0) * Math.PI / 180;
      body.baseCos = Math.cos(body.baseAngle);
      body.baseSin = Math.sin(body.baseAngle);
      body.baseX = rect.left + rect.width / 2 - body.x * body.baseCos + body.y * body.baseSin;
      body.baseY = rect.top + rect.height / 2 + pageY - body.x * body.baseSin - body.y * body.baseCos;
      updateFloaterBounds(body);
    }
    waveState.boundsDirty = false;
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
    const { floaters, lastTime, viewportWidth, viewportHeight } = waveState;
    waveState.lastTime = time;
    const pageY = scrollY;
    if (waveState.boundsDirty) measureFloaters(floaters, pageY);
    applyContactForces(floaters);
    const crest = waveCrest(progress);
    for (const body of floaters) {
      if (body.wetSince === Infinity) {
        const depth = body.centerY + body.halfHeight - pageY;
        const waveY = viewportHeight * (crest + waveRipple(clamp(body.centerX / viewportWidth), time / 1000));
        if (waveY <= depth) body.wetSince = time;
      }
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
    css(wave, "--wave-opacity", "0.000");
    wave.dataset.active = "false";
    resizeObserver?.disconnect();
    // 画面より大きい描画領域は波を表示している間だけ確保する。
    water.width = water.height = 0;
    for (const name of ["width", "height", "transform"]) water.style.removeProperty(name);
    for (const body of floaters) {
      body.element.style.removeProperty("transform");
      body.element.style.removeProperty("opacity");
    }
    if (!root.classList.contains("intro-active")) main.inert = false;
    const target = crossed ? (keyboard || priorFocus ? anchor : null) : priorFocus;
    if (target?.isConnected) target.focus({ preventScroll: true });
  }

  // 波が覆った時点の場面切り替えを一度だけ行う。履歴を増やさずURLのハッシュを消し、海岸へ移動する。引数・戻り値はない。
  function crossWave() {
    if (waveState.crossed) return;
    waveState.crossed = true;
    waveState.resizeObserver?.disconnect();
    if (location.hash) history.replaceState(history.state, "", location.href.split("#")[0]);
    for (const { element } of waveState.floaters) element.style.opacity = "0";
    moveToCoast();
  }

  // 終幕の波を開始し、再生状態とCanvasの表示を準備する。keyboard は終了後のフォーカス復帰に使う。戻り値はない。
  // 本文は inert で操作対象から外し、ResizeObserver が要素のサイズ変化を通知したら当たり判定用の寸法を計り直す。
  function startWave(keyboard) {
    if (waveState || reduced.matches) return;
    const gutter = innerWidth - document.body.offsetWidth;
    prepareWaveTexture();
    waveState = {
      start: performance.now(), crossed: false, keyboard,
      viewportWidth: innerWidth, viewportHeight: innerHeight,
      floaters: createFloaters(), lastTime: 0, boundsDirty: true,
      priorFocus: main.contains(document.activeElement) ? document.activeElement : null
    };
    css(wave, "--wave-width", waveState.viewportWidth + "px");
    css(wave, "--wave-opacity", "0");
    wave.dataset.active = "true";
    main.inert = true;
    css(root, "--wave-gutter", gutter + "px");
    root.classList.add("wave-running");
    if ("ResizeObserver" in window) {
      const observer = new ResizeObserver(() => { if (waveState) waveState.boundsDirty = true; });
      observer.observe(contact);
      for (const { element } of waveState.floaters) observer.observe(element);
      waveState.resizeObserver = observer;
    }
    waveFrame = requestAnimationFrame(waveTick);
  }

  // now（描画フレームの時刻、ms）から波を進める。覆う、海岸へ切り替える、波を薄くする、の順で進み、戻り値はない。
  // 描画解像度だけを画面に応じて落とし、波のCSS上の幅はスクロールバー分も含めて画面全体を覆う。
  function waveTick(now) {
    const time = now - waveState.start;
    if (time >= TUNE.waveTotalMs) {
      crossWave();
      stopWave();
      return;
    }
    if (waveState.viewportWidth !== innerWidth || waveState.viewportHeight !== innerHeight) {
      waveState.viewportWidth = innerWidth;
      waveState.viewportHeight = innerHeight;
      css(wave, "--wave-width", waveState.viewportWidth + "px");
      waveState.boundsDirty = true;
      if (waveState.crossed) moveToCoast();
    }
    const progress = easing(time, 0, TUNE.waveCoverMs);
    if (time >= TUNE.waveCoverMs) crossWave();
    else if (time >= Math.min(TUNE.waveDecorDelayMs, TUNE.waveTextDelayMs)) updateFloaters(time, progress);

    const scale = compact.matches ? .74 : 1;
    const width = Math.max(1, Math.round(waveState.viewportWidth * scale));
    const height = Math.max(1, Math.round(waveState.viewportHeight * scale));
    if (waveState.water?.w !== width || waveState.water.h !== height) {
      waveState.water = prepareWater(width, height);
    }
    const withdraw = easing(time, TUNE.waveCoverMs, TUNE.waveTotalMs);
    const veil = easing(progress, TUNE.waveVeilStart, 1);
    css(wave, "--wave-opacity", unit((TUNE.waveOpacity + (TUNE.waveCoveredOpacity - TUNE.waveOpacity) * veil) * (1 - withdraw)));
    drawWave(progress, time / 1000);

    waveFrame = requestAnimationFrame(waveTick);
  }

  return {
    get running() { return waveState !== null; },
    start: startWave,
    stop: stopWave,
    preload(enabled) {
      if (enabled && !texture.hasAttribute("src")) wavePreload?.observe(contact);
      else wavePreload?.disconnect();
    },
    skip() {
      if (!waveState) return;
      waveState.keyboard = true;
      crossWave();
      stopWave();
    }
  };
};
