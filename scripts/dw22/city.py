"""Data for the 3D dive from the map into the building (public/dw22/city.js). Run from an empty work directory,
after map.py:  python3 city.py
  map/buildings.json  outlines and heights of the buildings around the plot (OpenStreetMap), and trees on green land
  map/z2r.webp        the wide map (z2) recoloured to look like the ground seen from the air
  map/z4r.webp        the same for the near ground, from zoom-19 tiles, twice the detail of z3
Map data © OpenStreetMap contributors."""
import math, os, json, subprocess, xml.etree.ElementTree as ET
import numpy as np, cv2
from PIL import Image

LAT, LON = 50.287938, 18.649727  # the plot, as in map.py
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/dw22/map')
K = 111320 * math.cos(math.radians(LAT))

# --- buildings
if not os.path.exists('osm.xml'):
    subprocess.run(['curl', '-sS', '-m', '90', '-o', 'osm.xml', '-A', 'dw22-tour-demo/0.1',
                    f'https://api.openstreetmap.org/api/0.6/map?bbox={LON-0.0035},{LAT-0.00215},{LON+0.0036},{LAT+0.00215}'], check=True)
r = ET.parse('osm.xml').getroot()
N = {n.get('id'): (float(n.get('lat')), float(n.get('lon'))) for n in r.iter('node')}
xy = lambda lat, lon: [round((lon - LON) * K, 2), round((LAT - lat) * 110540, 2)]
DEFAULT = {'garage': 3, 'garages': 3, 'shed': 3, 'outbuilding': 3.5, 'roof': 4, 'apartments': 14, 'house': 7.5,
           'detached': 7.5, 'industrial': 8, 'commercial': 9, 'retail': 6}
out = []
for w in r.iter('way'):
    t = {x.get('k'): x.get('v') for x in w.iter('tag')}
    if 'building' not in t: continue
    pts = [xy(*N[n.get('ref')]) for n in w.iter('nd') if n.get('ref') in N]
    if len(pts) < 4: continue
    if t.get('height'): H = float(t['height'].split()[0])
    elif t.get('building:levels'): H = float(t['building:levels']) * 3.1 + 1.2
    else: H = DEFAULT.get(t['building'], 7.5)
    cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
    if math.hypot(cx, cy) <= 330: out.append({'p': pts[:-1], 'h': round(H, 1)})

# --- ground recoloured: the standard map's colours mapped to what they are from the air
PAL = [((242,239,233),(196,192,182)),((224,223,223),(178,176,170)),((217,208,201),(150,146,140)),((255,255,255),(118,118,116)),
       ((247,250,191),(104,104,102)),((252,214,164),(100,100,98)),((249,178,156),(98,98,96)),((205,235,176),(112,140,78)),
       ((200,250,204),(104,138,72)),((173,209,158),(70,104,52)),((172,210,156),(70,104,52)),((170,211,223),(92,120,128)),
       ((136,224,190),(96,138,84)),((238,240,213),(150,160,120)),((222,246,192),(118,146,84)),((238,207,207),(186,176,166)),
       ((235,219,232),(176,170,164)),((255,255,229),(200,196,184))]
SRC = np.array([p[0] for p in PAL], np.float32); DST = np.array([p[1] for p in PAL], np.float32)
def real(a, blur):
    a = cv2.medianBlur(a, blur).astype(np.float32); o = np.zeros_like(a)
    for i in range(0, a.shape[0], 512):
        b = a[i:i + 512]; d = ((b[:, :, None, :] - SRC[None, None]) ** 2).sum(-1)
        c = DST[d.argmin(-1)]; far = d.min(-1) > 900; c[far] = DST[0] * .5 + b[far] * .4; o[i:i + 512] = c
    rng = np.random.default_rng(2); H = a.shape[:2]
    n = sum(cv2.GaussianBlur(rng.normal(0, 1, H).astype(np.float32), (0, 0), s) * k for s, k in ((1, 6), (5, 9), (20, 8)))
    return cv2.GaussianBlur(o + n[..., None], (0, 0), .9).clip(0, 255).astype(np.uint8)

Image.fromarray(real(np.asarray(Image.open(f'{OUT}/z2.webp').convert('RGB')), 5)).save(f'{OUT}/z2r.webp', quality=80, method=6)
# zoom-19 tiles for the near ground, the same 488 m square as z3
z, SIZE, T = 19, 2560, 256
n = 2 ** z; px = (LON + 180) / 360 * n * T; py = (1 - math.asinh(math.tan(math.radians(LAT))) / math.pi) / 2 * n * T
x0, y0 = px - SIZE / 2, py - SIZE / 2
os.makedirs('tiles', exist_ok=True); im = Image.new('RGB', (SIZE, SIZE))
for tx in range(int(x0 // T), int((x0 + SIZE) // T) + 1):
    for ty in range(int(y0 // T), int((y0 + SIZE) // T) + 1):
        f = f'tiles/osm_{z}_{tx}_{ty}.png'
        if not os.path.exists(f) or os.path.getsize(f) < 100:
            subprocess.run(['curl', '-sS', '-m', '30', '-o', f, '-A', 'dw22-tour-demo/0.1', f'https://tile.openstreetmap.org/{z}/{tx}/{ty}.png'], check=True)
        im.paste(Image.open(f).convert('RGB'), (int(tx * T - x0), int(ty * T - y0)))
near = real(np.asarray(im), 7)
Image.fromarray(near).save(f'{OUT}/z4r.webp', quality=80, method=6)

# --- trees on green land, kept off the plot itself
a = near.astype(int); mpp = 488.36 / SIZE
green = (a[..., 1] > a[..., 0] + 18) & (a[..., 1] > a[..., 2] + 25)
rng = np.random.default_rng(3); trees = []
ys, xs = np.where(green[::12, ::12])
for y, x in zip(ys * 12, xs * 12):
    X, Y = (x - SIZE / 2) * mpp, (y - SIZE / 2) * mpp
    if (abs(X) < 34 and -26 < Y < 34) or math.hypot(X, Y) > 240: continue
    if rng.random() < 0.22:
        trees.append([round(X + rng.normal(0, 1.5), 1), round(Y + rng.normal(0, 1.5), 1), round(float(rng.uniform(2.2, 4.2)), 1)])
json.dump({'b': out, 't': trees}, open(f'{OUT}/buildings.json', 'w'), separators=(',', ':'))
print(len(out), 'buildings,', len(trees), 'trees')
