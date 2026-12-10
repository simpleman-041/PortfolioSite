(() => {
  "use strict";

  const root = document.documentElement;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const navigation = performance.getEntriesByType("navigation")[0];
  const playIntro = !reduced.matches && !location.hash && (!navigation || navigation.type === "navigate");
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
  introTimeout = setTimeout(finishIntro, 1200);
  document.addEventListener("DOMContentLoaded", () => {
    if (!root.classList.contains("intro-active")) return;
    const intro = document.querySelector(".intro");
    const main = document.querySelector("main");
    if (!intro || !main || scrollY !== 0) {
      finishIntro();
      return;
    }
    main.inert = true;
    intro.addEventListener("animationend", event => {
      if (event.animationName === "intro-light-fade") finishIntro();
    });
    root.classList.add("intro-playing");
  }, { once: true });

  window.addEventListener("pagehide", finishIntro);
  reduced.addEventListener("change", () => { if (reduced.matches) finishIntro(); });
})();
