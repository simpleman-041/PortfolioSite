from pathlib import Path
import base64,json,re,zipfile
from build_content import mark_snapshot
root=Path(__file__).resolve().parent
out=root.parent
def data(path):
 p=root/path
 return 'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode('ascii')
s=(root/'index.html').read_text()
css=(root/'styles.css').read_text()
css=re.sub(r'url\("(img/web/[^"]+)"\)',lambda m:'url("'+data(m[1])+'")',css)
content=json.loads((root/'content.json').read_text())
s=mark_snapshot(s,content)
s=re.sub(r'src="(img/web/[^"]+)"',lambda m:'src="'+data(m[1])+'"',s)
s=s.replace('<link rel="stylesheet" href="styles.css">','<style>\n'+css+'\n</style>')
s=s.replace('<script src="motion.js"></script>','<script>\n'+(root/'motion.js').read_text()+'\n</script>')
s=s.replace('    <script src="portfolio.js" type="module"></script>\n','').replace('    <script src="journey.js" defer></script>\n','')
tail='<script>\n'+(root/'journey.js').read_text()+'\n</script>'
s=s.replace('</body>',tail+'\n  </body>')
assert 'src="journey.js"' not in s and 'url("img/web/' not in s and s.count('<html')==1
a=out/'Portfolio_v3_動作プレビュー.html'; a.write_text(s)
files=[root/x for x in ('index.html','styles.css','motion.js','journey.js','portfolio.js','content.json','README.md','make-preview.py','build_content.py')]
files+=list((root/'img/web').glob('*.webp'))+list((root/'docs').glob('*'))+list((root/'tests').glob('*.py'))
z=out/'Portfolio_v3_実装ソース.zip'
with zipfile.ZipFile(z,'w',compression=zipfile.ZIP_DEFLATED) as f:
 for x in files:f.write(x,'PortfolioSite/'+x.relative_to(root).as_posix())
with zipfile.ZipFile(z) as f:assert f.testzip() is None
print('created',a,a.stat().st_size,z,z.stat().st_size)
