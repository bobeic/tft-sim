// Fetches the comp tier list from TFT Academy and keeps each comp's "early units" board.
// Writes data/set19.early-comps.json. Run with: npm run fetch:comps
// The page embeds its data as JSON (SvelteKit), so no API key or scraping of HTML text is needed.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = 'https://tftacademy.com/tierlist/comps';
const OUT = join(ROOT, 'data', 'set19.early-comps.json');

const html = await (await fetch(URL_, { headers: { 'user-agent': 'Mozilla/5.0 (tft-sim)' } })).text();
const m = /data-url="\/api\/tierlist\/comps\?set=19"[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!m) throw new Error('Comp data not found on the page; the site layout may have changed.');
const { guides } = JSON.parse(JSON.parse(m[1]).body);

// apiName -> unit name, from the combat data (e.g. DA_Kaisa19 -> Kai'Sa). Variants like
// DA_Seraphine19_Indie2 map to their base unit.
const combat = JSON.parse(await readFile(join(ROOT, 'data', 'set19.combat.json'), 'utf8'));
const byApi = new Map(combat.units.map((u) => [u.apiName, u.name]));
const nameOf = (api) => byApi.get(api) ?? byApi.get(api.replace(/(19).*$/, '$1')) ?? null;

const comps = [];
const unknown = new Set();
for (const g of guides) {
  if (!g.isPublic || !Array.isArray(g.earlyComp) || g.earlyComp.length === 0) continue;
  const units = g.earlyComp.map((u) => {
    const name = nameOf(u.apiName);
    if (!name) unknown.add(u.apiName);
    return { name: name ?? u.apiName, star: Math.min(2, Math.max(1, u.stars ?? 1)) };
  });
  comps.push({ title: g.title.trim(), tier: g.tier, slug: g.compSlug, units });
}
await writeFile(
  OUT,
  JSON.stringify({ source: URL_, fetched: new Date().toISOString().slice(0, 10), note: 'Early-game boards ("early units") from TFT Academy comp guides.', comps }, null, 1) + '\n',
);
console.log(`Wrote ${comps.length} comps to ${OUT}.${unknown.size ? ` Unknown units: ${[...unknown].join(', ')}` : ''}`);
