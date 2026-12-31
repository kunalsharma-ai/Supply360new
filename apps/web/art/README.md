# The pictures and the logo

The pictures of the sections are flat mosaics in the colours of the logo, drawn in `src/components/art/art.tsx`: one
large tile with a symbol, and eight small tiles that turn, grow or blink one after another (the `.tile` rules in
`globals.css`). To add one, give it a name in `ArtName` in `src/lib/sections.ts` and a line in `ART` in `art.tsx`.

The pictures of the Help guides are screenshots of the demo workspace: `node e2e/help-shots.mjs`.

## The logo

The S of Samp360 is a globe that turns, and `amp360` comes out of it. Its shapes and colours are in
`src/components/shell/logo-shapes.ts`; `logo.tsx` moves them (`Logo` is the whole name, `LogoMark` the globe alone) with
CSS in `globals.css`. After a change to the shapes run `node art/icons.mjs` in `apps/web`: that makes the browser tab
icon and the home screen icons, which the e-mails to staff show too.

## Icons inside form fields

`node art/field-icons.mjs` writes `src/app/field-icons.css` from the installed lucide icons. A field gets its icon by its type, or by `data-icon`.
