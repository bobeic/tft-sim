// Fetches TFT Academy's comp guides and keeps each comp's final board, items, play style and tier.
// Writes data/set19.guides.json, which the bots play towards. Run with: npm run fetch:guides
// Only board facts are kept, not the guides' written tips; scripts/fetch-early-comps.mjs has the page format.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const URL_ = 'https://tftacademy.com/tierlist/comps';

const html = await (await fetch(URL_, { headers: { 'user-agent': 'Mozilla/5.0 (tft-sim)' } })).text();
const m = /data-url="\/api\/tierlist\/comps\?set=19"[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!m) throw new Error('Comp data not found on the page; the site layout may have changed.');
const { guides } = JSON.parse(JSON.parse(m[1]).body);

const combat = JSON.parse(await readFile(join(ROOT, 'data', 'set19.combat.json'), 'utf8'));
const units = new Map(combat.units.map((u) => [u.apiName, u.name]));
const items = new Map(Object.entries(combat.items).map(([name, i]) => [i.apiName, name]));
const nameOf = (api) => units.get(api) ?? units.get(api.replace(/(19).*$/, '$1')) ?? null;
const star = (s) => Math.min(3, Math.max(1, s ?? 1));

const comps = guides
  .filter((g) => g.isPublic && g.finalComp?.length > 0)
  .map((g) => ({
    title: g.title.trim(),
    tier: g.tier,
    style: g.style,
    slug: g.compSlug,
    // Summons and placed instruments are on some boards too; they aren't units you buy, so they drop out.
    early: (g.earlyComp ?? []).flatMap((u) => nameOf(u.apiName) ?? []),
    final: g.finalComp.flatMap((u) => {
      const name = nameOf(u.apiName);
      return name ? [{ name, star: star(u.stars), items: u.items.flatMap((i) => items.get(i) ?? []) }] : [];
    }),
    late: [...(g.levelUpUnits ?? []), ...(g.maxCap ?? [])].flatMap((u) => nameOf(u.apiName) ?? []),
  }));
await writeFile(
  join(ROOT, 'data', 'set19.guides.json'),
  JSON.stringify({ source: URL_, fetched: new Date().toISOString().slice(0, 10), note: 'Final boards from TFT Academy comp guides. Tier X comps need a specific augment.', comps }) + '\n',
);
console.log(`Wrote ${comps.length} comps.`);
