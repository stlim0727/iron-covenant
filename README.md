# Iron Covenant

A browser-first mech combat game built with Three.js. Pilot a heavy assault mech across three battlefields, manage heat, and fight waves of hostile machines. The default view is third person, slightly above and behind the mech; press `V` to switch to cockpit view.

## Run locally

No build step or npm install is needed. Serve the directory over HTTP:

```bash
python3 -m http.server 4173
```

Open `http://localhost:4173`. ES modules do not work from a `file://` URL.

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move | `W A S D` | Left joystick |
| Look / aim | Mouse | Drag on the screen |
| Sprint | `Shift` | Push joystick fully forward |
| Fire / charge | Left mouse button | FIRE button |
| Switch weapon | `1` `2` `3` or `Q` | WEAPON button |
| Reload | `R` | RELOAD button |
| Pause / release pointer | `Esc` | — |
| Toggle camera view | `V` | VIEW button |

## Battlefields

- **Iron Ridge** — rolling highland terrain with rocks, wrecks, and cover.
- **Neon Ruins** — a city block with tower sightlines and street-level cover.
- **The Vault** — a dark subterranean complex with walls, pillars, braziers, and tight ambush routes.

## Weapons

- **AC/20 Autocannon** — fast kinetic slugs, low heat.
- **Gauss Rifle** — hold to charge a hypervelocity penetrator.
- **LRM-15 Missile Pod** — hold the crosshair on a target until LOCK ACQUIRED, then fire a guided, arcing salvo.

Enemies include walking brawlers and hovering attackers. They use cover and can launch surprise ambushes.

## Deploy

The repository is a static site. Pushing to the configured branch publishes it through GitHub Pages.

Three.js is vendored in `vendor/three/` under the MIT license so the game runs without a package manager or CDN.
