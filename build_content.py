"""Regenerate the no-JavaScript HTML snapshot from src/content.json."""

# src/content.json の掲載内容を index.html の保存版に反映する。実行時にJSONを取得できない場合もHTMLだけで内容を読めるようにする。
# portfolio.js も同じ掲載データを描画するため、要素の構造やクラスを変更するときは両方を参照する。
import argparse
import hashlib
import json
import re
from html import escape
from pathlib import Path
from textwrap import indent
from urllib.parse import quote, urlsplit


# リンク先の組み立て。raw がホスト名付きのHTTP(S) URLなら前後の空白を除いて返し、それ以外は空文字を返す。
def safe_url(raw):
    if not isinstance(raw, str):
        return ""
    try:
        url = urlsplit(raw.strip())
        return raw.strip() if url.scheme.lower() in ("http", "https") and url.hostname else ""
    except ValueError:
        return ""


# email の形式を確認し、宛先をエンコードしたGmail作成URLを返す。未設定や形式違いは空文字を返す。
def gmail_compose_url(email):
    if not isinstance(email, str) or not re.fullmatch(r'[^\s<>@]+@[^\s<>@]+', email):
        return ""
    return "https://mail.google.com/mail/u/0/?tf=cm&to=" + quote(email, safe="")


# 画像パス src と代替文 alt からHTMLの img タグを返す。image_sizes で寸法が分かる画像は読み込み前に大きさを予約できる。
def make_image(src, alt, image_sizes):
    assert re.fullmatch(r"img/[\w./-]+", src) and ".." not in src.split("/")
    dimensions = image_sizes.get(src)
    size = ""
    if isinstance(dimensions, list) and len(dimensions) == 2 and all(type(x) is int and x > 0 for x in dimensions):
        size = f' width="{dimensions[0]}" height="{dimensions[1]}"'
    return f'<img src="{escape(src)}" alt="{escape(alt)}"{size} loading="lazy" decoding="async">'


# links のうち有効な宛先を持つリンクをHTMLで返す。email はGmail用、icons と image_sizes はアイコン表示用、project_name は読み上げ名用。
def render_links(links, email=None, *, icons=False, project_name=None, image_sizes=None):
    anchors = []
    for link in links:
        url = gmail_compose_url(email) if link.get("contact") == "email" else safe_url(link.get("url"))
        if url:
            label = escape(link["label"])
            if icons and link.get("icon"):
                image = make_image(link["icon"], link["label"], image_sizes or {})
                anchors.append(f'<a class="external-link service-icon" href="{escape(url)}" title="{label}">{image}</a>')
            else:
                accessible_name = f' aria-label="{escape(project_name)} の {label}"' if project_name else ""
                anchors.append(f'<a class="external-link" href="{escape(url)}"{accessible_name}>{label}</a>')
    return "\n".join(anchors)


# Aboutの保存用HTML。photos の配置名と画像情報、image_sizes の寸法を使い、写真の figure タグをまとめて返す。
def render_photos(photos, image_sizes):
    figures = []
    for photo in photos:
        lines = [
            f'<figure class="collage-{escape(photo["position"])}">',
            f'  {make_image(photo["src"], photo["alt"], image_sizes)}',
        ]
        if photo.get("caption"):
            lines.append(f'  <figcaption lang="en">{escape(photo["caption"])}</figcaption>')
        lines.append("</figure>")
        figures.append("\n".join(lines))
    return "\n".join(figures)


# details の項目と値を dt・dd の組にして返す。値中の改行はHTMLの文字参照にして保つ。
def render_details(details):
    rows = []
    for detail in details:
        value = escape(detail["value"]).replace("\n", "&#10;")
        rows.append("\n".join((
            "<div>",
            f'  <dt>{escape(detail["label"])}</dt>',
            f'  <dd>{value}</dd>',
            "</div>",
        )))
    return "\n".join(rows)


# projects を並び順どおりに作品カードのHTMLへ変換して返す。image_sizes は作品画像の寸法に使う。
# 保存版もブラウザーで組み立てる版も、同じクラスや見出し構造で既存のCSSが適用される。
def render_projects(projects, image_sizes):
    cards = []
    for project in projects:
        title = f'<span class="project-name">{escape(project["name"])}</span>'
        if project["subtitle"]:
            title += f'<span class="project-subtitle">―{escape(project["subtitle"])}</span>'

        tags = "\n".join(f"<li>{escape(tag)}</li>" for tag in project["tags"])
        image = make_image(project["image"], project["alt"], image_sizes)
        links = render_links(project["links"], project_name=project["name"])
        hidden = "" if links else " hidden"
        picture_class = "project-picture portrait" if project.get("imageLayout") == "portrait" else "project-picture"

        lines = [
            '<article class="project">',
            '  <div class="project-layout content-width">',
            '    <div class="project-copy">',
            '      <p class="project-label">',
            f'        <span class="project-number">{escape(project["number"])}</span>',
            f'        <span class="project-category">{escape(project["category"])}</span>',
            '      </p>',
            f'      <h3 class="project-title">{title}</h3>',
            f'      <p class="project-description">{escape(project["description"])}</p>',
            '      <ul class="project-tags">',
            indent(tags, "        "),
            '      </ul>',
            f'      <div class="project-links"{hidden}>',
            indent(links, "        "),
            '      </div>',
            '    </div>',
            f'    <div class="{picture_class}">',
            f'      {image}',
            '    </div>',
            '  </div>',
            '</article>',
        ]
        cards.append("\n".join(line for line in lines if line))
    return "\n\n".join(cards)


# 保存版の差し替え。markup のうち、field に対応するマーカーで囲まれた範囲に body を入れ、更新済みのHTMLを返す。
def replace_snapshot(markup, field, body):
    opening = f"<!-- snapshot:{field} -->"
    closing = f"<!-- /snapshot:{field} -->"
    markers = re.escape(opening) + r".*?" + re.escape(closing)

    # Standalone markers take their indentation from index.html. Inline
    # markers preserve the whitespace of headings and other text.
    # 複数行の範囲では、正規表現の match が拾った行頭の字下げを新しいHTMLにも適用して返す。
    def block(match):
        padding = match[1]
        lines = [padding + opening]
        if body:
            lines.append(indent(body, padding))
        lines.append(padding + closing)
        return "\n".join(lines)

    markup, count = re.subn(r"^([ \t]*)" + markers, block, markup, count=1, flags=re.M | re.S)
    if count:
        return markup

    # 見出しなどの行内では改行や字下げを足さない。マーカーがなければ対応する空要素に初めて挿入する。
    inline = opening + body + closing
    markup, count = re.subn(markers, lambda _: inline, markup, count=1, flags=re.S)
    if not count:
        empty_element = r'(<([\w-]+)\b[^>]*\bid="' + re.escape(field) + r'"[^>]*>)(</\2>)'
        markup, count = re.subn(
            empty_element,
            lambda match: match[1] + inline + match[3],
            markup,
            count=1,
        )
    assert count == 1, field
    return markup


# data の掲載内容をすべてレンダリングし、markup の各保存欄を更新したHTMLを返す。
# make-preview.py もこの関数を呼び、プレビュー専用に別のHTMLを管理せず同じ掲載内容を埋め込む。
def mark_snapshot(markup, data):
    # portfolio.js の JSON.stringify と同じ形式で照合し、同じ掲載内容なら保存版のDOMをそのまま使う。
    serialized = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()
    markup, count = re.subn(
        r'(<main\b[^>]*?\bid="top")(?:\s+data-content-sha256="[^"]*")?',
        rf'\g<1> data-content-sha256="{digest}"',
        markup,
        count=1,
    )
    assert count == 1, "main#top"

    profile = data["profile"]
    contact = data["contact"]
    image_sizes = data.get("imageSizes") or {}
    email = contact.get("email")
    gmail_url = gmail_compose_url(email)
    email_html = (
        f'<a class="email-pill" href="{escape(gmail_url)}">{escape(email)}</a>'
        if gmail_url
        else '<span class="email-pill">メール連絡先は準備中</span>'
    )

    fields = {
        "profile-title": escape(profile["name"]),
        "profile-role": escape(profile["role"]),
        "profile-links": render_links(profile["links"], email, icons=True, image_sizes=image_sizes),
        "about-name-en": escape(profile.get("aboutNameEn", profile["name"])),
        "about-name": escape(profile["nameJa"]),
        "about-photos": render_photos(profile["photos"], image_sizes),
        "about-details": render_details(profile["details"]),
        "about-bio": "\n".join(f"<p>{escape(paragraph)}</p>" for paragraph in profile["bio"]),
        "project-list": render_projects(data["projects"], image_sizes),
        "contact-message": escape(contact["message"]).replace("\n", "&#10;"),
        "contact-email": email_html,
    }
    for field, body in fields.items():
        markup = replace_snapshot(markup, field, body)

    profile_links_end = ">" if fields["profile-links"] else " hidden>"
    markup = re.sub(
        r'<[^>]*\bid="profile-links"[^>]*>',
        lambda match: re.sub(r"\s+hidden(?=\s|>)", "", match[0])[:-1] + profile_links_end,
        markup,
        count=1,
    )
    return re.sub(r"\s*<noscript>.*?</noscript>", "", markup)


# コマンドから直接実行した場合の入口。--check は書き込みをせず、現在のHTMLと再生成結果が一致するか検証する。
if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent
    page = root / "index.html"
    original = page.read_text(encoding="utf-8")
    content = json.loads((root / "src/content.json").read_text(encoding="utf-8"))
    updated = mark_snapshot(original, content)

    if args.check:
        if original != updated:
            raise SystemExit(
                "index.htmlの保存版がsrc/content.jsonと一致しません。"
                "python build_content.py を実行してください。"
            )
    else:
        page.write_text(updated, encoding="utf-8")
