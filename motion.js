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
    intro.addEventListener("animationend", event => {
      if (event.animationName === "intro-light-fade") finishIntro();
    });
    root.classList.add("intro-playing");
    // Use the stylesheet's timing so the fallback follows edits to any stage.
    const light = getComputedStyle(intro, "::before");
    const fadeIndex = light.animationName.split(", ").indexOf("intro-light-fade");
    const milliseconds = value => value.endsWith("ms") ? parseFloat(value) : parseFloat(value) * 1000;
    const duration = light.animationDuration.split(", ")[fadeIndex];
    const delay = light.animationDelay.split(", ")[fadeIndex];
    introTimeout = setTimeout(
      finishIntro,
      duration && delay ? milliseconds(duration) + milliseconds(delay) + 250 : 0
    );
  }, { once: true });

  window.addEventListener("pagehide", finishIntro);
  reduced.addEventListener("change", () => { if (reduced.matches) finishIntro(); });
})();
