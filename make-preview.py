# 画像・フォント・スタイル・演出スクリプトを埋め込んだ確認用HTMLと、編集用のソースZIPを生成する。
# build_content.py の mark_snapshot で最新の掲載データを反映する。生成先 out はこのリポジトリの親フォルダー。
import base64
import json
import re
import zipfile
from pathlib import Path

from build_content import mark_snapshot


root = Path(__file__).resolve().parent
out = root.parent


# リポジトリ内の相対 path からWebPを読み、ファイルへの参照を置き換えられる Base64 形式のデータURLを返す。
def data(path):
    image = root / path
    encoded = base64.b64encode(image.read_bytes()).decode("ascii")
    return "data:image/webp;base64," + encoded


# Embed the assets and the saved content in a standalone preview.
# 単体HTMLの組み立て。ローカルの素材を埋め込み、Montserratと一緒に同梱ライセンスも収録する。
html = (root / "index.html").read_text()
css = (root / "src/styles.css").read_text()
css = re.sub(r'url\("\.\./(img/web/[^"]+)"\)', lambda match: f'url("{data(match[1])}")', css)

font_path = "fonts/montserrat-latin.woff2"
font_url = "data:font/woff2;base64," + base64.b64encode((root / font_path).read_bytes()).decode("ascii")
css = css.replace("../" + font_path, font_url)
html = html.replace(font_path, font_url)
license_text = (root / "fonts/OFL.txt").read_text(encoding="utf-8")
html = html.replace("</head>", f'<script type="text/plain" id="font-license">{license_text}</script>\n  </head>')

content = json.loads((root / "src/content.json").read_text())
html = mark_snapshot(html, content)
html = re.sub(r'href="(img/web/[^"]+)"', lambda match: f'href="{data(match[1])}"', html)
html = re.sub(r'\b((?:data-)?src)="(img/web/[^"]+)"', lambda match: f'{match[1]}="{data(match[2])}"', html)
html = html.replace('<link rel="stylesheet" href="src/styles.css">', "<style>\n" + css + "\n</style>")
html = html.replace(
    '<script src="src/motion.js"></script>',
    "<script>\n" + (root / "src/motion.js").read_text() + "\n</script>",
)
# 掲載内容は既にHTMLに入っているので、プレビューではJSONの取得が不要。journey.js はDOMを参照できるよう末尾に埋め込む。
html = html.replace('    <script src="src/portfolio.js" type="module"></script>\n', "")
html = html.replace('    <script src="src/journey.js" defer></script>\n', "")
journey_script = "<script>\n" + (root / "src/journey.js").read_text() + "\n</script>"
html = html.replace("</body>", journey_script + "\n  </body>")

assert not re.search(r'(?:src|href)="src/|url\("\.\./(?:img|fonts)/', html) and html.count("<html") == 1
preview = out / "Portfolio_v3_動作プレビュー.html"
preview.write_text(html)

# Bundle the editable source and check the archive.
# ソース、同梱素材、文書、テストを共通のフォルダー名でまとめ、作成後にZIPの破損を検査する。
files = [
    root / name
    for name in (
        "index.html",
        "src/styles.css",
        "src/motion.js",
        "src/journey.js",
        "src/portfolio.js",
        "src/content.json",
        "README.md",
        "make-preview.py",
        "build_content.py",
    )
]
files += list((root / "img/web").glob("*.webp"))
files += [root / font_path, root / "fonts/OFL.txt"]
files += list((root / "docs").glob("*"))
files += list((root / "tests").glob("*.py"))

archive = out / "Portfolio_v3_実装ソース.zip"
with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
    for file in files:
        bundle.write(file, "PortfolioSite/" + file.relative_to(root).as_posix())
with zipfile.ZipFile(archive) as bundle:
    assert bundle.testzip() is None

print("created", preview, preview.stat().st_size, archive, archive.stat().st_size)
