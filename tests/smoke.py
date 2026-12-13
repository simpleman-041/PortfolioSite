# PlaywrightでPCとタッチ端末の表示・入力・場面遷移をブラウザーで確認する。
# ローカルのHTTPサーバーからサイト本体を配信し、途中の画面をスクリーンショットとして保存する。
"""Run with Playwright installed. CHROMIUM points to an optional Chrome executable."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import gettempdir
from threading import Thread
from urllib.parse import parse_qs, urlsplit
import os
import json

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent.parent
out = Path(os.getenv("SCREENSHOT_DIR", Path(gettempdir()) / "portfolio-smoke"))
out.mkdir(parents=True, exist_ok=True)


# テスト用のHTTPサーバー。画像などの取得ログを抑え、検証結果を読みやすくする。
class Quiet(SimpleHTTPRequestHandler):
    # サーバーから渡されるログ引数を受け取り、表示せずに終わる。戻り値は None。
    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"


# ブラウザー操作の補助。page 内で JavaScript の expression を座標として評価し、即時に移動して描画を待つ。戻り値は None。
def scroll(page, expression):
    page.evaluate(f'window.scrollTo({{top:({expression}),behavior:"instant"}})')
    page.wait_for_timeout(110)


# Playwrightの locator が指す要素から、ブラウザーが実際に使う不透明度を数値で返す。
def opacity(locator):
    return float(locator.evaluate("element => getComputedStyle(element).opacity"))


# page に delta の縦方向の操作を送る。mobile に応じてホイールかChrome DevTools Protocol経由の指の移動を使う。戻り値は None。
def gesture(page, mobile, delta):
    if not mobile:
        page.mouse.wheel(0, delta)
        return
    session = page.context.new_cdp_session(page)
    for event, y in (("touchStart", 450), ("touchMove", 450 - delta)):
        session.send("Input.dispatchTouchEvent", {
            "type": event, "touchPoints": [{"x": 160, "y": y}],
        })
    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    session.detach()


# 同じ指を離さずに逆方向へ動かす。PCでは空から降下中にホイールを反転する。
def reverse_flight(page, mobile):
    if mobile:
        session = page.context.new_cdp_session(page)
        session.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 160, "y": 450}]})
        session.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 160, "y": 350}]})
    else:
        page.mouse.wheel(0, 100)
    page.wait_for_function("scrollY > innerHeight * .4")
    started = page.evaluate("performance.now()")
    if mobile:
        session.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 160, "y": 455}]})
        session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        session.detach()
    else:
        page.mouse.wheel(0, -100)
    # 途中からの反転でも約2.2秒。終端では整数ピクセルへの丸めで少し早く0になる。
    page.wait_for_function("scrollY === 0", timeout=3000)
    assert 2000 <= page.evaluate("performance.now()") - started < 2800
    assert opacity(page.locator(".sky-copy")) == 1
    assert page.locator(".scroll-note").evaluate("el => !el.inert && el.tabIndex === 0")


# page 内で selector が指すCanvasのアルファ値の合計を返す。粒や霞が描かれているかを同じ指標で比較する。
def canvas_alpha(page, selector=".sky-particles"):
    return page.locator(selector).evaluate("""canvas => {
      const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
      let alpha = 0;
      for (let index = 3; index < data.length; index += 4) alpha += data[index];
      return alpha;
    }""")


height = 'document.querySelector(".flight-pin").offsetHeight'
end = f'document.querySelector(".journey").offsetHeight - {height}'
bottom = 'document.documentElement.scrollHeight - document.documentElement.clientHeight'

# 確認の流れ。導入から海岸、About、作品一覧、終幕へ進み、途中で逆方向の操作も試す。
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
        page.add_init_script("""
          window.snapshotSwaps = 0;
          new MutationObserver(records => {
            for (const record of records) {
              if (record.removedNodes.length && ["project-list", "about-photos", "profile-links"].includes(record.target.id))
                window.snapshotSwaps++;
            }
          }).observe(document, {childList: true, subtree: true});
        """)
        page.goto(url, wait_until="domcontentloaded")
        page.wait_for_selector(".intro-playing", state="attached")
        assert page.locator(".intro").evaluate("""el => {
          const stages = Object.fromEntries(el.getAnimations({subtree: true}).map(animation => {
            const {delay, duration} = animation.effect.getTiming();
            return [animation.animationName, [delay, duration]];
          }));
          const expected = {
            "intro-fill": [0, 1300], "intro-charge": [1300, 500], "intro-horizon": [1800, 100],
            "intro-bloom": [1900, 200], "intro-fade": [2100, 500]
          };
          const bar = el.querySelector(".intro-bar");
          const charge = el.getAnimations({subtree: true}).find(a => a.animationName === "intro-charge");
          return Object.entries(expected).every(([name, times]) =>
            times.every((time, index) => Math.abs(stages[name][index] - time) < .01)) &&
            charge.effect.getKeyframes().every(frame => "boxShadow" in frame) &&
            Math.abs(bar.offsetWidth - el.clientWidth * .4) < 1 && bar.offsetHeight === 3 &&
            getComputedStyle(el).backgroundColor === "rgb(0, 0, 0)" && document.querySelector("main").inert;
        }""")
        gesture(page, mobile, 100)
        page.keyboard.press("PageDown")
        assert page.evaluate("scrollY") == 0
        page.wait_for_selector("html:not(.intro-active)", state="attached")
        assert page.evaluate('!document.querySelector("main").inert')
        page.wait_for_load_state()
        page.evaluate("document.fonts.ready")
        assert page.locator(".journey-enabled").count() == 1
        assert page.locator(".project").count() == 5
        assert page.evaluate("window.snapshotSwaps") == 0
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator("#sky-title span").last.evaluate(
            "el => el.getBoundingClientRect().right <= document.documentElement.clientWidth"
        )
        prefix = "mobile" if mobile else "desktop"
        page.screenshot(path=str(out / f"{prefix}-opening.png"))

        # 同じ位置に戻ってCanvasの状態を比較し、文字の粒子化が逆方向にも進むことを確認する。
        scroll(page, f"{height} * .375")
        assert opacity(page.locator(".sky-copy")) > .9
        scroll(page, f"{height} * .75")
        half = canvas_alpha(page)
        assert half > 0
        scroll(page, f"{height} * 1.20")
        assert 0 < canvas_alpha(page) < half
        scroll(page, f"{height} * 1.52")
        assert canvas_alpha(page) == 0
        assert opacity(page.locator(".sky-copy")) == 0
        assert page.locator(".scroll-note").get_attribute("aria-hidden") == "true"
        scroll(page, f"{height} * .75")
        assert abs(canvas_alpha(page) - half) / half < .015
        scroll(page, "0")
        assert opacity(page.locator(".sky-copy")) == 1

        reverse_flight(page, mobile)
        gesture(page, mobile, 100)
        page.wait_for_function('Math.abs(document.querySelector("#profile").getBoundingClientRect().top) < 1')
        page.wait_for_function('document.querySelector(".coast").dataset.landed === "true"')
        page.wait_for_function('getComputedStyle(document.getElementById("profile-title")).opacity === "1"')
        assert page.locator("#profile-links a").count() == 5
        data = json.loads((root / "src/content.json").read_text(encoding="utf-8"))
        for item in data["profile"]["links"]:
            link = page.locator("#profile-links").get_by_role("link", name=item["label"], exact=True)
            destination = item.get("url", page.locator(".email-pill").get_attribute("href"))
            assert link.get_attribute("href") == destination
            assert link.locator("img").evaluate("img => img.complete && img.naturalWidth > 0")
            box = link.bounding_box()
            assert min(box["width"], box["height"]) >= 44
            # Keep the portfolio open while checking the navigation from a real click.
            host = urlsplit(destination).netloc
            page.route(f"**://{host}/**", lambda route: route.fulfill(status=204))
            with page.expect_request(lambda req: req.is_navigation_request()) as navigation:
                link.tap() if mobile else link.click()
            actual = urlsplit(navigation.value.url)
            assert (actual.netloc, actual.path, actual.query) == urlsplit(destination)[1:4]
        page.screenshot(path=str(out / f"{prefix}-coast.png"))
        gesture(page, mobile, -100)
        page.wait_for_function("scrollY === 0")

        # 砂煙の濃さとAboutの切り替えを調べ、写真の遅延と配置完了後の状態を確認する。
        scroll(page, f"{end} - {height} * .45")
        thin_sand = canvas_alpha(page, ".sandstorm")
        scroll(page, f"{end} - {height} * .25")
        assert page.locator(".sandstorm").get_attribute("data-active") == "true"
        assert thin_sand < canvas_alpha(page, ".sandstorm")
        assert page.locator(".journey").get_attribute("data-arrived") == "false"
        page.screenshot(path=str(out / f"{prefix}-sand.png"))
        scroll(page, f"{end} - {height} * .55")
        assert page.locator(".sandstorm").get_attribute("data-active") == "false"
        scroll(page, 'document.querySelector("#profile").offsetTop')
        gesture(page, mobile, 100)
        page.wait_for_function('document.querySelector(".journey").dataset.arrived === "true"')
        page.wait_for_function('document.querySelector(".sandstorm").dataset.active === "false"')
        assert page.locator(".journey").get_attribute("data-arrived") == "true"
        assert opacity(page.locator(".flight-pin")) == 0
        assert opacity(page.locator("#about")) == 1
        assert page.locator(".collage").get_attribute("data-photo-placement") == "playing"
        photos = page.locator(".collage > figure:not(.collage-shell, .collage-stone)")
        assert page.locator(".collage-shell, .collage-stone").evaluate_all("""decor =>
          decor.every(el => getComputedStyle(el).opacity === "1" && getComputedStyle(el).animationName === "none")""")
        assert opacity(photos.last) == 0
        delays = photos.evaluate_all("photos => photos.map(photo => parseFloat(photo.style.getPropertyValue('--photo-delay')))")
        assert len(delays) == 8
        assert all(abs(end - start - 340) < .01 for start, end in zip(delays, delays[1:-1]))
        assert abs(delays[-1] - delays[-2] - 200) < .01
        assert photos.first.evaluate("el => getComputedStyle(el).animationDuration") == "0.2s"
        assert page.locator(".collage-portrait").evaluate("el => getComputedStyle(el).animationDuration") == "1.34s"
        page.wait_for_selector('.collage[data-photo-placement="done"]', state="attached")
        assert page.evaluate("""Math.abs(document.querySelector(".collage-portrait").getBoundingClientRect().bottom
            - document.querySelector(".about-details").getBoundingClientRect().top) < 2""")
        assert page.locator("#about-name").inner_text() == data["profile"]["nameJa"]
        page.screenshot(path=str(out / f"{prefix}-about.png"))

        scroll(page, f"{end} - {height} * .55")
        scroll(page, end)
        assert page.locator(".collage").get_attribute("data-photo-placement") == "done"
        assert opacity(photos.last) == 1
        assert page.locator(".project-links").evaluate_all("rows => rows.map(row => row.querySelectorAll('a').length)") == [2, 1, 2, 1, 1]
        # 作品カードは背面の位置・画像の比率・リンクの表示を調べる。
        scroll(page, 'document.getElementById("projects").getBoundingClientRect().top + scrollY')
        pictures = page.locator(".project-picture")
        assert pictures.first.evaluate("""el => {
          const backing = getComputedStyle(el, "::before");
          return backing.width === getComputedStyle(el).width &&
            backing.height === getComputedStyle(el).height &&
            Number(backing.zIndex) < Number(getComputedStyle(el.querySelector("img")).zIndex) &&
            parseFloat(backing.borderTopLeftRadius) > 0;
        }""")
        busfactor = page.locator(".project-picture.portrait img")
        busfactor.scroll_into_view_if_needed()
        page.wait_for_function('document.querySelector(".project-picture.portrait img").naturalWidth === 794')
        assert busfactor.evaluate("img => img.naturalHeight === 887 && getComputedStyle(img).aspectRatio === 'auto'")
        assert page.locator(".project-links a").first.bounding_box()["height"] >= 44
        assert page.locator(".project-links a").evaluate_all(
            'links => links.every(link => getComputedStyle(link).textDecorationLine === "none")'
        )
        first = pictures.first
        first.scroll_into_view_if_needed()
        if not mobile:
            first.hover()
        assert pictures.evaluate_all("""els => els.every((el, i) => {
          const offset = new DOMMatrix(getComputedStyle(el, "::before").transform);
          return getComputedStyle(el.querySelector("img")).transform === "none" &&
            offset.m42 === 10 && (i % 2 ? offset.m41 < 0 : offset.m41 > 0);
        })""")
        scroll(page, 'document.getElementById("projects").getBoundingClientRect().top + scrollY')
        page.screenshot(path=str(out / f"{prefix}-projects.png"))

        scroll(page, 'document.getElementById("contact").getBoundingClientRect().top + scrollY')
        compose = urlsplit(page.locator("a.email-pill").get_attribute("href"))
        assert compose.netloc == "mail.google.com"
        assert parse_qs(compose.query) == {"tf": ["cm"], "to": ["learnectproject@gmail.com"]}
        for selector, lines in (("#contact-title", 1), ("#contact-message", 3)):
            assert page.locator(selector).evaluate("""(el, lines) =>
              Math.abs(el.getBoundingClientRect().height - lines * parseFloat(getComputedStyle(el).lineHeight)) < 1
            """, lines)
        assert page.locator(".contact-decor img").count() == 2
        assert page.locator(".contact-decor img").evaluate_all("""imgs => {
          const center = [...document.querySelectorAll("#contact-title, #contact-message, .email-pill")];
          const title = center[0].getBoundingClientRect();
          const message = center[1].getBoundingClientRect();
          return imgs.every((img, i) => {
            const a = img.getBoundingClientRect();
            const besideCopy = i ? a.left >= title.right : a.right <= title.left;
            return besideCopy && a.top < message.bottom && a.bottom > title.top &&
              img.src.endsWith(i ? "cosplayer.webp" : "cute_dog02.webp") && center.every(node => {
              const b = node.getBoundingClientRect();
              return a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right;
            });
          });
        }""")
        page.screenshot(path=str(out / f"{prefix}-contact.png"))

        # 波のクラスが付いた時刻から再生時間を測り、終了後に海岸へ戻って操作できることを確認する。
        page.evaluate("""() => {
          let start;
          const root = document.documentElement;
          new MutationObserver(() => {
            if (root.classList.contains("wave-running")) start = performance.now();
            else if (start) window.waveElapsed = performance.now() - start;
          }).observe(root, { attributes: true, attributeFilter: ["class"] });
        }""")
        scroll(page, f"{bottom} - 140")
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
        page.wait_for_timeout(1150)
        page.screenshot(path=str(out / f"{prefix}-wave.png"))
        page.wait_for_function("""[...document.querySelectorAll(".contact-decor img")].every(img => {
          const style = getComputedStyle(img);
          return Number(style.opacity) < .9 && new DOMMatrix(style.transform).m42 < -20;
        })""")
        page.wait_for_selector("html:not(.wave-running)", state="attached")
        assert 3150 <= page.evaluate("window.waveElapsed") <= 3500
        assert page.locator("#profile").evaluate("el => Math.abs(el.getBoundingClientRect().top) < 2")
        assert page.evaluate("location.hash") == ""
        assert opacity(page.locator("#profile-title")) == 1
        assert page.locator(".wave-water").evaluate("canvas => canvas.width === 0 && canvas.height === 0")
        assert page.locator(".intro-active").count() == 0
        assert page.locator("main").get_attribute("inert") is None
        assert page.locator(".contact-decor img").evaluate_all("""imgs => imgs.every(img =>
          getComputedStyle(img).transform === "none" && getComputedStyle(img).opacity === "1")""")

        # Large scrolls and a viewport change still leave the scene reversible.
        page.set_viewport_size({"width": size[0] + 36, "height": size[1] - 64})
        scroll(page, "0")
        assert opacity(page.locator(".sky-copy")) == 1
        page.reload(wait_until="load")
        page.evaluate("document.fonts.ready")
        page.wait_for_selector(".journey-enabled", state="attached")
        assert page.locator(".intro-active").count() == 0
        scroll(page, end)
        page.wait_for_selector('.collage[data-photo-placement="playing"]', state="attached")
        scroll(page, f"{end} - {height} * .55")
        scroll(page, end)
        assert page.locator(".collage").get_attribute("data-photo-placement") == "done"
        assert opacity(photos.last) == 1
        # 案内は元のページ内リンク。タップ／Enterともブラウザーのスクロール設定に従う。
        scroll(page, "0")
        note = page.locator(".scroll-note")
        note.tap() if mobile else note.press("Enter")
        page.wait_for_function('location.hash === "#profile" && Math.abs(document.querySelector("#profile").getBoundingClientRect().top) < 1', timeout=2200)
        # 自動降下の途中で視覚効果を止めても操作をロックしない。
        scroll(page, "0")
        gesture(page, mobile, 100)
        page.wait_for_function("scrollY > innerHeight * .3")
        assert page.evaluate('scrollY < document.querySelector("#profile").offsetTop')
        page.emulate_media(reduced_motion="reduce")
        page.wait_for_selector("html:not(.journey-enabled)", state="attached")
        assert page.locator(".coast, main, .scroll-note").evaluate_all("els => els.every(el => !el.inert)")
        assert page.get_by_role("link", name="プロフィールに戻る").is_visible()
        scroll(page, 'scrollY + document.querySelector("#projects").getBoundingClientRect().top')
        page.emulate_media(reduced_motion="no-preference")
        page.wait_for_selector(".journey-enabled", state="attached")
        assert abs(page.locator("#projects").bounding_box()["y"]) < 2
        scroll(page, "0")
        assert opacity(page.locator(".sky-copy")) == 1
        assert not errors, errors
        print(f"PASS {prefix}: opening, reversible glyphs and dust, aligned About, wave and return")
        page.close()

    reduced = browser.new_page(reduced_motion="reduce")
    reduced.goto(url)
    assert reduced.locator(".journey-enabled,.intro-active").count() == 0
    assert reduced.get_by_role("link", name="プロフィールに戻る").is_visible()
    print("PASS reduced motion fallback")
    browser.close()
