# 画像・フォント・スタイル・演出スクリプトを埋め込んだ確認用HTMLと、編集用のソースZIPを生成する。
# 既定の生成先はリポジトリの親フォルダー。--output-dir で変更できる。
import argparse
import base64
import json
import re
import zipfile
from pathlib import Path

from build_content import mark_snapshot


root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--output-dir", type=Path, default=root.parent)
out = parser.parse_args().output_dir.resolve()
out.mkdir(parents=True, exist_ok=True)


# リポジトリ内の相対 path からWebPを読み、ファイルへの参照を置き換えられる Base64 形式のデータURLを返す。
def data(path):
    image = root / path
    encoded = base64.b64encode(image.read_bytes()).decode("ascii")
    return "data:image/webp;base64," + encoded


# 単体HTMLの組み立て。ローカルの素材を埋め込み、Montserratと一緒に同梱ライセンスも収録する。
html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "src/styles.css").read_text(encoding="utf-8")
css = re.sub(r'url\("\.\./(img/web/[^"]+)"\)', lambda match: f'url("{data(match[1])}")', css)

font_path = "fonts/montserrat-latin.woff2"
font_url = "data:font/woff2;base64," + base64.b64encode((root / font_path).read_bytes()).decode("ascii")
css = css.replace("../" + font_path, font_url)
html = html.replace(font_path, font_url)
license_text = (root / "fonts/OFL.txt").read_text(encoding="utf-8")
html = html.replace("</head>", f'<script type="text/plain" id="font-license">{license_text}</script>\n  </head>')

content = json.loads((root / "src/content.json").read_text(encoding="utf-8"))
html = mark_snapshot(html, content)
html = re.sub(r'href="(img/web/[^"]+)"', lambda match: f'href="{data(match[1])}"', html)
html = re.sub(r'\b((?:data-)?src)="(img/web/[^"]+)"', lambda match: f'{match[1]}="{data(match[2])}"', html)
html = html.replace('<link rel="stylesheet" href="src/styles.css">', "<style>\n" + css + "\n</style>")
html = html.replace(
    '<script src="src/motion.js"></script>',
    "<script>\n" + (root / "src/motion.js").read_text(encoding="utf-8") + "\n</script>",
)
# 掲載内容は既にHTMLに入っているので、プレビューではJSONの取得が不要。
html = html.replace('    <script src="src/portfolio.js" type="module"></script>\n', "")
# インラインスクリプトでは defer が効かないので、HTML と同じ順序で本文の末尾に置く。
deferred = r'    <script defer src="(src/[\w-]+\.js)"></script>\n'
scripts = [(root / path).read_text(encoding="utf-8") for path in re.findall(deferred, html)]
html = re.sub(deferred, "", html)
inline = "\n".join(f"<script>\n{script}\n</script>" for script in scripts)
html = html.replace("</body>", inline + "\n  </body>")

assert not re.search(r'(?:src|href)="src/|url\("\.\./(?:img|fonts)/', html) and html.count("<html") == 1
preview = out / "Portfolio_v3_動作プレビュー.html"
preview.write_text(html, encoding="utf-8")

# ソース、同梱素材、文書、テストを共通のフォルダー名でまとめ、作成後にZIPの破損を検査する。
files = [
    root / name
    for name in (
        "index.html",
        "src/styles.css",
        "src/content.json",
        "package.json",
        "package-lock.json",
        "vite.config.mjs",
        "README.md",
        "make-preview.py",
        "build_content.py",
    )
]
files += list((root / "src").glob("*.js"))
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
