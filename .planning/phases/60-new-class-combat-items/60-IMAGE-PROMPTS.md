# Phase 60 image prompts

**Status:** ready to use, 2026-12-31. Covers D-18 to D-21. The user generates and picks the images; both need approval before merge. No code waits for them.

| Image | Final file | Final size |
|---|---|---|
| Portrait | `client/public/images/avatars/artificer.png` | 1024x1024, transparent |
| Sprite sheet | `client/public/images/sprites/artificer.png` | 1024x1024, transparent, 4 x 4 cells of 256px |

Style references, if the tool accepts uploads:

- Portrait: `client/public/images/avatars/monk.png` and `client/public/images/avatars/warrior.png`.
- Sprite sheet: `client/public/images/sprites/monk.png` and `client/public/images/sprites/warrior.png`, plus your chosen Artificer portrait so both images show the same person.

The existing portraits are transparent, but an image tool may show a soft blurred backdrop behind them. Do not copy that part. Both new images need the flat magenta background, which is removed afterwards.

## 1. Portrait

```text
Chunky 16-bit pixel art character portrait for a fantasy RPG, in the same style as the reference images: large square pixels, flat shading in a few tones, thick dark outline. A goggled tinkerer, head and shoulders only, filling most of the square frame, turned slightly to one side. Large round brass goggles worn over the eyes, with big glowing teal lenses (#2DD4BF) that stay readable when the picture is tiny. A worn leather apron with thick straps over a copper-coloured coat (#C87941). The head of a big steel wrench sticks up behind one shoulder, and a bulky copper backpack of gadgets with glowing teal parts (#2DD4BF) shows behind the other, both clearly outside the outline of the body. Determined, friendly expression. Keep the face out of the top-left corner and the bottom-right corner of the picture. Copper and teal are the main colours. Plain flat solid magenta background, #FF00FF, edge to edge. No magenta, pink or purple anywhere on the character. No gradient, no glow or shadow on the background, no scenery, no text, no letters, no border, no frame.
```

## 2. Sprite sheet

```text
Chunky 16-bit pixel art sprite sheet for a fantasy RPG, in the same style as the reference images: large square pixels, flat shading in a few tones, thick dark outline. One square image divided into an even grid of 4 rows and 4 columns, sixteen poses of the same character, with no grid lines drawn. The character is a short, sturdy goggled tinkerer, full body: brass goggles with glowing teal lenses (#2DD4BF), a leather apron over a copper-coloured coat (#C87941), sturdy boots, a big steel wrench longer than the forearm, and a bulky copper backpack of gadgets with large glowing teal parts (#2DD4BF). The wrench and the backpack stick out past the outline of the body.

Row 1, facing the viewer:
1. Standing at rest, wrench held at the side.
2. Same stance, breathing in, body one pixel higher, almost identical to the first.
3. Walking toward the viewer, left foot forward.
4. Walking toward the viewer, right foot forward.

Row 2, side view facing RIGHT:
1. Walking, feet together.
2. Walking, front leg stepping forward.
3. Walking, legs passing each other.
4. Walking, back leg pushing off.

Row 3, side view facing RIGHT, walking only, no attacks and no effects:
1. Walking, feet together.
2. Walking, front leg stepping forward.
3. Walking, legs passing each other.
4. Walking, back leg pushing off.

Row 4, four different poses:
1. Seen from behind, walking away, backpack fully visible.
2. Facing right, swinging the big wrench hard in an attack.
3. Facing right, a jointed mechanical claw springing out of the backpack over the shoulder and reaching forward to the right, pincers open.
4. Hurt: crouched low on one knee, head down.

Every pose stands on the same baseline in its row and is drawn at the same size, as if seen from the same distance. Every pose is centred in its own cell with clear empty space on all four sides, so no foot, wrench or claw touches or crosses into another cell. Plain flat solid magenta background, #FF00FF, everywhere between the poses. No magenta, pink or purple anywhere on the character. No ground, no shadows, no scenery, no text, no letters, no numbers, no border.
```

## If the tool can't keep sixteen poses consistent

Make one wide image per row instead. Generate row 1 first, pick it, then upload it as the reference for rows 2, 3 and 4. Use the same tool and the same image size for all four, so the character comes out at the same scale. The cleanup script takes the four row images directly.

### Row 1

```text
Chunky 16-bit pixel art sprite strip for a fantasy RPG, large square pixels, thick dark outline. One wide image with exactly 4 poses side by side in equal spaces, of the same character: a short, sturdy goggled tinkerer, full body, with brass goggles with glowing teal lenses (#2DD4BF), a leather apron over a copper-coloured coat (#C87941), sturdy boots, a big steel wrench and a bulky copper backpack of gadgets with glowing teal parts. All four face the viewer. From left to right: standing at rest; the same stance breathing in, one pixel higher; walking with the left foot forward; walking with the right foot forward. Same size and same baseline in all four, clear empty space around each. Plain flat solid magenta background, #FF00FF. No magenta, pink or purple on the character. No ground, no shadows, no text, no numbers, no border, no grid lines.
```

### Row 2

```text
Same character, same pixel size, colours and outline as the reference image. One wide image with exactly 4 poses side by side in equal spaces, all side view facing RIGHT, a walk cycle: feet together; front leg stepping forward; legs passing each other; back leg pushing off. Wrench in hand and backpack visible in all four. Same size and same baseline, clear empty space around each. Plain flat solid magenta background, #FF00FF. No magenta, pink or purple on the character. No ground, no shadows, no text, no numbers, no border, no grid lines.
```

### Row 3

```text
Same character, same pixel size, colours and outline as the reference image. One wide image with exactly 4 poses side by side in equal spaces, all side view facing RIGHT, walking only, with no attack and no effects: feet together; front leg stepping forward; legs passing each other; back leg pushing off. Same size and same baseline, clear empty space around each. Plain flat solid magenta background, #FF00FF. No magenta, pink or purple on the character. No ground, no shadows, no text, no numbers, no border, no grid lines.
```

### Row 4

```text
Same character, same pixel size, colours and outline as the reference image. One wide image with exactly 4 poses side by side in equal spaces. From left to right: seen from behind walking away, backpack fully visible; facing right, swinging the big wrench hard in an attack; facing right, a jointed mechanical claw springing out of the backpack over the shoulder and reaching forward to the right, pincers open; hurt, crouched low on one knee with head down. Same character size and same baseline in all four, clear empty space around each, the claw and wrench staying inside their own space. Plain flat solid magenta background, #FF00FF. No magenta, pink or purple on the character. No ground, no shadows, no text, no numbers, no border, no grid lines.
```

## Picking a good one

**Portrait** (drawn in the game at about 44 to 160px):

- Head and shoulders fill most of the frame.
- The goggles are still readable when you shrink the picture to 44 pixels wide.
- The face is clear of the top-left and bottom-right corners (about 30% of each side), where the game puts a star and a check mark.
- No text.

**Sprite sheet** (drawn at about 28 to 60px):

- The backpack and the big wrench show outside the body outline. This is what tells the Artificer apart from the Monk.
- Copper body, with teal on the goggle lenses and backpack in blocks large enough to still show at 28 pixels.
- Thick dark outline, and no magenta anywhere in the figure.
- Each pose stays inside its cell with clear space around it. A wrench or claw that crosses into the next cell gets the image rejected by the cleanup script.
- The same baseline and character size in all sixteen.
- Row 2 and row 3 face right. The game mirrors row 2 to walk left.
- The third pose of row 4 shows the claw. It is also used for the block move.
- Reject melted hands, extra limbs, and a character whose outfit changes between poses.

## Where to put the files

Save the largest version the tool offers, in any folder outside the repo, for example `Downloads/artificer/`:

- `portrait.png`
- `sheet.png`, or `row1.png`, `row2.png`, `row3.png` and `row4.png` if you made rows

Then tell Claude the folder. Claude removes the magenta, lines up the poses, writes the two final files and shows you one approval page before anything is merged. You do not need to crop or resize anything.
