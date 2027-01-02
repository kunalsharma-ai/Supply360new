# The pictures and the logo

Every picture is made of dots on one canvas (`src/components/dots`). In `packages/brand/src`, `engine.ts` moves them, `world.ts` holds the map,
and `scene.tsx` shows them on the coloured panel. A picture is a number, the map, bars, rings or any lucide icon. A page
gives its own real numbers to the panel with `useScene`. How the dots travel in each section is in `TRAVEL`, its colours
are in `SECTION_HUES` in `src/lib/look.ts`. The dots rest after a few rounds and stand still with reduced motion.

The pictures of the Help guides are screenshots of the demo workspace: `node e2e/help-shots.mjs`.

## The logo

The S of Samp360 is a globe that turns, and `amp360` comes out of it. Its shapes and colours are in
`packages/brand/src/logo-shapes.ts`; `logo.tsx` moves them (`Logo` is the whole name, `LogoMark` the globe alone) with
CSS in `globals.css`. After a change to the shapes run `node art/icons.mjs` in `apps/web`: that makes the browser tab
icon and the home screen icons, which the e-mails to staff show too.

## Icons inside form fields

`node art/field-icons.mjs` writes `src/app/field-icons.css` from the installed lucide icons. A field gets its icon by its type, or by `data-icon`.
