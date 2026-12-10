"""Regenerate the no-JavaScript HTML snapshot from content.json."""
import argparse
import json
import re
from html import escape as e
from pathlib import Path
from urllib.parse import urlsplit

def safe_url(s):
    if not isinstance(s, str):
        return ''
    try:
        u = urlsplit(s.strip())
        return s.strip() if u.scheme.lower() in ('http', 'https') and u.hostname else ''
    except ValueError:
        return ''

def make_image(src, alt):
    assert re.fullmatch(r'img/[\w./-]+', src) and '..' not in src.split('/')
    return f'<img src="{e(src)}" alt="{e(alt)}" loading="lazy" decoding="async">'

def render_links(links, placeholder=()):
    a = [f'<a class="external-link" href="{e(u)}">{e(v["label"])}</a>'
         for v in links if (u := safe_url(v["url"]))]
    return ''.join(a) if a else ''.join(
        f'<span class="external-link pending-link" role="link" aria-disabled="true" title="リンク先は未設定">{e(s)}</span>'
        for s in placeholder)

def mark_snapshot(markup, data):
    q=data['profile']; c=data['contact']
    def value(s): return e(s)
    photos=[]
    for p in q["photos"]:
        pic = make_image(p["src"], p["alt"])
        cap = '<figcaption lang="en">' + e(p["caption"]) + '</figcaption>' if p.get("caption") else ""
        photos.append(f'<figure class="collage-{e(p["position"])}">{pic}{cap}</figure>')
    cards=[]
    for p in data["projects"]:
        title=f'<span class="project-name">{e(p["name"])}</span>'
        if p["subtitle"]: title+=f'<span class="project-subtitle">―{e(p["subtitle"])}</span>'
        labels=f'<span class="project-number">{e(p["number"])}</span><span class="project-category">{e(p["category"])}</span>'
        tag=''.join(f'<li>{e(x)}</li>' for x in p['tags'])
        img=make_image(p['image'],p['alt'])
        links=render_links(p['links'],p['buttons'])
        cards.append(f'<article class="project"><div class="project-layout content-width"><div class="project-copy"><p class="project-label">{labels}</p><h3 class="project-title">{title}</h3><p class="project-description">{e(p["description"])}</p><ul class="project-tags">{tag}</ul><div class="project-links">{links}</div></div><div class="project-picture">{img}</div></div></article>')
    email=c.get('email','')
    email_html=(f'<a class="email-pill" href="mailto:{e(email)}">{e(email)}</a>'
                if re.fullmatch(r'[^\s<>]+@[^\s<>]+',email)
                else '<span class="email-pill">メール連絡先は準備中</span>')
    fields={
      'profile-title':value(q['name']), 'profile-role':value(q['role']),
      'profile-links':render_links(q['links']), 'about-name-en':value(q.get('aboutNameEn',q['name'])),
      'about-name':value(q['nameJa']), 'about-photos':''.join(photos),
      'about-details':''.join(f'<div><dt>{e(x["label"])}</dt><dd>{e(x["value"])}</dd></div>' for x in q['details']),
      'about-bio':''.join('<p>'+e(x)+'</p>' for x in q['bio']),
      'project-list':''.join(cards), 'contact-message':value(c['message']),
      'contact-email':email_html,
    }
    for id,body in fields.items():
        b=f'<!-- snapshot:{id} -->'; t=f'<!-- /snapshot:{id} -->'
        a,n=re.subn(re.escape(b)+r'[\s\S]*?'+re.escape(t),lambda _:b+body+t,markup,count=1)
        if not n:
            pattern=r'(<([\w-]+)\b[^>]*\bid="'+re.escape(id)+r'"[^>]*>)(</\2>)'
            a,n=re.subn(pattern,lambda m:m[1]+b+body+t+m[3],markup,count=1)
        assert n==1,id
        markup=a
    display_links=bool(fields['profile-links'])
    for id,hidden in [('profile-links',not display_links),('profile-placeholder-icons',display_links)]:
        markup=re.sub(r'<[^>]*\bid="'+id+r'"[^>]*>',lambda m:re.sub(r'\s+hidden(?=\s|>)','',m[0])[:-1]+(' hidden>' if hidden else '>'),markup,count=1)
    markup=re.sub(r'\s*<noscript>.*?</noscript>','',markup)
    return markup

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--check',action='store_true')
    args=parser.parse_args()
    root=Path(__file__).resolve().parent
    page=root/'index.html'
    original=page.read_text()
    new=mark_snapshot(original,json.loads((root/'content.json').read_text()))
    if args.check:
        if original!=new:raise SystemExit('index.htmlの保存版がcontent.jsonと一致しません。python build_content.py を実行してください。')
    else:page.write_text(new)
