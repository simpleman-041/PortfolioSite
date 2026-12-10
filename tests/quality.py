"""Browser checks for the static fallback, updates, and motion accessibility."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
import json
import os

root = Path(__file__).resolve().parent.parent
old = root.parent / 'Portfolio_v2_動作プレビュー.html'
html = Path(os.environ.get('PORTFOLIO_PREVIEW', root.parent / 'Portfolio_v3_動作プレビュー.html')).resolve()
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
server = ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(root)))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
def ready(p):
    p.locator('#project-list article').last.wait_for(state='attached',timeout=6000)
    assert p.locator('#project-list article').count()==5
    assert p.locator('#about-photos img').count()==10
    assert p.locator('a.email-pill').count()==1

with sync_playwright() as q:
    args=['--no-sandbox','--no-zygote','--disable-dev-shm-usage']
    exe=os.environ.get('CHROMIUM')
    b=q.chromium.launch(args=args,**({'executable_path':exe} if exe else {}))
    if old.is_file():
        p=b.new_page(java_script_enabled=False,offline=True)
        p.goto(old.as_uri())
        assert p.locator('.project').count()==0 and p.locator('a.email-pill').count()==0
        print('Reproduced v2: disabling JavaScript hides the projects and contact link.')
        p.close()
    for w in (320,390,768,1440):
        p=b.new_page(java_script_enabled=False,offline=True,viewport={'width':w,'height':844},is_mobile=w<720,has_touch=w<720)
        p.goto(html.as_uri()+'#contact');ready(p)
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert p.locator('main').get_attribute('inert') is None
        assert p.locator('a.email-pill').is_visible()
        p.close()
    print('PASS v3: offline / JavaScript off / 320, 390, 768, 1440 px.')
    for body in (None, '{unavailable JSON', '{"profile":{},"contact":{}}'):
        p=b.new_page(reduced_motion='reduce')
        def fail(route):
            if body is None: route.abort()
            else: route.fulfill(status=200,body=body,content_type='application/json')
        p.route('**/content.json',fail)
        with p.expect_console_message(predicate=lambda msg:msg.text.startswith('Using the saved portfolio content.')):p.goto(url)
        ready(p);assert p.locator('#profile-title').inner_text()=='Dai Saito'
        p.close()
    payload=json.loads((root/'content.json').read_text())
    payload['profile']['name']='Dai Saito (update check)'
    payload['projects'][0]['links']=[{'label':'Updated preview','url':'https://example.com/updated-preview'}]
    p=b.new_page(reduced_motion='reduce');p.route('**/content.json',lambda r:r.fulfill(json=payload))
    p.goto(url);p.get_by_text('Dai Saito (update check)',exact=True).first.wait_for();ready(p)
    assert p.get_by_role('link',name='Updated preview').get_attribute('href')=='https://example.com/updated-preview'
    print('PASS JSON: unavailable, malformed, wrong shape, and valid update without repeated cards.')
    p.close()
    p=b.new_page(viewport={'width':1440,'height':900},offline=True)
    errors=[];p.on('pageerror', lambda e:errors.append(str(e)))
    p.goto(html.as_uri()+'#contact');ready(p)
    def root_y():return p.evaluate('scrollY')
    p.evaluate('window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"})')
    p.wait_for_timeout(340)
    p.locator('a.email-pill').focus()
    p.evaluate('window.scrollTo({top:document.documentElement.scrollHeight,behavior:"instant"})')
    p.wait_for_timeout(220)
    p.keyboard.press('PageDown');p.wait_for_selector('html.wave-running')
    assert p.locator('main').get_attribute('inert') is not None
    y=root_y();p.keyboard.press('ArrowUp');p.wait_for_timeout(120);assert abs(root_y()-y)<3
    p.wait_for_selector('html:not(.wave-running)')
    assert p.locator('main').get_attribute('inert') is None
    assert p.evaluate('document.activeElement.id')=='sky-title'
    assert root_y()==0
    assert p.evaluate('location.hash')==''
    assert not errors,errors
    print('PASS wave: background disabled, keyboard input held, focus restored at the opening.')
    b.close()
