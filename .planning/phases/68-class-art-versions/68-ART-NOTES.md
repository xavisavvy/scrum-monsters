# Phase 68 art notes

Written 2027-01-01, while the Phase 60 Artificer was being drawn. What worked, so the other classes can be made the same way.

- **Tool:** the local ComfyUI (`F:/ComfyUI/resources/ComfyUI`, Python in `F:/ComfyUI Files/.venv`), started on its own port with its own output folder.
- **Models:** `qwen_image_edit_2509_fp8_e4m3fn`, LoRA `Qwen-Image-Edit-2509-Lightning-8steps-V1.0-bf16`, text encoder `qwen_2.5_vl_7b_fp8_scaled`, `qwen_image_vae`.
- **Settings:** 8 steps, CFG 1, euler, simple, shift 3. Portraits 1024px, sprites 768px. 1 to 3 minutes an image with a game running.
- **Edit, don't describe:** "Turn this barbarian into..." with one existing class as the only reference keeps the game's style. Asking for a new character "in the style of" two references did not.
- **White background.** A magenta one turned the whole picture neon pink. Cut the white out from the edges afterwards.
- **Order:** portrait, then a base sprite from a Monk cell plus the portrait, then every pose as an edit of the base sprite.

## Candidates

Masculine Artificer: reference `warrior.png` on white, seeds 11 (calm) and 12 (grin). Not picked yet. Prompt:

```text
Turn this barbarian into a tinkerer inventor. Keep the same pixel art style, pixel size, muted earthy colours, thick dark outline, pose and framing.
He now wears large round brass goggles over his eyes with bright glowing teal lenses. Remove the war paint, headband and fur. He has short messy brown hair and a short brown beard, and a confident friendly smile. He wears a copper-brown coat with long sleeves and a worn leather apron with thick straps. Replace the axe behind his shoulder with a big grey steel wrench. Behind his other shoulder is a bulky copper backpack machine with pipes and a round glowing teal gauge.
Plain solid white background.
```
