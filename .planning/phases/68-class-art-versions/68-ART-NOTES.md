# Phase 68 art notes

Written 2027-01-01, while the Phase 60 Artificer was being drawn. What worked, so the other classes can be made the same way.

- **Tool:** the local ComfyUI (`F:/ComfyUI/resources/ComfyUI`, Python in `F:/ComfyUI Files/.venv`), started on its own port with its own output folder.
- **Models:** `qwen_image_edit_2509_fp8_e4m3fn`, LoRA `Qwen-Image-Edit-2509-Lightning-8steps-V1.0-bf16`, text encoder `qwen_2.5_vl_7b_fp8_scaled`, `qwen_image_vae`.
- **Settings:** 8 steps, CFG 1, euler, simple, shift 3. Portraits 1024px, sprites 768px. 1 to 3 minutes an image with a game running.
- **Edit, don't describe:** "Turn this barbarian into..." with one existing class as the only reference keeps the game's style. Asking for a new character "in the style of" two references did not.
- **White background.** A magenta one turned the whole picture neon pink. Cut the white out from the edges afterwards.
- **Order:** portrait, then a base sprite from a Monk cell plus the portrait, then every pose as an edit of the base sprite.

## How the Artificer was made, step by step

User, 2027-01-01: "note what we did for artificier I plan to update all the classes similarly". The scripts and the prompts that were used are in `artificer-kit/`. They were written for one class: reuse the steps, and expect to edit `assemble.py`.

1. **Set up.** Make an art folder outside the repo, put the kit in its `tools/`, and start ComfyUI with `serve.sh <art dir>`. `gen.py` needs only Python; `cut.py` and `assemble.py` also need Pillow, numpy and scipy.
2. **References.** Put the class's current portrait on white in `input/`, and cut its sheet into 16 cells on white.
3. **Portrait.** Edit one existing portrait (`portrait-feminine.txt` on the Monk, `portrait-masculine.txt` on the Warrior), 2 seeds each. **The user picks one before any sprite is made.** Theirs was seed 11, the messy bun.
4. **Base sprite.** `base.txt` with a front Monk cell as image 1 and the chosen portrait as image 2, 3 seeds. Seed 21 was used. **Show it to the user.**
5. **Side view.** `side.txt` on the base sprite (seed 32).
6. **Poses.** Each is an edit of the base sprite, or of the side view for side poses. Seeds used: front step 31, strides 41, back 42, attack 41, cast 42, down 31.
7. **Cut and assemble.** `cut.py` turns the white into transparency and lists enclosed white areas; `assemble.py` has the ones to remove by hand (`DROP`), matches colours to the base sprite and builds `sheet-in.png`.
8. **Clean up.** `python -I scripts/art/prepare_class_art.py --kind portrait` and `--kind sheet`. It must accept 16 of 16 cells.
9. **Approval page.** `npx tsx scripts/art/class-approval-sheet.ts --portrait ... --sheet ... --out ...`. Record the user's words in the phase's APPROVALS file before the files go into `client/public/images/`.
10. **Look at it in the running game:** walking right, left and up, attack, cast, down, the Simple table block, the avatar screen at phone and desktop size.

## The 16 cells

| Row | Column 0 | Column 1 | Column 2 | Column 3 |
|-----|----------|----------|----------|----------|
| 0 | idle | idle, one art pixel taller | front step | other front step |
| 1, walk left | standing side | stride | standing side | stride |
| 2, not used for walking | the same four as row 1 | | | |
| 3 | back view, also walking up | attack | cast | down |

Draw every side pose **facing right, in both rows**. Since 2027-01-01 the game walks left and right on row 1, mirrored as needed, because row 2 was unusable on the older sheets. Some Simple table blocks still use cells of row 2.

## What went wrong, so it isn't repeated

| Problem | What worked |
|---------|-------------|
| A magenta background tinted the whole picture pink | White background, cut out from the edges |
| A new character "in the style of" references lost the style | Edit one existing picture |
| Matching all colours at once bleached the skin | Match skin and clothing separately |
| In-between walk steps came out as kicks or strides | Use the standing side pose between two strides |
| The second front step kept coming out as the first | Mirror only the legs of the first |
| Big props (wrench, pack, claw) make the body smaller, because all 16 cells share one scale | Keep props close to the body, above all in the cast pose |
| The cast pose drew an arm that the game draws as well, so the Simple table showed two claws | Check the class's block effect first; the block can use another cell |

## Code to check for every redrawn class

- `client/src/hooks/useSpriteAnimation.ts`, `LEFT_ROW_FACES_LEFT`: the old Bard, Rogue and Wizard sheets face left in row 1. Take a class out of the list when its new sheet faces right, and take the Oathbreaker and the Monk out of `FIRST_SIDE_FRAME`.
- `client/src/components/game/simple/table/classMoves.ts`: `cell` and `faces` of the block move point into the old sheets. Check each one, and its test.
- The old sheets don't all follow the table above. Row 2 of all ten mixes back views, front views and attack poses, so most classes looked like they walked backwards (the user: "most of them walk backwards atm"). The code works around it; new sheets should still draw it properly. In row 1, the Warrior's and Monk's first frame is partly turned away, and the Oathbreaker's first two frames face the other way. In row 0 the Warrior's walk-down frames are side views.

## To decide when Phase 68 is discussed

- "All the classes similarly": do the ten existing characters get new art in both versions, or do they keep the current art as one of the two?
- Walking up has one frame, so everyone glides. Legs that move need more cells than 4 x 4 holds, or a small bob in code. Cheapest to decide before the sheets are drawn.

## Candidates

Masculine Artificer: reference `warrior.png` on white, seeds 11 (calm) and 12 (grin). Not picked yet. Prompt:

```text
Turn this barbarian into a tinkerer inventor. Keep the same pixel art style, pixel size, muted earthy colours, thick dark outline, pose and framing.
He now wears large round brass goggles over his eyes with bright glowing teal lenses. Remove the war paint, headband and fur. He has short messy brown hair and a short brown beard, and a confident friendly smile. He wears a copper-brown coat with long sleeves and a worn leather apron with thick straps. Replace the axe behind his shoulder with a big grey steel wrench. Behind his other shoulder is a bulky copper backpack machine with pipes and a round glowing teal gauge.
Plain solid white background.
```
