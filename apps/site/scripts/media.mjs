// Makes the pictures of the website from the masters in packages/brand/film/screens, in sizes for every screen, with
// file names a picture search understands. Copies the film as well. Runs before dev and build; the result is not kept in git.
import { cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const here = new URL('..', import.meta.url);
const film = new URL('../../packages/brand/film/', here);
const names = JSON.parse(await readFile(new URL('src/content/shots.json', here), 'utf8'));
const out = new URL('public/media/', here);
await mkdir(out, { recursive: true });
await mkdir(new URL('public/film/', here), { recursive: true });
const newer = async (from, to) => {
  const [a, b] = await Promise.all([stat(from), stat(to).catch(() => null)]);
  return !b || b.mtimeMs < a.mtimeMs;
};
await Promise.all(
  Object.entries(names).map(async ([k, s]) => {
    const from = new URL(`screens/${k}.webp`, film);
    const meta = await sharp(await readFile(from)).metadata();
    if (meta.width !== s.w || meta.height !== s.h)
      throw new Error(`${k} is ${meta.width}x${meta.height}, not as in shots.json`);
    for (const w of s.sizes)
      for (const [type, opt] of [
        ['avif', { quality: 58, effort: 3 }],
        ['webp', { quality: 80 }],
      ]) {
        const to = new URL(`${s.file}-${w}.${type}`, out);
        if (await newer(from, to))
          await writeFile(
            to,
            await sharp(await readFile(from))
              .resize(w)
              [type](opt)
              .toBuffer(),
          );
      }
  }),
);
for (const f of [
  'samp360-film.webm',
  'samp360-film.mp4',
  'samp360-film-small.mp4',
  'samp360-film-teaser.mp4',
  'samp360-film-poster.webp',
])
  if (await newer(new URL(f, film), new URL(`public/film/${f}`, here)))
    await cp(new URL(f, film), new URL(`public/film/${f}`, here), { preserveTimestamps: true });
