// 初回の光の演出と、冒頭フォントが描画できる状態になるまでの待機を管理する。
// styles.css が光を描き、ここでは Web Animations API でCSSアニメーションの再生状態を扱う。
(() => {
  "use strict";

  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // ページ内の移動先が指定された訪問や、再読み込み・履歴移動では導入を省き、現在の位置から読めるようにする。
  const navigation = performance.getEntriesByType("navigation")[0];
  const playIntro = !reduced.matches
    && !location.hash
    && (!navigation || navigation.type === "navigate");
  // 終了イベントを受け取れない場合にも、画面を操作可能に戻すためのタイマー。
  let introTimeout;

  // maxWait ミリ秒だけ Montserrat を待つ。すぐ使える場合や Font Loading API がなければ null を返す。
  // 待機が必要なら Promise を返し、読み込み失敗や時間切れには代替フォントを設定して待機を終える。
  function prepareHeroFont(maxWait) {
    if (!document.fonts || document.fonts.check('300 16px "Montserrat"')) return null;
    let timeout;
    const deadline = new Promise(resolve => {
      timeout = setTimeout(() => resolve(false), maxWait);
    });
    const loaded = document.fonts.load('300 16px "Montserrat"').then(() => true, () => false);
    return Promise.race([loaded, deadline]).then(ready => {
      clearTimeout(timeout);
      if (!ready) root.style.setProperty("--hero-font", "sans-serif");
      // 読み込み中にスクロールが始まっていたら、確定した書体で粒子の位置を更新する。
      document.dispatchEvent(new Event("hero-font-ready"));
    });
  }

  // 導入中のクラスと操作制限を解除する。引数・戻り値はなく、既に終了していれば何もしない。
  function finishIntro() {
    if (!root.classList.contains("intro-active")) return;
    clearTimeout(introTimeout);
    root.classList.remove("intro-active", "intro-playing");
    const main = document.querySelector("main");
    if (main) main.inert = false;
  }

  // 導入を省いた場合の表示。2900ms はフォントを待つ上限で、増やすと文字の表示が遅くなる場合がある。
  if (!playIntro) {
    const font = prepareHeroFont(2900);
    if (font) {
      root.classList.add("hero-font-pending");
      font.then(() => root.classList.remove("hero-font-pending"));
    }
    return;
  }

  // 導入を再生する場合の初期化。CSSの再生時間を取得し、ここで同じ時間を二重管理しないようにする。
  root.classList.add("intro-active");
  document.addEventListener("DOMContentLoaded", () => {
    if (!root.classList.contains("intro-active")) return;
    const intro = document.querySelector(".intro");
    const main = document.querySelector("main");
    if (!intro?.getAnimations || !main || scrollY !== 0) {
      finishIntro();
      return;
    }
    main.inert = true;
    root.classList.add("intro-playing");
    const fade = intro.getAnimations().find(animation => animation.animationName === "intro-fade");
    if (!fade) {
      finishIntro();
      return;
    }
    const { delay } = fade.effect.getTiming();
    const { endTime } = fade.effect.getComputedTiming();
    // フェード開始予定に最大1.5秒の猶予を足す。猶予を増やすと遅い環境でも指定フォントを待ちやすくなる。
    const font = prepareHeroFont(delay + 1500);
    if (font) {
      // 背景のフェードだけを止め、光が広がる間にフォントを待つ。再開位置はフェードの開始時刻を上限にする。
      const started = performance.now();
      fade.pause();
      font.then(() => {
        if (!root.classList.contains("intro-playing")) return;
        fade.currentTime = Math.min(delay, performance.now() - started);
        fade.play();
        introTimeout = setTimeout(finishIntro, endTime - fade.currentTime + 100);
      });
    } else {
      introTimeout = setTimeout(finishIntro, endTime + 100);
    }
    fade.finished.then(finishIntro, finishIntro);
  }, { once: true });

  // ページを離れるときや動きを減らす設定に切り替わったときも、通常の終了と同じ後片付けをする。
  window.addEventListener("pagehide", finishIntro);
  reduced.addEventListener("change", () => { if (reduced.matches) finishIntro(); });
})();
