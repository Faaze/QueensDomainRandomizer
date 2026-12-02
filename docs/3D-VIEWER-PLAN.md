# QD 3D map viewer: plan

**Goal.** A browser 3D map of each area with:
- collectible pins;
- your live position and facing;
- your recorded paths;
- stop status (done, blocked, later reachable).

Level 1 builds it from data we already have (walkable floors). Level 2 later adds simplified real walls from the game files. The format is designed now so Level 2 is just extra files per area, with no viewer rewrite.

## Decisions

| Topic | Choice | Why |
|---|---|---|
| Renderer | three.js, vendored into the repo (no CDN) | Mature, handles glTF, picking and clipping planes; works offline |
| Hosting | Static page served by the existing C# app on `http://localhost:47800` (`HttpListener`, no packages) | One app runs the overlay, the viewer and later the tracker. Viewable on a second monitor or a phone on the LAN |
| Geometry format | glTF binary (`.glb`) per area per layer | Level 2 meshes come out of the export tools as glTF anyway. Compresses well, and three.js loads it natively |
| Coordinates | Unreal cm → metres; (X, Y, Z) → three.js (X, Z, Y) | Swapping Y/Z converts Unreal's left-handed Z-up to three.js's right-handed Y-up with no mirroring |
| Live data | Viewer polls `/live` (served from `live.json`) 10×/s; `/state` for statuses | Same files the overlay already reads; no new mod work |

## Data layout

```
world/
  index.json                 areas: key, name, bounds (min/max xyz), height bands, layers available
  <area>/floor.glb           Level 1: walkable floor tiles + "risers" (vertical faces where neighbouring floors differ by > 0.5 m)
  <area>/walls.glb           Level 2 (later): simplified collision/LOD geometry
  <area>/props.glb           Level 2 (optional): larger props, lower priority
route.json                   already exists: stops, labels, dishes, how-to notes
```

`index.json` lists which layers each area has. The viewer loads whatever is there, so Level 2 can arrive one area at a time.

## Level 1 milestones

1. **World export (`tools/build-world.mjs`), ~2 h.**
   - Same loading as `build-route.mjs`: atlas + nav raster.
   - Assign floor cells to areas using each area's bounds plus a height window from its collectibles.
   - Build the floor mesh: one quad per cell at its height, merged; vertex colour by height band (same palette as the 2D maps).
   - Build risers: a vertical quad on any cell edge where the neighbour is missing or more than 0.5 m lower. These read as ledges and drops, and are the "fake walls" of Level 1.
   - Write `.glb` per area (small hand-written glTF writer, no dependencies) and `index.json`.
   - The nav data is ~120k cells in total, so meshes stay small.
2. **Viewer skeleton (`viewer/index.html`, `viewer/app.js`), ~3 h.**
   - Area picker, orbit camera, floor layer, pins coloured by type.
   - Hover tooltip and click panel with the same text as the doc maps (label, dish, special step, how-to).
   - Stop numbers as screen-space labels; the route drawn as a line between stops.
3. **Live player, ~2 h.**
   - Player marker and facing cone from `/live`; area auto-follows (same rule as the overlay).
   - Camera modes: free orbit / follow (top-down chase) / first-person-ish peek.
   - **Height cut-away:** a clipping plane about 3 m above your feet, toggleable and adjustable. This fixes stacked floors (Ventilation Shaft, Ancient World).
4. **Progress and history, ~2 h.**
   - Pin colours from `state.json`: done, blocked (with note), skipped, pending, needs-more-dashes.
   - Your path from `trace.csv` as a fading line, and notes from `events.jsonl` as flags.
5. **Polish, ~2 h.**
   - Distance fade for labels; level/height filter slider.
   - Screenshot button; works on phone (touch orbit).

Level 1 total: about 1.5 days of work. Milestones 1–2 can be done before any in-game testing. Milestones 3–4 need the live mod working.

## Level 2: simplified real walls (later)

**Approach: export collision shapes, not render meshes.** The game's simple collision (boxes, convex hulls) is already the "decimated wall model" we want. It's small, it matches what the player actually walks into, and it avoids shipping the game's art. Where a mesh has no simple collision, fall back to its lowest LOD, then decimate.

**Pipeline (C#, `tools/WorldExport`, using CUE4Parse, the library behind FModel):**
1. **Open the paks.** We may need the AES key; check for an existing published key, else find it in the exe.
2. **List the levels.** Enumerate `.umap` levels and sublevels per area; the atlas region names should map to map names.
3. **Collect geometry.** For each `StaticMeshActor` / instanced static mesh component, take the mesh's collision shapes (or its lowest LOD) and apply the world transform.
4. **Filter.** Drop tiny objects (bounds < 0.5 m) and anything outside the area bounds. Merge by category: walls / floors / props.
5. **Simplify and write.** Run `gltfpack -si 0.2` (meshoptimizer) for extra simplification and compression, then write `<area>/walls.glb`.
6. **Landscapes,** if any: sample the heightfield into a coarse grid mesh.

**Level 2 milestones:**
- **M6, test session:** open the paks and list one area's levels and actor counts.
- **M7:** export one area's walls.
- **M8:** all areas, plus the viewer's walls toggle and transparency (x-ray) mode.

Same pak access also helps the randomizer: item definitions, data tables and pickup contents, read offline.

## Risks and open questions

- **Coarse floors.** Nav raster cells are ~2 m, so Level 1 floors look blocky. That's fine for navigation, and Level 2 fixes the looks.
- **Area overlap.** Some areas share borders or overlap vertically (Ancient World / Ventilation Shaft). Use height windows, and allow showing neighbours greyed out.
- **Node loading.** If the site's nav module can't be imported in Node, run the exporter in the browser console as with `build-route.mjs`. It would then download a zip of `.glb` files.
- **Sharing.** Level 1 data is derived only (positions and floor heights), so it's fine to publish. Level 2 collision shapes are also derived, but for a public tracker check community norms and keep textures and render meshes out.
- **Unverified so far:**
  - coordinates match between the game and the atlas (QDRouteLink tests this);
  - pak encryption and Unreal version, to be checked in the M6 test session.
