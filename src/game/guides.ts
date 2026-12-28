/** Comp guides (data/set19.guides.json) in the shape bots use. */
import { COMBAT_ITEMS } from '../items';
import type { SimData } from '../engine';
import type { Star } from '../types';

export type Style = '1-Cost Reroll' | '2-Cost Reroll' | '3-Cost Reroll' | '4-Cost Fast 8' | 'Fast 9';

export interface Guide {
  title: string;
  tier: string;
  style: Style;
  early: string[];
  final: { name: string; star: Star; items: string[] }[];
  late: string[];
}

export interface GuideFile {
  source: string;
  fetched: string;
  comps: { title: string; tier: string; style: string; early: string[]; final: { name: string; star: number; items: string[] }[]; late: string[] }[];
}

/** Guides a bot can follow. Tier X comps are built around one specific augment, so they are left out. */
export function loadGuides(raw: GuideFile, sim: SimData): Guide[] {
  return raw.comps
    .filter((c) => c.tier !== 'X')
    .map((c) => {
      const seen = new Set<string>();
      return {
        title: c.title,
        tier: c.tier,
        style: c.style as Style,
        early: c.early.filter((n) => sim.units.has(n)),
        final: c.final
          .filter((u) => sim.units.has(u.name) && !seen.has(u.name) && seen.add(u.name))
          // Emblems need a Spatula and artifacts an augment; neither is in the simulated game.
          .map((u) => ({ name: u.name, star: u.star as Star, items: u.items.filter((i) => COMBAT_ITEMS.includes(i)) })),
        late: c.late.filter((n) => sim.units.has(n)),
      };
    });
}

/** The champions whose 3-star the comp is about; empty for comps that go for high levels instead. */
export function rerollTargets(g: Guide, costOf: (name: string) => number): string[] {
  const cost = Number(g.style[0]);
  if (!g.style.includes('Reroll')) return [];
  return g.final.filter((u) => u.star === 3 && costOf(u.name) <= Math.max(cost, 1) + 1).map((u) => u.name);
}
