# Roary’s Class Dash

[Play Roary’s Class Dash](https://emonte02.github.io/roary-class-dash/)

Drive the FIU shuttle, pick up students in colored rings and follow the arrow to the green drop-off. The 90-second clock starts on your first input. Deliver riders on time to earn points and extra time.

## Run locally

Use Node 24 and npm. Run `npm ci` followed by `npm run dev`, then open http://127.0.0.1:5218/. Play starts a shift directly. Use WASD or the arrow keys to drive, C to change cameras and Escape to pause. On touch screens, hold Gas or Brake and drag to turn.

## Test and build

- `npm test` checks ride rotation, drop-offs, audio coverage, navigation and collisions.
- `npm run test:mobile` builds the game and tests a touch session in installed Chrome, including pickup, voice loading, the map and restart.
- `npm run build` creates a static site in `dist/`. Serve the entire directory over HTTP.

## Campus dependency

The local archive in `vendor/` pins @fiu/virtual-campus 0.3.0. No sibling checkout or registry login is needed. The package owns the 3D scene, walking index, terrain, road data and map layer. The game owns the cart, passengers, traffic, 45 destinations, recordings, scoring, HUD and controls. Rendered objects add terrain relief once to the local simulation height. The campus guide loads its reference images from `public/photos/`.

To upgrade, run `npm pack` in a new version of Virtual FIU, place the release archive in `vendor/`, then run `npm install ./vendor/<archive>.tgz`. Run both test suites and commit the new archive and lockfile together with the manifest.

The initial game code and media were extracted from the local Roary Parking Dash checkout based on 0fb50df, including its revised Class Dash drop-offs and approach tests. The standalone project has its own Git history and browser storage.

## Deployment

Pushes to `main` run the tests and build the game with Node 24. GitHub Actions publishes only `dist/` to GitHub Pages after the build succeeds.
