#!/usr/bin/env python
"""Turn generated pictures into a class portrait or sprite sheet (60-UI-SPEC "Art checkpoint").

    python -I scripts/art/prepare_class_art.py --kind portrait --in portrait.png --out out/artificer-portrait.png
    python -I scripts/art/prepare_class_art.py --kind sheet --in sheet.png --out out/artificer-sheet.png
    python -I scripts/art/prepare_class_art.py --kind sheet --in row1.png row2.png row3.png row4.png --out out/artificer-sheet.png

Both: the magenta background becomes transparent, the magenta tint comes off the
edges and stray specks are dropped. An input that already has transparency keeps
it. The output is a new 1024x1024 RGBA PNG built from pixels only, so no metadata
is carried over.
portrait: crops to the figure, scales it to fit and sets it on the bottom edge.
sheet: cuts one 4 x 4 image, or four rows of 4, into 16 poses. All 16 are scaled
by one factor, centred and set on one baseline in 256px cells.

The input is never written to. --out inside client/public is refused without
--force. Exits 1 when a cell is empty, a pose touches its cell edge or magenta
remains. Needs Pillow, which is not a project dependency.
"""

import argparse
import os
import sys

# The boss script beside this one has the magenta removal. `python -I` leaves the
# script's folder off the path; appended, so nothing there shadows the library.
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
sys.dont_write_bytecode = True

from prepare_boss_art import (  # noqa: E402  (also makes Pillow importable)
    FORMATS,
    MIN_TRANSPARENT_SHARE,
    background_mask,
    despill,
    fail,
    leftover_magenta,
    lut,
)
from PIL import Image  # noqa: E402

CANVAS = 1024
GRID = 4
CELL = CANVAS // GRID
BASELINE = 246  # where every pose's lowest pixel ends, from the cell top
SIDE_CLEAR = 8
TOP_CLEAR = 8
PORTRAIT_TOP_CLEAR = 20
# Blobs smaller than this share of a cell (or of a portrait) are generator noise.
SHEET_SPECK_SHARE = 0.0005
PORTRAIT_SPECK_SHARE = 0.0001


def keyed(path):
    """The picture with a transparent background."""
    # Pillow's decompression limit stays at its default.
    try:
        with Image.open(path, formats=FORMATS) as source:
            source.load()
            image = source.convert("RGBA")
    except (OSError, Image.DecompressionBombError) as error:
        fail(f"could not read {path}: {error}")
    alpha = image.getchannel("A")
    if alpha.getextrema()[0] >= 250:
        image.putalpha(Image.composite(Image.new("L", image.size, 0), alpha, background_mask(image)))
    image = despill(image)
    # Near-invisible haze would stretch the pose's bounding box.
    image.putalpha(Image.composite(image.getchannel("A"), Image.new("L", image.size, 0),
                                   image.getchannel("A").point(lut(lambda v: v > 16))))
    return image


def drop_specks(image, min_area):
    """Clear every connected blob of visible pixels smaller than min_area."""
    width, height = image.size
    alpha = bytearray(image.getchannel("A").tobytes())
    seen = bytearray(len(alpha))
    for start in range(len(alpha)):
        if seen[start] or not alpha[start]:
            continue
        seen[start] = 1
        blob = [start]
        for index in blob:  # grows while it is walked
            y, x = divmod(index, width)
            for ny in range(max(0, y - 1), min(height, y + 2)):
                for nx in range(max(0, x - 1), min(width, x + 2)):
                    near = ny * width + nx
                    if alpha[near] and not seen[near]:
                        seen[near] = 1
                        blob.append(near)
        if len(blob) < min_area:
            for index in blob:
                alpha[index] = 0
    image.putalpha(Image.frombytes("L", image.size, bytes(alpha)))
    return image


def edges(length):
    return [round(i * length / GRID) for i in range(GRID + 1)]


def cut_poses(paths):
    """16 poses as (pose image, factor that brings its file to 256px cells)."""
    if len(paths) == 1:
        sheet = keyed(paths[0])
        ys = edges(sheet.height)
        rows = [sheet.crop((0, ys[r], sheet.width, ys[r + 1])) for r in range(GRID)]
    else:
        rows = [keyed(path) for path in paths]

    poses, broken = [], []
    for r, row in enumerate(rows):
        xs = edges(row.width)
        unit = CELL / (row.width / GRID)
        for c in range(GRID):
            cell = row.crop((xs[c], 0, xs[c + 1], row.height))
            cell = drop_specks(cell, cell.width * cell.height * SHEET_SPECK_SHARE)
            box = cell.getchannel("A").getbbox()
            name = f"row {r}, column {c}"
            if not box:
                broken.append(f"the cell at {name} is empty")
                continue
            if box[0] == 0 or box[1] == 0 or box[2] == cell.width or box[3] == cell.height:
                broken.append(f"the pose at {name} touches its cell edge")
                continue
            poses.append((cell.crop(box), unit))
    if broken:
        fail("; ".join(broken) + " (rows and columns count from 0)")
    return poses


def prepare_sheet(paths):
    poses = cut_poses(paths)
    scale = min(
        min((CELL - 2 * SIDE_CLEAR) / (pose.width * unit), (BASELINE - TOP_CLEAR) / (pose.height * unit))
        for pose, unit in poses
    )
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    for index, (pose, unit) in enumerate(poses):
        factor = unit * scale
        size = (max(1, round(pose.width * factor)), max(1, round(pose.height * factor)))
        pose = pose.resize(size, Image.Resampling.NEAREST)
        row, col = divmod(index, GRID)
        canvas.paste(pose, (col * CELL + (CELL - size[0]) // 2, row * CELL + BASELINE - size[1]))
    return canvas


def prepare_portrait(path):
    image = keyed(path)
    image = drop_specks(image, image.width * image.height * PORTRAIT_SPECK_SHARE)
    box = image.getchannel("A").getbbox()
    if not box:
        fail("nothing is left after removing the background")
    figure = image.crop(box)
    scale = min(CANVAS / figure.width, (CANVAS - PORTRAIT_TOP_CLEAR) / figure.height)
    size = (max(1, round(figure.width * scale)), max(1, round(figure.height * scale)))
    figure = figure.resize(size, Image.Resampling.NEAREST)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(figure, ((CANVAS - size[0]) // 2, CANVAS - size[1]))
    return canvas


def inside_client_public(path):
    parts = os.path.normcase(os.path.realpath(path)).split(os.sep)
    wanted = [os.path.normcase("client"), os.path.normcase("public")]
    return any(parts[i:i + 2] == wanted for i in range(len(parts) - 1))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--kind", choices=("portrait", "sheet"), required=True)
    parser.add_argument("--in", dest="sources", nargs="+", required=True,
                        help="one file, or for a sheet the four row files in order")
    parser.add_argument("--out", required=True)
    parser.add_argument("--force", action="store_true", help="allow --out inside client/public")
    args = parser.parse_args()

    if args.kind == "portrait" and len(args.sources) != 1:
        fail("a portrait takes one --in file")
    if args.kind == "sheet" and len(args.sources) not in (1, GRID):
        fail("a sheet takes one --in file or four row files")
    if not args.out.lower().endswith(".png"):
        fail("--out must be a .png file")
    for source in args.sources:
        same = os.path.normcase(os.path.realpath(source)) == os.path.normcase(os.path.realpath(args.out))
        if same or (os.path.exists(source) and os.path.exists(args.out) and os.path.samefile(source, args.out)):
            fail("--out is an input file")
    if inside_client_public(args.out) and not args.force:
        fail("--out is inside client/public; add --force to write there")

    result = prepare_sheet(args.sources) if args.kind == "sheet" else prepare_portrait(args.sources[0])

    # Checked before writing, so a rejected picture leaves no file behind.
    magenta = leftover_magenta(result)
    clear = result.getchannel("A").histogram()[0] / (CANVAS * CANVAS)
    if magenta:
        fail(f"{magenta} near-magenta pixels are still visible")
    if clear < MIN_TRANSPARENT_SHARE:
        fail("the background is not transparent")

    # Clear the colour hidden under transparent pixels, so nothing unseen is shipped.
    visible = result.getchannel("A").point(lut(lambda v: v > 0))
    result = Image.composite(result, Image.new("RGBA", result.size, (0, 0, 0, 0)), visible)

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    result.save(args.out, format="PNG", optimize=True)

    print(f"file: {args.out}")
    print(f"size: {result.width}x{result.height} {result.mode}")
    print(f"transparent pixels: {clear:.1%}")
    print(f"near-magenta pixels left: {magenta}")
    print(f"file size: {os.path.getsize(args.out) / 1024:.0f} KB")
    if args.kind == "sheet":
        filled = sum(
            1 for r in range(GRID) for c in range(GRID)
            if result.crop((c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL)).getchannel("A").getbbox()
        )
        print(f"filled cells: {filled} of {GRID * GRID}")


if __name__ == "__main__":
    main()
