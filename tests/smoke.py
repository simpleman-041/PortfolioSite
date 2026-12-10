"""Run with Playwright installed. CHROMIUM points to an optional Chrome executable."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import gettempdir
from threading import Thread
import os

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent.parent
out = Path(os.getenv("SCREENSHOT_DIR", Path(gettempdir()) / "portfolio-smoke"))
out.mkdir(parents=True, exist_ok=True)


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"


def scroll(page, expression):
    page.evaluate(f'window.scrollTo({{top:({expression}),behavior:"instant"}})')
    page.wait_for_timeout(110)


def opacity(locator):
    return float(locator.evaluate("element => getComputedStyle(element).opacity"))


def glyph_alpha(page):
    return page.locator(".sky-particles").evaluate("""canvas => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      let alpha = 0;
      for (let index = 3; index < data.length; index += 4) alpha += data[index];
      return alpha;
    }""")


height = 'document.querySelector(".flight-pin").offsetHeight'
end = f'document.querySelector(".journey").offsetHeight - {height}'
bottom = 'document.documentElement.scrollHeight - document.documentElement.clientHeight'

with sync_playwright() as playwright:
    options = {"executable_path": os.environ["CHROMIUM"]} if "CHROMIUM" in os.environ else {}
    browser = playwright.chromium.launch(**options)
    for mobile, size in ((False, (1440, 900)), (True, (390, 844))):
        page = browser.new_page(
            viewport={"width": size[0], "height": size[1]},
            is_mobile=mobile,
            has_touch=mobile,
        )
        page.set_default_timeout(7500)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_selector(".intro-active", state="attached")
        page.wait_for_selector("html:not(.intro-active)", state="attached")
        page.wait_for_load_state()
        page.evaluate("document.fonts.ready")
        assert page.locator(".journey-enabled").count() == 1
        assert page.locator(".project").count() == 5
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator("#sky-title span").last.evaluate(
            "el => el.getBoundingClientRect().right <= document.documentElement.clientWidth"
        )
        prefix = "mobile" if mobile else "desktop"
        page.screenshot(path=str(out / f"{prefix}-opening.png"))

        scroll(page, f"{height} * .375")
        half = glyph_alpha(page)
        assert half > 0
        scroll(page, f"{height} * .60")
        assert 0 < glyph_alpha(page) < half
        scroll(page, f"{height} * .76")
        assert glyph_alpha(page) == 0
        assert opacity(page.locator(".sky-copy")) == 0
        assert page.locator(".scroll-note").get_attribute("aria-hidden") == "true"
        scroll(page, f"{height} * .375")
        assert abs(glyph_alpha(page) - half) / half < .015
        scroll(page, "0")
        assert opacity(page.locator(".sky-copy")) == 1

        page.get_by_role("link", name="SCROLL TO EXPLORE").click()
        page.wait_for_function('document.querySelector(".coast").dataset.landed === "true"')
        page.wait_for_function('getComputedStyle(document.getElementById("profile-title")).opacity === "1"')
        page.screenshot(path=str(out / f"{prefix}-coast.png"))

        scroll(page, f"{end} - {height} * .25")
        assert page.locator(".sandstorm").get_attribute("data-active") == "true"
        assert page.locator(".journey").get_attribute("data-arrived") == "false"
        page.screenshot(path=str(out / f"{prefix}-sand.png"))
        scroll(page, f"{end} - {height} * .55")
        assert page.locator(".sandstorm").get_attribute("data-active") == "false"
        scroll(page, f"{end} - {height} * .25")
        scroll(page, end)
        page.wait_for_function('document.querySelector(".sandstorm").dataset.active === "false"')
        assert page.locator(".journey").get_attribute("data-arrived") == "true"
        assert opacity(page.locator(".flight-pin")) == 0
        assert opacity(page.locator("#about")) == 1
        assert page.evaluate("""Math.abs(document.querySelector(".collage-portrait").getBoundingClientRect().bottom
            - document.querySelector(".about-details").getBoundingClientRect().top) < 2""")
        page.screenshot(path=str(out / f"{prefix}-about.png"))

        scroll(page, f"{bottom} - 260")
        if mobile:
            cdp = page.context.new_cdp_session(page)
            cdp.send("Input.dispatchTouchEvent", {
                "type": "touchStart", "touchPoints": [{"x": 195, "y": 715}],
            })
            for y in (630, 570):
                cdp.send("Input.dispatchTouchEvent", {
                    "type": "touchMove", "touchPoints": [{"x": 195, "y": y}],
                })
            cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        else:
            page.mouse.wheel(0, 95)
        page.wait_for_selector(".wave-running", state="attached")
        assert page.locator("main").get_attribute("inert") is not None
        page.wait_for_timeout(800)
        page.screenshot(path=str(out / f"{prefix}-wave.png"))
        page.wait_for_selector("html:not(.wave-running)", state="attached")
        assert page.evaluate("scrollY") == 0
        assert page.evaluate("location.hash") == ""
        assert opacity(page.locator(".sky-copy")) == 1
        assert page.locator("main").get_attribute("inert") is None
        assert page.locator("a.email-pill").get_attribute("href").startswith("mailto:")
        assert not errors, errors
        print(f"PASS {prefix}: opening, reversible glyphs and dust, aligned About, wave and return")
        page.close()

    reduced = browser.new_page(reduced_motion="reduce")
    reduced.goto(url)
    assert reduced.locator(".journey-enabled,.intro-active").count() == 0
    assert reduced.get_by_role("link", name="プロフィールに戻る").is_visible()
    print("PASS reduced motion fallback")
    browser.close()
