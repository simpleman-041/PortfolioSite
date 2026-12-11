import base64
import json
import re
import zipfile
from pathlib import Path

from build_content import mark_snapshot


root = Path(__file__).resolve().parent
out = root.parent


def data(path):
    image = root / path
    encoded = base64.b64encode(image.read_bytes()).decode("ascii")
    return "data:image/webp;base64," + encoded


# Embed the assets and the saved content in a standalone preview.
html = (root / "index.html").read_text()
css = (root / "styles.css").read_text()
css = re.sub(r'url\("(img/web/[^"]+)"\)', lambda match: f'url("{data(match[1])}")', css)

font_path = "fonts/montserrat-latin.woff2"
font_url = "data:font/woff2;base64," + base64.b64encode((root / font_path).read_bytes()).decode("ascii")
css = css.replace(font_path, font_url)
html = html.replace(font_path, font_url)
license_text = (root / "fonts/OFL.txt").read_text(encoding="utf-8")
html = html.replace("</head>", f'<script type="text/plain" id="font-license">{license_text}</script>\n  </head>')

content = json.loads((root / "content.json").read_text())
html = mark_snapshot(html, content)
html = re.sub(r'href="(img/web/[^"]+)"', lambda match: f'href="{data(match[1])}"', html)
html = re.sub(r'src="(img/web/[^"]+)"', lambda match: f'src="{data(match[1])}"', html)
html = html.replace('<link rel="stylesheet" href="styles.css">', "<style>\n" + css + "\n</style>")
html = html.replace(
    '<script src="motion.js"></script>',
    "<script>\n" + (root / "motion.js").read_text() + "\n</script>",
)
html = html.replace('    <script src="portfolio.js" type="module"></script>\n', "")
html = html.replace('    <script src="journey.js" defer></script>\n', "")
journey_script = "<script>\n" + (root / "journey.js").read_text() + "\n</script>"
html = html.replace("</body>", journey_script + "\n  </body>")

assert 'src="journey.js"' not in html and 'url("img/web/' not in html and html.count("<html") == 1
preview = out / "Portfolio_v3_動作プレビュー.html"
preview.write_text(html)

# Bundle the editable source and check the archive.
files = [
    root / name
    for name in (
        "index.html",
        "styles.css",
        "motion.js",
        "journey.js",
        "portfolio.js",
        "content.json",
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
