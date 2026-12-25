#!/usr/bin/env python
"""Turn a generated picture into boss or lair art that meets the 59-UI-SPEC limits.

    python -I scripts/art/prepare_boss_art.py --kind boss --in candidate.png --out out/heisenbug.png
    python -I scripts/art/prepare_boss_art.py --kind lair --in candidate.png --out out/test-lab-lair.png

boss: makes the magenta background transparent (also where limbs enclose it), takes
the magenta tint off the edges, crops to the figure and centres it on 1024x1024.
An input that already has transparency keeps it.
lair: crops to 1408:768 around the centre and resizes to 1408x768.

The input is never written to. Exits 1 when the result breaks a limit.
Needs Pillow, which is not a project dependency.
"""

import argparse
import os
import site
import sys

# `python -I` hides the user site folder, where Pillow is installed.
site.addsitedir(site.getusersitepackages())

from PIL import Image, ImageChops, ImageFilter  # noqa: E402

BOSS_CANVAS = 1024
SIDE_CLEAR = 52  # phones 375px wide trim the outer edge
END_CLEAR = 20
LAIR_SIZE = (1408, 768)
WARN_BYTES = 2 * 1024 * 1024
# Less transparency than this means a box is still behind the figure.
MIN_TRANSPARENT_SHARE = 0.05
# Width in pixels of the band beside transparency whose tint is removed.
EDGE_PX = 3
FORMATS = ("PNG", "JPEG", "WEBP")


def fail(message):
    print(f"error: {message}", file=sys.stderr)
    sys.exit(1)


def lut(test):
    return [255 if test(v) else 0 for v in range(256)]


def magenta_mask(image, min_rb, max_g=255, min_excess=0, max_rb_gap=255):
    """255 where a pixel is magenta by these limits, else 0."""
    r, g, b = image.convert("RGB").split()
    mask = ImageChops.darker(r.point(lut(lambda v: v >= min_rb)), b.point(lut(lambda v: v >= min_rb)))
    mask = ImageChops.darker(mask, g.point(lut(lambda v: v <= max_g)))
    excess = ImageChops.subtract(ImageChops.darker(r, b), g)
    mask = ImageChops.darker(mask, excess.point(lut(lambda v: v >= min_excess)))
    gap = ImageChops.difference(r, b)
    return ImageChops.darker(mask, gap.point(lut(lambda v: v <= max_rb_gap)))


def background_mask(image):
    """The keyed background. Not a flood fill, so enclosed gaps go too."""
    return magenta_mask(image, min_rb=175, max_g=100, min_excess=100, max_rb_gap=90)


def leftover_magenta(image):
    """Visible pixels that still read as magenta. Looser than the key on purpose."""
    mask = magenta_mask(image, min_rb=140, min_excess=90, max_rb_gap=70)
    visible = image.getchannel("A").point(lut(lambda v: v > 16))
    return ImageChops.darker(mask, visible).histogram()[255]


def despill(image):
    """Take the magenta tint off pixels that border transparency."""
    alpha = image.getchannel("A")
    near_clear = alpha.point(lut(lambda v: v < 250)).filter(ImageFilter.MaxFilter(EDGE_PX * 2 + 1))
    r, g, b = image.convert("RGB").split()
    spill = ImageChops.subtract(ImageChops.darker(r, b), g)
    spill = ImageChops.darker(spill, near_clear)
    fixed = Image.merge("RGBA", (ImageChops.subtract(r, spill), g, ImageChops.subtract(b, spill), alpha))
    return fixed


def prepare_boss(source):
    image = source.convert("RGBA")
    if image.getchannel("A").getextrema()[0] >= 250:
        alpha = ImageChops.subtract(image.getchannel("A"), background_mask(image))
        image.putalpha(alpha)
    image = despill(image)

    bbox = image.getchannel("A").point(lut(lambda v: v > 16)).getbbox()
    if not bbox:
        fail("nothing is left after removing the background")
    figure = image.crop(bbox)

    max_w, max_h = BOSS_CANVAS - 2 * SIDE_CLEAR, BOSS_CANVAS - 2 * END_CLEAR
    scale = min(max_w / figure.width, max_h / figure.height)
    # A whole-number step when one is nearly as big, so pixels stay square.
    if scale >= 1 and int(scale) >= scale * 0.9:
        scale = int(scale)
    size = (max(1, min(max_w, round(figure.width * scale))), max(1, min(max_h, round(figure.height * scale))))
    figure = figure.resize(size, Image.Resampling.NEAREST)

    canvas = Image.new("RGBA", (BOSS_CANVAS, BOSS_CANVAS), (0, 0, 0, 0))
    canvas.paste(figure, ((BOSS_CANVAS - size[0]) // 2, (BOSS_CANVAS - size[1]) // 2))
    return canvas


def prepare_lair(source):
    image = source.convert("RGB")
    target_w, target_h = LAIR_SIZE
    if image.width * target_h > image.height * target_w:
        width = round(image.height * target_w / target_h)
        left = (image.width - width) // 2
        image = image.crop((left, 0, left + width, image.height))
    else:
        height = round(image.width * target_h / target_w)
        top = (image.height - height) // 2
        image = image.crop((0, top, image.width, top + height))
    return image.resize(LAIR_SIZE, Image.Resampling.NEAREST)


def report(kind, result, out_path):
    """Print the measurements and return what breaks a limit."""
    broken = []
    pixels = result.width * result.height
    rgba = result.convert("RGBA")
    clear = rgba.getchannel("A").histogram()[0] / pixels
    magenta = leftover_magenta(rgba)
    size = os.path.getsize(out_path)

    print(f"file: {out_path}")
    print(f"size: {result.width}x{result.height} {result.mode}")
    print(f"transparent pixels: {clear:.1%}")
    print(f"near-magenta pixels left: {magenta}")
    print(f"file size: {size / 1024:.0f} KB")

    expected = ((BOSS_CANVAS, BOSS_CANVAS), "RGBA") if kind == "boss" else (LAIR_SIZE, "RGB")
    if (result.size, result.mode) != expected:
        broken.append(f"expected {expected[0][0]}x{expected[0][1]} {expected[1]}")
    if kind == "boss":
        if clear < MIN_TRANSPARENT_SHARE:
            broken.append("the background is not transparent")
        if magenta:
            broken.append(f"{magenta} near-magenta pixels are still visible")
    if size > WARN_BYTES:
        print("warning: larger than 2 MB")
    return broken


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--kind", choices=("boss", "lair"), required=True)
    parser.add_argument("--in", dest="source", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    if not args.out.lower().endswith(".png"):
        fail("--out must be a .png file")
    same = os.path.normcase(os.path.realpath(args.source)) == os.path.normcase(os.path.realpath(args.out))
    if same or (os.path.exists(args.out) and os.path.samefile(args.source, args.out)):
        fail("--out is the input file")

    # Pillow's decompression limit stays at its default (T-59-36).
    try:
        with Image.open(args.source, formats=FORMATS) as source:
            source.load()
            result = prepare_boss(source) if args.kind == "boss" else prepare_lair(source)
    except (OSError, Image.DecompressionBombError) as error:
        fail(f"could not read {args.source}: {error}")

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    result.save(args.out, format="PNG", optimize=True)

    broken = report(args.kind, result, args.out)
    if broken:
        fail("; ".join(broken))


if __name__ == "__main__":
    main()
