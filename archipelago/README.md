# Queen's Domain for Archipelago

`queens_domain/` is the world. Build the `.apworld` by zipping the folder (the zip must contain the
`queens_domain/` folder itself):

```
node randomizer/export-world.mjs && node randomizer/export-ap.mjs
cd archipelago && zip -r queens_domain.apworld queens_domain -x "*/__pycache__/*"
```

Put `queens_domain.apworld` into Archipelago's `custom_worlds` folder. The launcher then lists the
**Queen's Domain Client**.

## How it plays

- The game mod writes a line to `pickups.jsonl` for every location collected. The client matches it to the
  location (same keys the overlay uses) and sends it to the server.
- On connect the client scouts this slot's locations and writes `seed.json`, so the mod knows what each local
  pickup should hold (another player's item leaves the pickup as is; collecting it still sends the check).
- Received items are written to `inbox.jsonl`, numbered; the mod hands each out once per save.
- The goal is sent when the goal's requirement is met by received items and the events seen in the log.

## Options

`goal` (ending_1–4), `flight` (vanilla/anywhere), `long_quests`, `shop`, `masteries`, `hard_fights`,
`optional_areas`, plus Archipelago's common options
(`start_inventory`, `exclude_locations`, `priority_locations`, `progression_balancing`, `death_link` …).
