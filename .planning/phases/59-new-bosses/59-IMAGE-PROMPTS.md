# Phase 59 image prompts

**Status:** draft, 2026-12-25. Covers D-16 to D-20. The user generates and picks the images; all four need approval before merge.

| Image | Final file | Final size |
|---|---|---|
| Heisenbug | `client/public/images/bosses/heisenbug.png` | 1024x1024, transparent |
| Meeting Lich | `client/public/images/bosses/meeting-lich.png` | 1024x1024, transparent |
| Broken test lab | `client/public/images/lairs/test-lab-lair.png` | 1408x768 |
| Crypt boardroom | `client/public/images/lairs/boardroom-lair.png` | 1408x768 |

Upload `bug-hydra.png` and `technical-debt-golem.png` as style references for the bosses, and `clocktower-lair.png` for the lairs, if the tool accepts references.

## 1. Heisenbug

```text
Detailed 16-bit pixel art boss sprite for a fantasy RPG. A huge creature that is half moth, half armored beetle, facing the viewer with its wings spread wide and symmetrical. Pale silver and ivory shell, dusty grey wings with large eye markings, feathery antennae, six jointed legs, glowing cyan eyes. Small square indicator lights are set into the shell plates, some red and some green. The outer third of its left wing is breaking apart into loose square pixels. Two faint, offset cyan copies of its outline trail behind it. The head and body are solid, complete and sharp. Thick dark outlines, crisp visible pixels, rich shading, high detail. Full body, centered, with empty space on all sides. Plain solid magenta background, #FF00FF. No ground, no shadow on the background, no scenery, no text, no letters, no border.
```

## 2. Meeting Lich

```text
Detailed 16-bit pixel art boss sprite for a fantasy RPG. A towering skeletal lich who was once a company executive, facing the viewer and floating slightly. He wears a tattered navy pinstripe business suit with a frayed burgundy tie, the lower half of the suit fading into ragged cloth strips. A tarnished gold crown sits on his skull, with a modern call-center headset worn over it and the microphone at his jaw. Cold pale blue light glows in his eye sockets and ribs. His right hand holds a tall dark wooden staff topped with a large judge's gavel. His left hand is raised, palm out, calling for silence. Five small calendar pages float around him, showing plain grids of colored blocks. Thick dark outlines, crisp visible pixels, rich shading, high detail. Full body, centered, with empty space on all sides. Plain solid magenta background, #FF00FF. No ground, no shadow on the background, no scenery, no text, no letters, no border.
```

## 3. Heisenbug's lair: the broken test lab

```text
Detailed 16-bit pixel art background for a fantasy RPG boss arena, wide landscape, 16:9. An abandoned software testing laboratory at night, seen straight on from eye level. Rows of old computer racks and dark monitors line the left and right walls, with loose cables hanging from the ceiling and small red and green indicator lights. Parts of the walls have not finished loading: some sections are flat grey checkerboard squares, and others are bare blue wireframe lines over black. An empty tiled floor fills the lower third. The center of the back wall is dark, plain and uncluttered. Muted slate blue and charcoal palette with small cyan, red and green lights. Crisp visible pixels, rich shading, moody lighting. The room is empty. No people, no creatures, no text, no letters, no interface, no border.
```

## 4. Meeting Lich's lair: the crypt boardroom

```text
Detailed 16-bit pixel art background for a fantasy RPG boss arena, wide landscape, 16:9. An ancient stone crypt used as a corporate boardroom, seen straight on from the near end of a very long dark wooden conference table. The table runs down the center and shrinks away into darkness at the far end. Cobwebbed high-backed leather office chairs line both sides, all empty. Stone coffins stand upright in alcoves along the left and right walls, between columns with pale blue torches. Old paper cups, stacks of dusty folders and a conference phone sit on the near end of the table. The center of the back wall is dark, plain and uncluttered. Cold grey stone, dark mahogany and pale blue light, with small touches of tarnished gold. Crisp visible pixels, rich shading, moody lighting. The room is empty. No people, no skeletons, no creatures, no text, no letters, no interface, no border.
```

## Picking a good one

- **Bosses:** still recognizable when shrunk to 200 pixels wide. Nothing is cut off at the edges. Extra limbs, melted details and gibberish text are rejected.
- **Heisenbug:** the body must be solid. The game adds the glitch and fade itself, so an image that is already mostly broken would be hard to see.
- **Lairs:** the boss stands in the middle, so the center must be dark and calm. Phones in portrait show only roughly the middle third, so nothing important can sit only at the sides.
- **Both lairs:** no creature in the scene, since the boss is drawn on top.

Save the largest version the tool offers. Claude removes the magenta, cleans the edges and resizes.
