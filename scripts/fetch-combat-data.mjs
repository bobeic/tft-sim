// Snapshots the combat numbers the battle simulator needs (base stats, per-star ability values, role
// mana rules, component stats) from MetaTFT's client data export into data/set19.combat.json.
// Run with: npm run fetch:combat
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SET = 19;
const LOOKUP_URL = `https://data.metatft.com/lookups/TFTSet${SET}_latest_en_us.json`;
const OUT_FILE = join(ROOT, 'data', `set${SET}.combat.json`);
/** Fetches a URL, throwing with the status on any non-2xx response. */
async function fetchOk(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res;
}

// Our unit names that do not match MetaTFT's display name one to one.
const API_NAME_OVERRIDES = {
  'Akali (True Damage)': 'DA_Akali_TrueDamage19',
  'Akali (K/DA)': 'DA_AkaliKDA19',
  Seraphine: 'DA_Seraphine19_Indie',
};

/** Maps one of our unit names to MetaTFT's apiName, preferring the DA_ (playable) entry. */
function unitApiNameResolver(lookup) {
  const byName = new Map();
  for (const u of lookup.units) byName.set(u.name, [...(byName.get(u.name) ?? []), u]);
  return (name) => {
    if (API_NAME_OVERRIDES[name]) return API_NAME_OVERRIDES[name];
    const candidates = byName.get(name) ?? [];
    return (candidates.find((c) => c.apiName.startsWith('DA_')) ?? candidates[0])?.apiName;
  };
}

const COMPONENTS = [
  'B.F. Sword',
  'Recurve Bow',
  'Needlessly Large Rod',
  'Tear Of The Goddess',
  'Chain Vest',
  'Negatron Cloak',
  "Giant's Belt",
  'Sparring Gloves',
];

/** Curve rows come as [[star, value], ...] with gaps (e.g. [[1, 8], [4, 8]]); expand to stars 1-4. */
function byStar(row) {
  const out = [];
  let last = row[0]?.[1] ?? 0;
  for (let star = 1; star <= 4; star++) {
    const hit = row.find(([s]) => s === star);
    if (hit) last = hit[1];
    out.push(last);
  }
  return out;
}

/** Ability text with the value tags replaced by the curve row they read, e.g. "[Damage]". */
function cleanDesc(ability) {
  const rowFor = {};
  for (const [attr, calc] of Object.entries(ability.attributeCalcs ?? {})) {
    const rows = (calc.terms ?? []).map((t) => t.row).filter(Boolean);
    rowFor[attr.split('.').pop()] = rows.join(' + ');
  }
  return ability.desc
    .replace(/<TFTAttribute[^>]*attributeID="TFTCalculationAttributes\.(\w+)"\/>/g, (_, a) => `[${rowFor[a] || a}]`)
    .replace(/<[^>]+>/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

async function main() {
  const setData = JSON.parse(await readFile(join(ROOT, 'data', `set${SET}.json`), 'utf8'));
  const lookup = await fetchOk(LOOKUP_URL).then((r) => r.json());
  const apiNameFor = unitApiNameResolver(lookup);
  const byApi = new Map(lookup.units.map((u) => [u.apiName, u]));

  const units = [];
  const missing = [];
  for (const unit of setData.units) {
    const src = byApi.get(apiNameFor(unit.name));
    if (!src?.stats) {
      missing.push(unit.name);
      continue;
    }
    const s = src.stats;
    const values = {};
    for (const [row, v] of Object.entries(src.curveTable ?? {})) values[row] = byStar(v);
    units.push({
      name: unit.name,
      apiName: src.apiName,
      cost: unit.cost,
      role: src.role ?? null,
      stats: {
        hp: s.hp,
        adByStar: s.damageByStar ?? [s.damage, s.damage * 1.5, s.damage * 2.25, s.damage * 3],
        attackSpeed: s.attackSpeed,
        armor: s.armor,
        mr: s.magicResist,
        mana: s.mana,
        startMana: s.initialMana,
        range: s.range,
        critChance: s.critChance,
        critMultiplier: s.critMultiplier,
      },
      ability: { name: src.ability?.name ?? '', desc: src.ability ? cleanDesc(src.ability) : '', values },
    });
  }

  const roles = {};
  for (const [api, r] of Object.entries(lookup.roleData ?? {})) roles[api] = r.desc.replace(/\r\n/g, ' / ').trim();

  const components = {};
  for (const item of lookup.items) {
    if (!COMPONENTS.includes(item.name)) continue;
    components[item.name] = Object.fromEntries(Object.entries(item.curveTable ?? {}).map(([k, v]) => [k, v[0]?.[1] ?? 0]));
  }

  const meta = lookup._metadata ?? {};
  const out = {
    set: SET,
    release: meta.release ?? null,
    source: `${LOOKUP_URL} (MetaTFT client data export), generated ${meta.generated ?? '?'}, fetched ${new Date().toISOString().slice(0, 10)}`,
    units,
    roles,
    components,
  };
  await writeFile(OUT_FILE, `${JSON.stringify(out, null, 1)}\n`);
  console.log(`Saved combat data for ${units.length} of ${setData.units.length} units (${meta.release ?? 'unknown release'}).`);
  if (missing.length > 0) console.log(`No combat data for: ${missing.join(', ')}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
