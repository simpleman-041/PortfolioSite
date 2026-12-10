(() => {
  "use strict";

  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const navigation = performance.getEntriesByType("navigation")[0];
  const playIntro = !reduced.matches
    && !location.hash
    && (!navigation || navigation.type === "navigate");
  let introTimeout;

  function finishIntro() {
    if (!root.classList.contains("intro-active")) return;
    clearTimeout(introTimeout);
    root.classList.remove("intro-active", "intro-playing");
    const main = document.querySelector("main");
    if (main) main.inert = false;
  }

  if (!playIntro) return;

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
    fade.finished.then(finishIntro, finishIntro);
    introTimeout = setTimeout(finishIntro, fade.effect.getComputedTiming().endTime + 100);
  }, { once: true });

  window.addEventListener("pagehide", finishIntro);
  reduced.addEventListener("change", () => { if (reduced.matches) finishIntro(); });
})();
