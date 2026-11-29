# Iron Covenant

A browser-first mech combat game built with Three.js. Pilot a heavy assault mech across four battlefields, manage heat, and fight waves of hostile machines. The default battlefield is **Seoul Urban Zone**, a downtown city-fight built from Terrarium elevation tiles and procedurally placed buildings that provide real movement collision and line-of-sight cover. The default view is third person, slightly above and behind the mech; press `V` to switch to cockpit view.

## Run locally

No build step or npm install is needed. Serve the directory over HTTP:

```bash
python3 -m http.server 4173
```

Open `http://localhost:4173`. ES modules do not work from a `file://` URL.

The game starts in an **auto demo**: an AI pilot controls your mech while hostile
mechs patrol, take cover, and engage with limited awareness (they only react to
targets in front of them and within sight). Move, aim, or fire to take manual
control. The small `LOBBY` button in the top bar reopens the battlefield menu.

For fast AI prototyping, open `?headless=1`. This skips 3D rendering and exposes
`window.__mech.step(seconds, step)` in the console to fast-forward combat without
waiting for real time. `?demo=0` starts at the lobby instead of the demo.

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

- **Seoul Urban Zone** — central Seoul anchored at City Hall (37.5665, 126.978). Terrarium DEM tiles stream from the public AWS elevation bucket and re-reference heights to the City Hall datum. While tiles load or if they are unavailable, a procedural Seoul-height fallback keeps the game playable. Buildings follow Flight3d's terrain-planned district logic: sites are sampled for slope and grade, streets are laid out on the largest connected grid, and instanced facade-atlas towers are registered as cover obstacles for movement, weapon fire, and enemy line of sight.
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
