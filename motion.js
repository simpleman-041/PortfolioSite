(() => {
  "use strict";

  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const navigation = performance.getEntriesByType("navigation")[0];
  const playIntro = !reduced.matches
    && !location.hash
    && (!navigation || navigation.type === "navigate");
  let introTimeout;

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
    });
  }

  function finishIntro() {
    if (!root.classList.contains("intro-active")) return;
    clearTimeout(introTimeout);
    root.classList.remove("intro-active", "intro-playing");
    const main = document.querySelector("main");
    if (main) main.inert = false;
  }

  if (!playIntro) {
    const font = prepareHeroFont(2900);
    if (font) {
      root.classList.add("hero-font-pending");
      font.then(() => root.classList.remove("hero-font-pending"));
    }
    return;
  }

  root.classList.add("intro-active");
  document.addEventListener("DOMContentLoaded", () => {
    if (!root.classList.contains("intro-active")) return;
    const intro = document.querySelector(".intro");
    const main = document.querySelector("main");
    if (!intro || !main || scrollY !== 0) {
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
    const font = prepareHeroFont(delay + 1500);
    if (font) {
      // Keep the completed white overlay in place if the typeface loads late.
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

  window.addEventListener("pagehide", finishIntro);
  reduced.addEventListener("change", () => { if (reduced.matches) finishIntro(); });
})();
