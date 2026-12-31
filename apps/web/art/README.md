# The 3D pictures

The 3D models are in `src/components/scene/models.js`, made with [three.js](https://threejs.org); nothing in them is
bought or copied. The app draws them moving. `public/art/*.webp` are still pictures of the same models, for devices
without a graphics chip, for people who turned motion off, and for the moment before the 3D part has loaded.

To change one, or add one:

1. Edit `models.js` (one function per model). The look is liquid metal under neon lights: `M` gives the material, the
   lights are in `engine.js`.
2. In this folder, outside the workspace's own install: `npm install --ignore-workspace`. `node land.mjs 2600 land.json`
   makes the dots of the globe again.
3. `npm run bundle && node render.mjs [name,name]`.
4. A new name also goes into `ArtName` in `src/lib/sections.ts`.

`src/components/art/land.json` (the turning globe) comes from the same script with fewer points. Land outlines are
from Natural Earth (public domain) through `world-atlas`.

The pictures of the Help guides are screenshots of the demo workspace: `node e2e/help-shots.mjs`.

## The logo

The S of Samp360 is a globe that turns, and `amp360` comes out of it. Its shapes and colours are in
`src/components/shell/logo-shapes.ts`; `logo.tsx` moves them (`Logo` is the whole name, `LogoMark` the globe alone) with
CSS in `globals.css`, and `logo()` in `models.js` is the same globe in 3D. After a change to the shapes run
`node art/icons.mjs` in `apps/web`: that makes the browser tab icon and the home screen icons, which the e-mails to
staff show too. Then make the pictures `logo`, `hub` and `connect` again.
