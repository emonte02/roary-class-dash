# Roary’s Class Dash

[Play Roary’s Class Dash](https://emonte02.github.io/roary-class-dash/)

Drive the FIU shuttle, pick up students in colored rings and follow the arrow to the green drop-off. The 90-second clock starts on your first input. Deliver riders on time to earn points and extra time.

## Run locally

Use Node 24 and npm. Run `npm ci` followed by `npm run dev`, then open http://127.0.0.1:5218/. Play starts a shift directly. Use WASD or the arrow keys to drive, C to change cameras and Escape to pause. On touch screens, hold Gas or Brake and drag to turn.

## Test and build

- `npm test` checks ride rotation, drop-offs, audio coverage, navigation and collisions.
- `npm run test:mobile` checks each drop-off against the full campus geometry in Chrome, then tests a touch session including pickup, voice loading, the map and restart.
- `npm run build` creates a static site in `dist/`. Serve the entire directory over HTTP.

## Loading

`src/loading.js` shows the progress and facts about FIU. Each fact names its source. `src/prepare.js` draws each object once behind this screen, so that no shape or shader has to load during a drive. Add new game objects to the `extras` in `src/game.js`, or their first appearance can stop a frame. If most frames come late, the game uses fewer pixels. The campus frees its shapes after the load, so a lost graphics context needs a new load.

## Collisions

Only buildings, garages, lakes and walls longer than 6 m and higher than 2.2 m stop the shuttle. `src/props.js` finds all other objects in the campus scene when the game loads. The shuttle throws trees, lamps, signs, benches, posts and fences high into the air. `src/fling.js` calculates the flight: the object passes over the roof, turns backward, bounces and then lies still. A hit costs a little speed, but no points. The shuttle rolls over curbs, steps, hedges and low walls. A pillar or a letter at the front of a building stays in its place, but does not stop the shuttle. Each knocked object stands again when the shuttle is 130 m away or when a new game starts.

The shuttle has the size of a real golf cart with three rows: 4.2 m long, 1.4 m wide and 1.9 m high. `src/shuttle-art.js` sets this size. If you change it, change the outline in `src/shuttle.js` and the contact sizes in `src/shuttle-impact.js` too.

`src/view.js` keeps the shuttle in view. It makes a coarse map of the walls and ceilings during the load. The camera goes lower, and then closer, until no building hides the shuttle. Trees between the camera and the shuttle become transparent.

## Campus dependency

`package.json` pins @fiu/virtual-campus to a specific [Virtual FIU](https://github.com/emonte02/virtual-fiu) commit. The lockfile records the package version and checksum. No sibling checkout or registry login is needed. The package owns the 3D scene, walking index, terrain, road data and map layer. The game enables parked vehicles for collision gameplay and owns the cart, passengers, traffic, 45 destinations, recordings, scoring, HUD and controls. Rendered objects add terrain relief once to the local simulation height. The campus guide loads its reference images from `public/photos/`.

The [Virtual FIU publishing hooks](https://github.com/emonte02/virtual-fiu#releases) request a sync after a push changes the campus archive. There is no polling. To retry or sync a push made without the hooks, run `gh workflow run pages.yml --ref main -f sync_campus=true` from this repo.

Sync skips unchanged packages, verifies the archive checksum and runs the unit and mobile tests. A separate job commits only the tested manifest and lockfile to `main` before Pages deploys the tested build. If the tests fail, the previous pin and deployment stay in place. For local testing, run `node scripts/sync-campus.mjs`, `npm ci`, `npm test` and `npm run test:mobile`.

The initial game code and media were extracted from the local Roary Parking Dash checkout based on 0fb50df, including its revised Class Dash drop-offs and approach tests. The standalone project has its own Git history and browser storage.

## Deployment

Pushes to `main` run the tests and build the game with Node 24. GitHub Actions publishes only `dist/` to GitHub Pages after the build succeeds.
