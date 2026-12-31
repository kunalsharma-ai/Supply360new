// Evenly spread points that lie on land: node land.mjs <points on the whole globe> <file>
import { readFileSync, writeFileSync } from 'node:fs';
import { geoContains } from 'd3-geo';
import { feature } from 'topojson-client';

const world = JSON.parse(readFileSync(new URL('node_modules/world-atlas/land-110m.json', import.meta.url)));
const land = feature(world, world.objects.land);
const total = Number(process.argv[2]);
const out = [];
for (let i = 0; i < total; i++) {
  const lat = (Math.asin(1 - (2 * (i + 0.5)) / total) * 180) / Math.PI;
  const lon = ((i * 137.50776405) % 360) - 180;
  if (lat > -58 && geoContains(land, [lon, lat])) out.push([Number(lat.toFixed(1)), Number(lon.toFixed(1))]);
}
writeFileSync(process.argv[3], JSON.stringify(out));
