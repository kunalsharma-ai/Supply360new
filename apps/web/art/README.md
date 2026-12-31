# The 3D pictures

`public/art/*.webp` were modelled and rendered for Supply360 with [three.js](https://threejs.org); nothing in them is
bought or copied. They ship as pictures, so the app itself does not carry a 3D library.

To change one, or add one:

1. Edit `scenes.js` (one function per picture).
2. In this folder, outside the workspace's own install: `npm install --ignore-workspace`, then
   `node land.mjs 2600 land.json` for the dots of the globe, and put `helvetiker_bold.typeface.json` from
   `three@0.160.0` (`examples/fonts/`) beside it: later versions no longer ship fonts.
3. `npm run bundle && node render.mjs [name,name]`.
4. A new name also goes into `ArtName` in `src/lib/sections.ts`.

`src/components/art/land.json` (the turning globe) comes from the same script with fewer points. Land outlines are
from Natural Earth (public domain) through `world-atlas`.

The pictures of the Help guides are screenshots of the demo workspace: `node e2e/help-shots.mjs`.

## The logo

The moving logo is `LogoMark` in `src/components/shell/logo.tsx` with its CSS in `globals.css`. `src/app/icon.svg` is
the same drawing at rest for the browser tab. After a change to it run `node art/icons.mjs` in `apps/web`: that makes
the home screen icons, which the e-mails to staff show too.
