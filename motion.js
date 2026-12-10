(() => {
  "use strict";

  const desktop = matchMedia("(min-width: 721px) and (hover: hover) and (pointer: fine)");
  const root = document.documentElement;
  const navigation = performance.getEntriesByType("navigation")[0];
  const playIntro = desktop.matches && !location.hash && (!navigation || navigation.type === "navigate");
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

  let frame = 0;
  let direction = 0;
  let destination = 0;
  let paintedY = 0;
  let lastTime = 0;

  function stopScroll() {
    cancelAnimationFrame(frame);
    frame = 0;
    direction = 0;
  }

  function maxScrollY() {
    return root.scrollHeight - root.clientHeight;
  }

  function moveTo(y) {
    window.scrollTo({ top: y, behavior: "instant" });
    paintedY = scrollY;
  }

  function animateScroll(time) {
    // Respect position changes made by the browser or other input methods.
    if (Math.abs(scrollY - paintedY) > 1) {
      stopScroll();
      return;
    }

    destination = Math.min(destination, maxScrollY());
    const remaining = destination - scrollY;
    if (Math.abs(remaining) <= 2) {
      moveTo(destination);
      stopScroll();
      return;
    }

    const elapsed = Math.min(time - lastTime, 34);
    const step = remaining * (1 - Math.exp(-elapsed / 65));
    moveTo(scrollY + Math.sign(remaining) * Math.max(1, Math.abs(step)));
    lastTime = time;
    frame = requestAnimationFrame(animateScroll);
  }

  window.addEventListener("wheel", (event) => {
    if (!desktop.matches || event.defaultPrevented || event.ctrlKey) return;
    if (root.classList.contains("intro-active")) {
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (!event.cancelable || event.shiftKey || event.metaKey) return;

    const mode = event.deltaMode;
    if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();

    const viewport = root.clientHeight;
    const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16
      : mode === WheelEvent.DOM_DELTA_PAGE ? viewport : 1;
    const delta = event.deltaY * unit;
    const nextDirection = Math.sign(delta);

    // A reversal starts from the visible position, discarding the old destination.
    if (!frame || direction !== nextDirection || Math.abs(scrollY - paintedY) > 1) {
      destination = scrollY;
    }
    destination = Math.max(0, Math.min(maxScrollY(), destination + delta));
    if (Math.abs(destination - scrollY) >= viewport * 0.9) {
      stopScroll();
      moveTo(destination);
      return;
    }

    direction = nextDirection;
    if (!frame && destination !== scrollY) {
      // Stop any native smooth scroll before applying wheel input on the next frame.
      moveTo(scrollY);
      lastTime = performance.now();
      frame = requestAnimationFrame(animateScroll);
    }
  }, { passive: false });

  // Native keyboard commands, anchors and scrollbar dragging take precedence.
  window.addEventListener("keydown", stopScroll);
  window.addEventListener("pointerdown", stopScroll);
  window.addEventListener("hashchange", stopScroll);
  window.addEventListener("pagehide", () => {
    stopScroll();
    if (root.classList.contains("intro-active")) finishIntro();
  });
  desktop.addEventListener("change", () => {
    if (desktop.matches) return;
    stopScroll();
    if (root.classList.contains("intro-active")) finishIntro();
  });
})();
