# Movement tech: what's known, how to do it, and how logic treats it

Logic tiers (proposal; the player decides the final tier after testing):
- **Default**: needs nothing but items. Randomizer logic (`logicRequires`) uses only this.
- **Tech (optional items)**: uses optional/purchasable movement items (Cestus, Pandora lunge). The overlay
  routes with it (`requires` = default | tech alternatives) but it never gates on its own.
- **Glitch**: weapon-swap cancels, out-of-bounds, animation cancels. Not used for routing; AP option later.

| Tech | How (from guides/players) | Proposed tier | Model in reach.mjs |
|---|---|---|---|
| Wind Dash | Works without Endu equipped; flies where you aim; one per Wind Gem; recharges slowly; drains Power Meter | Default | DASH_GAP 970 cm per dash |
| Dash height hold | Pause briefly after each dash: the next dash lifts you back to the starting height | Default | dashes don't lose height |
| Drop then jump/dash | Start from higher ground: extra fall time = extra horizontal reach | Default | AIR_SPEED·(fall time gained), optimistic |
| Sprint jump | Hold sprint while jumping (needed for the jump chain to the 2nd Wind Gem shrine) | Default | JUMP_GAP 400 (uncalibrated) |
| Cestus uppercut | Jump, then right-click at the apex: about one more jump of height; can start a dash sequence higher | Tech | JUMP_UP 300, JUMP_H 300 |
| Pandora lunge jump | Right-click lunge, press jump as the blade starts to pull back (~0.28 s); carries the lunge's momentum; no height gain; not repeatable forever | Tech | JUMP_GAP 700 (guess) |
| Cestus + Pandora + dashes | Uppercut for height, dash across, finish with Pandora lunges (used for skulls and the merchant island) | Tech | combo kit |
| Double uppercut | Equip Cestus + Black Diamond Claw: two uppercuts per jump | Tech? (needs Claw source) | not modelled |
| Uppercut swap-cancel | Uppercut as you land, uppercut again, open inventory right after and swap to the other uppercut weapon to cancel into a 3rd | Glitch | not modelled |
| Dash + jump spam on a ledge | Very fast sword dash; can go out of bounds | Glitch | not modelled |
| Fast-travel walk-out | Run out during the fast-travel animation, dash + jump to drop into Petrified Garden | Glitch | not modelled |
| Zerkhander dash | Secret weapon with fast-resetting long dash attack | Tech (late) | not modelled |

Unknowns to test (safe on any file):
1. Plain sprint-jump gap: longest gap cleared with no dash (sets JUMP_GAP).
2. One dash on flat ground: distance (sets DASH_GAP).
3. Cestus: height of jump+uppercut vs plain jump (stand next to a wall/crate of known height); can you uppercut twice in one jump with only the Cestus?
4. Does landing, the uppercut, or hitting an enemy refill Wind Dashes mid-air? (guides don't say)
5. Pandora: lunge-jump distance vs plain jump on flat ground; how many lunges per airborne sequence.
6. Do dashes keep altitude if you DON'T pause between them?
Read-only probe with the real engine numbers: data/probe/cmd_movement_params.lua.txt (throwaway file only).

## Measured (throwaway file, 2026-11-26; position log at 5 samples/s)
| Move | Measured | Model now |
|---|---|---|
| Walk / run speed | 4.0 / 6.0 m/s (run = hold/toggle Run; controller: stick click) | AIR_SPEED 600 |
| Plain jump apex | 1.1-1.2 m (engine JumpZVelocity 480, gravity 1.0 -> 1.18 m) | JUMP_H 120, JUMP_UP 150 |
| Jump distance, flat | walking 4.0 m, running 6.0 m | JUMP_GAP 600 |
| Wind Dash | 5.2 m on the ground; 6.2 m in the air, height held, + ~1.5-2.5 m momentum carry; 5 back-to-back = 26 m | DASH_GAP 750 |
| Dash chain with pauses | height held through the whole chain | dashes don't lose height |
| Drop then dash | dash 6.2 m level, then ~5.4 m carry while falling 3.5 m | drop bonus (AIR_SPEED x extra fall time) |
| Cestus jump + uppercut | apex ~3.0 m; once per jump | Cestus: JUMP_UP 300, JUMP_H 300, JUMP_GAP 780 |
| Dash refill mid-air | none (landing/uppercut/hits don't refill) | - |
| Pandora lunge-jump | ~9.5-10 m vs 6 m running jump; tight timing | GLITCH tier (not in routing/logic) |
Wind Dash = Endu's special attack (aim where you want to go). Engine: Pandora lunge 15 m/s.
| Walk-off jump + dash + uppercut | 21.4 m horizontal over a 6.4 m drop, walking (model with 750: ~19 m; conservative) | check |
