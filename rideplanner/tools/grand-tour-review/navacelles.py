"""Build an offline stage 14 comparison from the credited local photographs and chase captures."""
import base64
import json
import sys
from html import escape
from pathlib import Path

root = Path(sys.argv[1])
nav = root / 'Navacelles'


def data(name):
    return json.loads((nav / (name + '.json')).read_text())


def fig(image, cap):
    jpeg = base64.b64encode((nav / image).read_bytes()).decode()
    return f'<figure><img alt="{escape(image)}" src="data:image/jpeg;base64,{jpeg}"><figcaption>{cap}</figcaption></figure>'


def duration(minutes):
    folder = f'tour{minutes}/34'
    frame = data(folder)['frames'][1]
    return fig(folder + '-1.jpg', f'{minutes}-minute ride · km {frame["metres"]/1000:.2f} · view towards the village')


page="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cirque de Navacelles · Montpellier to Mende</title><style>
*{box-sizing:border-box}body{margin:0;color:#f5f2e7;background:#101d1c;font:17px/1.5 system-ui,sans-serif}
main{width:min(97%,1510px);margin:0 auto;padding:34px 2%}
header,.head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}
b,header,.head{color:#f7d676;letter-spacing:1.75px;font-size:15px;text-transform:uppercase;font-weight:700}
header{border-top:5px solid #f7d676;padding-top:18px}h1{font-size:clamp(34px,4.7vw,68px);letter-spacing:-.04em;line-height:1;margin:24px 0 16px}
p{font-size:clamp(16px,1.53vw,22px);color:#c8d6cc;max-width:100ch;margin:8px 0 21px}
.head{margin:20px 0 13px;border-top:1px solid #40534a;padding-top:16px}
section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
figure{margin:0}img{background:#0b1413;display:block;width:100%;aspect-ratio:16/9;object-fit:contain;cursor:zoom-in;border-radius:4px}img:fullscreen{cursor:zoom-out}
figcaption,footer{margin-top:7px;color:#c0d0c8;font-size:15px}
footer{padding-top:16px;border-top:1px solid #40534a;margin:22px 0}a{color:#f7d676;text-underline-offset:3px}
@media(max-width:720px){section{grid-template-columns:1fr}header,.head{font-size:12px}figcaption{font-size:13px}}
</style><main><header><span>Tour des Régions &nbsp; / &nbsp; 14</span><span>Montpellier → Mende &nbsp; · &nbsp; 2027</span></header>
<h1>Cirque de Navacelles</h1>
<p>Follow the D130E7 down from Baume Auriol. After the first hairpin, look over the right parapet for the loop of fields around La Coquille. The village sits beyond the old riverbed. Two more hairpins lead down to the Vis and the climb to Blandas.</p>
"""
def road(n):
 d=data(str(n))
 return fig(str(n)+'.jpg',f'<a href="{d["page"]}">Panoramax · {d["author"]}</a> &nbsp; / &nbsp; km {d["s"]/1000:.2f} · {d["offset"]} m off trace · <a href="{d["licenceURL"]}">CC BY-SA 4.0</a>')
def section(title,tag,a,b):
 return '<div class="head"><span>'+title+'</span><span>'+tag+'</span></div><section>'+a+b+'</section>'
overview=data('view01')['imageinfo'][0]
if (root / 'Navacelles-descent.mp4').is_file():
    page += '<p><a href="Navacelles-descent.mp4">Watch the descent from the rider camera ▶</a></p>'
page+=section('01 &nbsp; / &nbsp; The view over the parapet','Rider camera · 20-minute ride',fig('bike/34-4.jpg','The upper ledge after the left hairpin'),fig('bike/34-7.jpg','The second view as the road doubles back'))
page+=section('02 &nbsp; / &nbsp; The abandoned meander','Overlook · game and photograph',fig('rim/34-0.jpg','In-game overview · elevated camera above the crossing'),fig('rim1.jpg',f'<a href="{overview["descriptionurl"]}">D. Villafruela · Wikimedia Commons</a> &nbsp; / &nbsp; <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>'))
page+=section('03 &nbsp; / &nbsp; Into the gorge','Road photographs · direction of travel',road(61507),road(62544))
page+=section('04 &nbsp; / &nbsp; The crossing and the climb','Rider camera · both views',fig('bike/34-8.jpg','Pont de la Vis · approach to the bridge'),fig('bike/34-9.jpg','Climb out of the gorge towards Blandas'))
page+=section('05 &nbsp; / &nbsp; The longer rides','Rider camera · sample rider',duration(30),duration(45))
page+='<footer>The route compresses the distances and rounds the tips of the hairpins. The chase camera rises and turns right on the two open stretches. The road photos face forward from a car. <a href="GPX_URL">GPX</a> &nbsp; / &nbsp; <a href="https://www.cirquenavacelles.com/sites-emblematiques/">Grand Site de France</a></footer></main><script>for(const im of document.images)im.onclick=()=>document.fullscreenElement?document.exitFullscreen():im.requestFullscreen()</script></html>'
page=page.replace('GPX_URL',json.loads(Path(__file__).with_name('passages.json').read_text())[34]['gpx'])
(root/'Cirque-de-Navacelles.html').write_text(page)
