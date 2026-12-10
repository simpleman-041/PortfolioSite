(() => {
  "use strict";

  const desktop = matchMedia("(min-width: 721px) and (hover: hover) and (pointer: fine)");
  const root = document.documentElement;
  const navigation = performance.getEntriesByType("navigation")[0];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const playIntro = !reduced.matches && desktop.matches && !location.hash && (!navigation || navigation.type === "navigate");
  let introTimeout;

  function finishIntro() {
    clearTimeout(introTimeout);
    root.classList.remove("intro-active", "intro-playing");
    const main = document.querySelector("main");
    if (main) main.inert = false;
  }

  if (playIntro) {
    root.classList.add("intro-active");
    // Release the page even if animation events are unavailable or canceled.
    introTimeout = setTimeout(finishIntro, 2850);

    document.addEventListener("DOMContentLoaded", () => {
      if (!root.classList.contains("intro-active")) return;
      const intro = document.querySelector(".intro");
      const main = document.querySelector("main");
      if (!desktop.matches || !intro || !main || scrollY !== 0) {
        finishIntro();
        return;
      }
      main.inert = true;
      intro.addEventListener("animationend", (event) => {
        if (event.animationName === "intro-backdrop") finishIntro();
      });
      root.classList.add("intro-playing");
    }, { once: true });
  }

  window.addEventListener("wheel", event => {
    if (root.classList.contains("intro-active") && event.cancelable && !event.ctrlKey) event.preventDefault();
  }, { passive: false });
  window.addEventListener("pagehide", finishIntro);
  desktop.addEventListener("change", () => { if (!desktop.matches) finishIntro(); });
  reduced.addEventListener("change", () => { if (reduced.matches) finishIntro(); });
})();
