"""White background to alpha. cut(name) -> RGBA; lists enclosed white areas."""
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
A = sys.argv[1]
def load(f): return np.array(Image.open(f'{A}/output/{f}_00001_.png').convert('RGB')).astype(int)
def cut(f, drop=()):
    a = load(f); white = a.min(2) > 225
    lab, n = nd.label(white, np.ones((3,3)))
    edge = set(np.unique(np.r_[lab[0], lab[-1], lab[:,0], lab[:,-1]])) - {0}
    bg = np.isin(lab, list(edge)); inner = []
    for i in range(1, n+1):
        if i in edge: continue
        ys, xs = np.where(lab == i)
        if len(ys) >= 12:
            inner.append((len(ys), int(xs.mean()), int(ys.mean())))
            if any(abs(xs.mean()-x) < 14 and abs(ys.mean()-y) < 14 for x, y in drop): bg |= lab == i
    for _ in range(4):  # pale fringe between the white and the dark outline
        bg |= nd.binary_dilation(bg, np.ones((3,3))) & (a.min(2) > 60)
    out = np.dstack([a, np.where(bg, 0, 255)]).astype('uint8'); out[bg] = 0
    return Image.fromarray(out, 'RGBA'), inner
if __name__ == '__main__':
    from PIL import ImageDraw
    names = sys.argv[2:]; W = 520
    s = Image.new('RGB', (W*5, W*-(-len(names)//5)), (70,110,70)); d = ImageDraw.Draw(s)
    for i, f in enumerate(names):
        im, inner = cut(f); k = W/im.width; x0, y0 = i%5*W, i//5*W
        t = im.resize((W, W)); s.paste(t, (x0, y0), t); d.text((x0+5, y0+5), f, fill='white'); print(f, inner)
        for _, x, y in inner: d.ellipse((x0+x*k-9, y0+y*k-9, x0+x*k+9, y0+y*k+9), outline='magenta', width=2)
    s.save(f'{A}/c6.png')
