# Hosted Gallery set list

`catalog.json` is the list of FC 27 Gallery sets the extension uses. The extension checks it on start and every 6 hours. If it can't be reached, the extension uses the last copy it saved, then the list built into `src/catalog.js`.

A weekly scheduled task compares this file with the public set list (FUT.GG, FUTBIN) and commits any changes here.

## Format

```json
{
  "version": 1,
  "updated": "2026-12-11",
  "sets": [
    { "id": 30, "cat": "Premier League / Barclays WSL", "name": "Arsenal", "size": 20,
      "req": "c1", "grades": [10, 110000, 700000, 1300000, 2500000], "sTokens": 100, "menOrWomen": true }
  ],
  "tags": null
}
```

| Field | Meaning |
|---|---|
| `id` | EA's set id when known (sets from the original list). New sets can use any unique string, e.g. `"new-winter-wildcards"`. |
| `cat` | Category name, as in the game. |
| `size` | Number of cards the set needs. |
| `grades` | Score thresholds for D, C, B, A, S. |
| `sTokens` | Gallery Tokens an S grade pays (0 if unknown). |
| `menOrWomen` | `true` when the set accepts the club's men's *and* women's teams. |
| `tags` | `null` uses the built-in tag rules. A list in FUTNEXT's tag format overrides them. |

`req`, the requirement. Use the **name** forms for new sets, and the extension looks up the ids from EA's own data:

| `req` | Meaning |
|---|---|
| `club:Arsenal` | Players from that club, matched by its in-game name. |
| `league:Premier League` | Players from that league. |
| `rarity:Winter Wildcards` | Cards whose in-game rarity name contains this text (e.g. every "POTM …" rarity for `rarity:POTM`). |
| `holo` | Holographic cards. |
| `any` | Any card. |
| `c<id>` / `l<id>` / `r<id>,r<id>` | The same by EA id (used by the original 256 sets). |

Sets are matched by `id`, so keep existing ids unchanged when editing a set. Regenerate this file from the built-in list with `node tools/export-catalog.js`.
