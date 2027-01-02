# Written for the Artificer: DROP, the sizes and the leg cut line are hers.
import sys, numpy as np
from PIL import Image, ImageOps
sys.argv = [sys.argv[0], sys.argv[1]]; sys.path.insert(0, sys.argv[1] + '/tools')
from cut import cut, A
DROP = {'pf-s11': [(906,717)], 'base-s21': [(627,429),(241,555)], 'fwalkl-s31': [(624,409),(248,532)],
 'side-s32': [(213,236),(142,420),(257,550)], 'sa-s41': [(229,202),(162,376),(272,500)], 'sp-s41': [(229,202),(158,385),(273,512)],
 'back-s42': [(509,551)], 'at-s41': [(185,205),(87,369),(154,503)], 'cl-s42': [(199,273),(93,453)],
 'down-s31': [(402,282),(621,373),(334,587),(313,643)]}
P = {k: cut(k, v)[0] for k, v in DROP.items()}
P['pf-s11'].save(A + '/portrait-cut.png')
def masks(a):
    r,g,b = (a[...,i].astype(int) for i in range(3)); w = (a[...,3] > 0) & (r - b > 50) & (r > 70) & (r >= g)
    skin = w & (r > 195) & (g > 120) & (b > 65); return [skin, w & ~skin]
ref = np.array(P['base-s21']); goal = [ref[m][:, :3].mean(0) for m in masks(ref)]
def tone(im):
    a = np.array(im).astype(float); ks = []
    for m, t in zip(masks(a), goal):
        if m.sum() < 50: continue
        k = np.clip(t / a[m][:, :3].mean(0), .8, 1.35); a[m, :3] = np.clip(a[m, :3] * k, 0, 255); ks.append(k.round(2).tolist())
    return Image.fromarray(a.astype('uint8'), 'RGBA'), ks
for k in P:
    if k not in ('pf-s11', 'base-s21'): P[k], f = tone(P[k]); print(k, f)
# the other front step: the same picture with only the legs mirrored
f = np.array(P['fwalkl-s31']); cuty, mid = 588, 365
legs = np.zeros_like(f); xs = np.arange(768); src = 2*mid - xs; ok = (src >= 0) & (src < 768)
low = f.copy(); low[:cuty] = 0; legs[:, xs[ok]] = low[:, src[ok]]
up = f.copy(); up[cuty:] = 0; other = Image.fromarray(legs, 'RGBA'); other.alpha_composite(Image.fromarray(up, 'RGBA'))
P['down-s31'] = ImageOps.mirror(P['down-s31'])
HALF = .5 * .481 * 520 / 768
def small(im, rel):
    im = im.crop(im.getbbox()); pre = im.convert('RGBa'); s = HALF * rel
    t = pre.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS).convert('RGBA')
    t.putalpha(t.getchannel('A').point(lambda v: 255 if v > 110 else 0)); return t.crop(t.getbbox())
idle = small(P['base-s21'], 1); h = idle.height
breath = Image.new('RGBA', (idle.width, h+1)); cutb = h - 17
breath.paste(idle.crop((0,0,idle.width,cutb)), (0,0)); breath.paste(idle.crop((0,cutb-1,idle.width,h)), (0,cutb))
side, sa, sp = small(P['side-s32'], .97), small(P['sa-s41'], 1), small(P['sp-s41'], .97)
walk = [side, sa, side, sp]
cells = [idle, breath, small(P['fwalkl-s31'], 1), small(other, 1), *walk, *walk, small(P['back-s42'], .97), small(P['at-s41'], 1), small(P['cl-s42'], 1.08), small(P['down-s31'], 1)]
print('sizes x2', [(c.width*2, c.height*2) for c in cells])
# tallest pose must be exactly 238px so the cleanup script keeps every pixel as it is
i = max(range(16), key=lambda n: cells[n].height); c = cells[i]; cells[i] = c.resize((round(c.width*119/c.height), 119), Image.NEAREST)
sheet = Image.new('RGBA', (512, 512))
for n, c in enumerate(cells): sheet.paste(c, (n%4*128 + (128-c.width)//2, n//4*128 + 123 - c.height))
sheet.resize((1024,1024), Image.NEAREST).save(A + '/sheet-in.png')
