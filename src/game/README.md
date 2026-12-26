# Game

Everything you see and hear. The driving itself is in [`../sim`](../sim).

| File            | What it does                                                           |
| --------------- | ---------------------------------------------------------------------- |
| `main.js`       | Render passes, camera, input, HUD, menus, sound effects, game loop     |
| `shaders.js`    | All GLSL: lighting, facades, mirror road, light beams, post-processing |
| `city.js`       | Districts, neon sign atlas, instancing, procedural city                |
| `cars.js`       | Car bodies built from cross-sections                                   |
| `people.js`     | Pedestrians: body, walk cycle, behaviour                               |
| `cockpit.js`    | Driver's view: cabin, wheel, hands, instruments, map                   |
| `quality.ts` | Automatic quality: when to lower or raise the resolution |
| `soundtrack.js` | Generated music and the player for your own songs                      |
| `rivals.js`     | What each rival looks like                                             |
| `shapes.js`     | Small mesh builder used by the people and the cockpit                  |

## One frame

1. Redraw one face of the cube map that lights and reflects in the cars
2. Draw the city from a mirrored camera, for the wet road
3. Draw the scene, storing each pixel's distance in alpha
4. March light through the fog, then work out ambient occlusion and bounced light
5. Bloom
6. Motion blur, focus, tone curve and colour grade

## Easy things to change

| Change                          | Where                                    |
| ------------------------------- | ---------------------------------------- |
| Rival names and speed           | `RIVAL_SPECS` in `../sim/race.ts`        |
| Rival colours                   | `LOOKS` in `rivals.js`                   |
| Difficulty                      | `LEVEL` in `../sim/race.ts`              |
| District colours, fog and grade | `DIST` in `city.js`                      |
| Tempo and chords                | `sp`, `root` and `ch` in `soundtrack.js` |
