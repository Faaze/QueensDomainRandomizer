# Magic Rot (Rotting Cavern water)

Decoded 2026-11-29 from the game files with `tools/kismet.py` (MagicPoisonDebuffLogic, FS_PlayerChar,
PlayerStatsAndUtils) and the PlayerBalance values.

- **What counts as rot water:** any surface whose actor carries the `MagicRot` tag (SwampWater_BP). Every frame the
  game traces down through your capsule, from the top of your head to your feet. You only build rot while your
  feet are below the surface, so time in the air while jumping or dashing doesn't count.
- **Build-up:** +0.10 per second while standing in it (MagicPoisonSurfaceRate), multiplied by:
  - (1 − magic rot resistance). Resistance is the sum of MagicPoisonResistance on your accessories (Jasper Tear
    Charm 0.25, Orbewa Holy Amulet 0.10) plus 0.01 per Fish meal eaten (0.02 × 0.5; ignored while a NoFood item is
    equipped), capped at 100%.
  - × 0.5 while the Orda Bud's effect is up (MagicRotResistAmount; it lasts 120 s).
- **Trigger:** the effect starts when build-up reaches 1.0 (MagicPoisonTriggerAmount). With no resistance that's
  **10 seconds** in the water. It doesn't have to be continuous: the meter only drains after you've been out for
  more than 0.5 s.
- **Drain:** −0.05 per second once you've been out of the water for over 0.5 s (MagicPoisonDegenBaseRate). That's
  half the build-up speed, so you need twice as long out as you spent in.
- **Damage:** while active, a tick every 0.5 s for **2% of max HP** (MagicPoisonHP%PerTick), which is 4% per second.
  It stays active until the meter drains all the way to 0.
  - Triggering at exactly 1.0 and leaving straight away means about 20 s of ticks, roughly **80% of max HP**.
  - The meter has no cap, so each extra second in the water adds about 2 s of ticks, another ~8% of max HP.
  - Because the damage is a percentage of max HP, Roasted Poultry and other HP upgrades don't shorten it. Healing
    items just outpace it.
- The HUD's restore-from-save estimate uses MagicPoisonDegenResRate 0.06, so it can differ slightly from the
  real 0.05 drain.
- The MagicPoisonDegenMultiplier accessory tag (Orbewa Holy Amulet 0.5, Jasper Tear Charm 1.0) isn't read
  anywhere in this logic, so it may be unused or only used elsewhere.
