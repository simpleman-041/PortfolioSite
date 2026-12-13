# 保存版・JSON更新・アニメーションの操作性を確認するブラウザーテスト。
# HTTPで配信される index.html と、make-preview.py が生成する単体HTMLを使い分ける。
"""Browser checks for the static fallback, updates, and motion accessibility."""

import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from time import sleep
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright


root = Path(__file__).resolve().parent.parent
old = root.parent / "Portfolio_v2_動作プレビュー.html"
html = Path(
    os.environ.get("PORTFOLIO_PREVIEW", root.parent / "Portfolio_v3_動作プレビュー.html")
).resolve()


# フォントだけ配信を遅らせ、読み込みと導入の終了が重なったときに表示が安定するか確認する。
class Quiet(SimpleHTTPRequestHandler):
    delay_font = True

    # HTTP GETを処理する。Montserratへの要求だけ指定秒数待ってから標準の配信処理に渡す。戻り値は None。
    def do_GET(self):
        if self.delay_font and self.path == "/fonts/montserrat-latin.woff2":
            sleep(2.45)
        super().do_GET()

    # HTTPサーバーが渡すログ引数を受け取る。出力せず None を返す。
    def log_message(self, *_):
        pass


server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Quiet, directory=str(root)))
Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/"


# page に必要な作品・写真・連絡先が揃うことを検証する。違いがあれば検証が失敗し、正常時の戻り値は None。
def ready(page):
    page.locator("#project-list article").last.wait_for(state="attached", timeout=6000)
    assert page.locator("#project-list article").count() == 5
    assert page.locator("#about-photos img").count() == 10
    assert page.locator("a.email-pill").count() == 1


# 確認の流れ。フォントの遅延、オフラインとJSONの異常系、掲載内容更新、波の順に検証する。
with sync_playwright() as playwright:
    args = ["--no-sandbox", "--no-zygote", "--disable-dev-shm-usage"]
    exe = os.environ.get("CHROMIUM")
    browser = playwright.chromium.launch(args=args, **({"executable_path": exe} if exe else {}))

    # Check the first visible frame, then ask Chrome which face supplied the glyphs.
    # Chrome DevTools Protocolを使い、指定されたフォント名と、画面の文字に実際に使われたフォントを照合する。
    page = browser.new_page()
    page.add_init_script("""document.addEventListener('DOMContentLoaded', () => {
      const intro = document.querySelector(".intro");
      function checkReveal() {
        const covered = getComputedStyle(intro).display !== "none" && Number(getComputedStyle(intro).opacity) === 1;
        const titleHidden = getComputedStyle(document.querySelector(".sky-copy")).visibility === "hidden";
        if (covered || titleHidden) requestAnimationFrame(checkReveal);
        else window.fontReadyAtReveal = document.fonts.check('300 16px "Montserrat"');
      }
      requestAnimationFrame(checkReveal);
    });""")
    cdp = page.context.new_cdp_session(page)
    for domain in ("DOM", "CSS", "Network"):
        cdp.send(domain + ".enable")
    cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})
    for revisit in (False, True):
        if revisit:
            page.reload()
        else:
            page.goto(url)
        page.evaluate("document.fonts.ready")
        page.wait_for_selector("html:not(.intro-active)", state="attached")
        page.wait_for_function("window.fontReadyAtReveal !== undefined")
        assert page.evaluate("window.fontReadyAtReveal")
        root_node = cdp.send("DOM.getDocument")["root"]["nodeId"]
        title = cdp.send("DOM.querySelector", {"nodeId": root_node, "selector": "#sky-title span"})
        faces = cdp.send("CSS.getPlatformFontsForNode", title)["fonts"]
        assert faces and all(face["isCustomFont"] and "Montserrat" in face["familyName"] for face in faces), faces
    page.close()
    Quiet.delay_font = False
    print("PASS Montserrat renders after delayed delivery on first visit and reload.")

    # Offline HTML without JavaScript.
    # JavaScriptが無効なときは、単体HTMLに埋め込まれた掲載内容だけで読めることを幅ごとに確認する。
    if old.is_file():
        page = browser.new_page(java_script_enabled=False, offline=True)
        page.goto(old.as_uri())
        assert page.locator(".project").count() == 0 and page.locator("a.email-pill").count() == 0
        print("Reproduced v2: disabling JavaScript hides the projects and contact link.")
        page.close()

    for width in (320, 390, 768, 1440):
        page = browser.new_page(
            java_script_enabled=False,
            offline=True,
            viewport={"width": width, "height": 844},
            is_mobile=width < 720,
            has_touch=width < 720,
        )
        page.goto(html.as_uri() + "#contact")
        ready(page)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator("main").get_attribute("inert") is None
        assert page.locator("a.email-pill").is_visible()
        page.close()
    print("PASS v3: offline / JavaScript off / 320, 390, 768, 1440 px.")

    # index.html を直接開く場合も、導入後の演出を初期化できること。
    page = browser.new_page(offline=True)
    page.goto((root / "index.html").as_uri() + "#top")
    page.wait_for_selector("html.journey-enabled", state="attached", timeout=4000)
    page.keyboard.press("PageDown")
    page.wait_for_function('document.querySelector(".coast").dataset.landed === "true"', timeout=4500)
    page.wait_for_function('Math.abs(document.querySelector("#profile").getBoundingClientRect().top) < 1')
    page.close()
    print("PASS local file: animated journey from sky to coast.")

    # Saved content when JSON is unavailable or invalid.
    for body in (None, "{unavailable JSON", '{"profile":{},"contact":{}}'):
        page = browser.new_page(reduced_motion="reduce")

        # content.json への route を中断するか、テスト用のレスポンスを返す。外側の body で失敗の種類を切り替え、戻り値は None。
        def fail(route):
            if body is None:
                route.abort()
            else:
                route.fulfill(status=200, body=body, content_type="application/json")

        page.route("**/src/content.json", fail)
        with page.expect_console_message(
            predicate=lambda msg: msg.text.startswith("Using the saved portfolio content.")
        ):
            page.goto(url)
        ready(page)
        assert page.locator("#profile-title").inner_text() == "Dai Saito"
        page.close()

    # Live JSON updates and the Gmail link.
    payload = json.loads((root / "src/content.json").read_text(encoding="utf-8"))
    payload["profile"]["name"] = "Dai Saito (update check)"
    payload["projects"][0]["links"] = [
        {"label": "Updated preview", "url": "https://example.com/updated-preview"}
    ]
    payload["projects"][1]["links"] = []
    page = browser.new_page(reduced_motion="reduce")
    page.route("**/src/content.json", lambda route: route.fulfill(json=payload))
    page.goto(url)
    page.get_by_text("Dai Saito (update check)", exact=True).first.wait_for()
    ready(page)
    assert page.get_by_role("link", name="Updated preview").get_attribute("href") == (
        "https://example.com/updated-preview"
    )
    assert page.locator(".project").nth(1).get_by_role("link").count() == 0
    print("PASS JSON: unavailable, malformed, wrong shape, and valid update without repeated cards.")

    page.route(
        "https://mail.google.com/**",
        lambda route: route.fulfill(body="Gmail compose navigation check"),
    )
    page.locator("a.email-pill").click()
    page.wait_for_url("https://mail.google.com/**")
    assert parse_qs(urlsplit(page.url).query) == {"tf": ["cm"], "to": [payload["contact"]["email"]]}
    print("PASS Gmail: click navigates to the compose URL with the configured recipient.")
    page.close()

    # Keyboard input and restored focus during the wave.
    # 波の再生中は本文が操作対象外になり、終了後はキーボードの位置がプロフィールに戻ることを確かめる。
    page = browser.new_page(viewport={"width": 1440, "height": 900}, offline=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(html.as_uri() + "#contact")
    ready(page)

    scroll_to_bottom = 'window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"})'
    page.evaluate(scroll_to_bottom)
    page.wait_for_timeout(340)
    page.locator("a.email-pill").focus()
    page.evaluate(scroll_to_bottom)
    page.wait_for_timeout(220)

    page.keyboard.press("PageDown")
    page.wait_for_selector("html.wave-running")
    assert page.locator("main").get_attribute("inert") is not None
    wave_start_y = page.evaluate("scrollY")
    page.keyboard.press("ArrowUp")
    page.wait_for_timeout(120)
    assert abs(page.evaluate("scrollY") - wave_start_y) < 3

    page.wait_for_selector("html:not(.wave-running)")
    assert page.locator("main").get_attribute("inert") is None
    assert page.evaluate("document.activeElement.id") == "profile"
    assert page.locator("#profile").evaluate("el => Math.abs(el.getBoundingClientRect().top) < 2")
    assert page.evaluate("location.hash") == ""
    assert not errors, errors
    print("PASS wave: background disabled, keyboard input held, focus restored at the coast.")
    browser.close()
