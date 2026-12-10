"""Run with Playwright installed. CHROMIUM points to an optional Chrome executable."""
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
import os
from playwright.sync_api import sync_playwright
DIR=Path(__file__).resolve().parent.parent
out=Path(os.getenv('SCREENSHOT_DIR','/tmp/portfolio-smoke'));out.mkdir(exist_ok=True)
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
serv=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(DIR)))
Thread(target=serv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{serv.server_port}/'
def pos(p,expr):
 p.evaluate(f'window.scrollTo({{top:({expr}),behavior:"instant"}})'); p.wait_for_timeout(140)
def phase(p):
 return float(p.locator('#profile-title').evaluate("el=>getComputedStyle(el).opacity"))
with sync_playwright() as q:
 kwargs=dict(args=['--no-sandbox','--no-zygote','--disable-setuid-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 if os.getenv('CHROMIUM'):kwargs['executable_path']=os.getenv('CHROMIUM')
 b=q.chromium.launch(**kwargs)
 p=b.new_page(viewport={'width':1440,'height':900},device_scale_factor=1)
 p.set_default_timeout(7500)
 errors=[];bad=[];p.on('pageerror',lambda e:errors.append(str(e)));p.on('response',lambda r:bad.append(r.url) if r.status>=400 else None)
 p.goto(url,wait_until='domcontentloaded');p.wait_for_selector('.intro-active');p.wait_for_selector('html:not(.intro-active)',timeout=3000)
 p.locator('#project-list article').last.wait_for();assert p.locator('#project-list article').count()==5
 assert p.locator('.journey-enabled').count()==1
 p.reload();assert p.locator('.intro-active').count()==0
 p.wait_for_timeout(170);p.screenshot(path=str(out/'01-sky.png'))
 pos(p,'innerHeight * .52'); a=float(p.locator('.sky h1').evaluate("e=>getComputedStyle(e).opacity"));x=p.locator('.cloud-near').first.evaluate("e=>getComputedStyle(e).transform")
 pos(p,'innerHeight * 1.48');y=p.locator('.cloud-near').first.evaluate("e=>getComputedStyle(e).transform");assert x!=y and 'matrix(1, 0, 0, 1, 0,' in y,y
 p.screenshot(path=str(out/'02-cloud.png'))
 pos(p,'innerHeight * 2.48');p.screenshot(path=str(out/'03-descent.png'))
 pos(p,'0');assert float(p.locator('.sky h1').evaluate("e=>getComputedStyle(e).opacity"))==1 and phase(p)==0
 # Click through the native anchor as a non-wheel path.
 p.get_by_role('link',name='SCROLL TO EXPLORE').click()
 p.wait_for_function("getComputedStyle(document.getElementById('profile-title')).opacity === '1'")
 assert p.locator('.coast').get_attribute('data-landed')=='true'
 p.screenshot(path=str(out/'04-coast.png'))
 p.wait_for_timeout(260);p.mouse.move(690,450)
 # Crossing the dust threshold by a normal wheel starts a finite transition.
 print("coast anchor verified",flush=True)
 pos(p,'document.querySelector(".journey").offsetHeight - innerHeight*1.22')
 p.mouse.wheel(0,100);p.wait_for_function("document.querySelector('.sandstorm').dataset.active === 'true'")
 p.wait_for_function("document.querySelector('.sandstorm').dataset.active === 'false'")
 assert p.evaluate('scrollY')>p.evaluate('document.querySelector(".journey").offsetHeight - innerHeight')
 pos(p,'document.querySelector(".journey").offsetHeight - innerHeight*.73')
 p.mouse.wheel(0,-120);p.wait_for_function("document.querySelector('.sandstorm').dataset.active === 'true'")
 p.wait_for_timeout(160);p.mouse.wheel(0,85)
 p.wait_for_function("document.querySelector('.sandstorm').dataset.active === 'false'")
 assert p.evaluate('scrollY')>p.evaluate('document.querySelector(".journey").offsetHeight - innerHeight')
 # Arrival at the document bottom must not launch a wave by itself.
 print("dust verified",flush=True)
 pos(p,'document.documentElement.scrollHeight')
 p.wait_for_timeout(190);assert p.locator('.wave-running').count()==0
 p.mouse.wheel(0,130);p.wait_for_selector('.wave-running')
 p.mouse.wheel(0,-650);p.wait_for_timeout(210)
 p.screenshot(path=str(out/'05-wave.png'))
 p.wait_for_selector('html:not(.wave-running)')
 assert abs(p.evaluate('scrollY - document.getElementById("profile").offsetTop'))<6
 assert phase(p)>.99
 p.wait_for_timeout(130);v=p.evaluate('scrollY');p.mouse.wheel(0,-110);p.wait_for_timeout(350);assert p.evaluate('scrollY')<v-45
 pos(p,'document.querySelector(".sand").offsetTop');p.screenshot(path=str(out/'06-desktop-about.png'))
 assert not errors and not bad,(errors,bad)
 m=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
 m.goto(url);m.locator('#project-list article').last.wait_for()
 assert m.locator('.journey-enabled').count()==0
 assert m.evaluate('document.documentElement.scrollWidth === window.innerWidth')
 pos(m,'document.querySelector(".sand").offsetTop');m.screenshot(path=str(out/'07-mobile-about.png'))
 pos(m,'document.documentElement.scrollHeight');assert m.get_by_role('link',name='プロフィールに戻る').is_visible()
 m.get_by_role('link',name='プロフィールに戻る').click();m.wait_for_timeout(180);assert m.evaluate('scrollY')<m.evaluate('document.querySelector(".sand").offsetTop')
 reduced=b.new_page(viewport={'width':1280,'height':800},reduced_motion='reduce');reduced.goto(url)
 assert reduced.locator('.journey-enabled,.intro-active').count()==0
 print('PASS: desktop intro/reload, cloud reversal, coast anchor, dust completion and reversal, wave lock/return/unlock, mobile 390 px and reduced-motion fallback')
 b.close()
