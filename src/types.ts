/** Shapes for the battle simulator: the combat data file, boards, and the units inside a fight. */

export interface CombatUnitData {
  name: string;
  apiName: string;
  cost: number;
  /** MetaTFT role id, e.g. DA_Role_MagicTank. Decides how the unit gains mana. */
  role: string | null;
  stats: {
    hp: number;
    adByStar: number[];
    attackSpeed: number;
    armor: number;
    mr: number;
    mana: number;
    startMana: number;
    range: number;
    critChance: number;
    critMultiplier: number;
  };
  ability: {
    name: string;
    desc: string;
    /** Curve table rows, each expanded to stars 1-4. */
    values: Record<string, number[]>;
  };
}

export interface CombatDataFile {
  set: number;
  release: string | null;
  source: string;
  units: CombatUnitData[];
  roles: Record<string, string>;
  components: Record<string, Record<string, number>>;
  /** Completed items and emblems by name (optional so old data files still load). */
  items?: Record<string, ItemData>;
  /** Units that traits summon (Infernal Idol, Pentakill Ghoul), with raw per-tier curves. */
  summons?: Record<string, SummonData>;
}

export interface ItemData {
  apiName: string;
  /** The two components it is built from. */
  from: string[];
  emblem: boolean;
  values: Record<string, number>;
}

export interface SummonData {
  attackSpeed: number;
  armor: number;
  mr: number;
  mana: number;
  startMana: number;
  hp: number;
  curves: Record<string, [number, number][]>;
}

export type Star = 1 | 2 | 3;

/** Item components. Completed items are looked up by name in the combat data (see items.ts). */
export type Component =
  | 'B.F. Sword'
  | 'Recurve Bow'
  | 'Needlessly Large Rod'
  | 'Tear Of The Goddess'
  | 'Chain Vest'
  | 'Negatron Cloak'
  | "Giant's Belt"
  | 'Sparring Gloves';

/** A unit placed on one side of the board. Rows count from your front line: 0 front, 3 back. */
export interface Placement {
  name: string;
  star: Star;
  row: number;
  col: number;
  /** Component or completed item names, up to three. */
  items?: string[];
}

/** Flat bonuses for a whole team, from augments. Percentages are fractions (0.1 = +10%). */
export interface TeamBonus {
  hp?: number;
  hpPct?: number;
  ad?: number;
  ap?: number;
  /** Armor and magic resist. */
  resists?: number;
  attackSpeed?: number;
  damageAmp?: number;
  omnivamp?: number;
  manaRegen?: number;
  critChance?: number;
  /** Abilities can crit. */
  precision?: boolean;
}

export interface Board {
  units: Placement[];
  /** Player level, read by Gu Feng. Defaults to the number of units. */
  level?: number;
  bonus?: TeamBonus;
}

export type DamageType = 'physical' | 'magic' | 'true';

export interface Shield {
  amount: number;
  until: number;
}

/** A timed stat change, e.g. a slow or a decaying attack speed buff. */
export interface TimedBuff {
  /** weaken lowers damage amp, wound lowers healing received, shred lowers MR, sunder lowers armor. */
  stat: 'attackSpeed' | 'damageAmp' | 'weaken' | 'wound' | 'shred' | 'sunder';
  amount: number;
  from: number;
  until: number;
  /** When true, the amount fades linearly to 0 by `until`. */
  decays?: boolean;
}

export interface FighterStats {
  damageDealt: number;
  damageTaken: number;
  healing: number;
  shielding: number;
  casts: number;
  kills: number;
}

export interface ItemHooks {
  /** After this unit deals damage. */
  dealt: ((tgt: Fighter, dealt: number, isAttack: boolean, crit: boolean) => void)[];
  /** After this unit takes damage. */
  taken: ((src: Fighter, dealt: number, isAttack: boolean) => void)[];
  /** After this unit attacks. */
  attack: (() => void)[];
  /** Once per second while alive. */
  second: (() => void)[];
}

/** A unit during a fight. Mutable on purpose: the engine updates it every tick. */
export interface Fighter {
  id: number;
  team: 0 | 1;
  name: string;
  data: CombatUnitData;
  star: Star;
  traits: readonly string[];
  /** Hex position: row 0-7 across the whole board, col 0-6. */
  r: number;
  c: number;
  alive: boolean;
  hp: number;
  maxHp: number;
  /** Max health from anything but base stats, so Sett's passive can scale it. */
  bonusHp: number;
  ad: number;
  /** Ability Power as a multiplier: 1 = 100 AP. */
  ap: number;
  baseAttackSpeed: number;
  /** Bonus attack speed as a fraction, e.g. 0.1 = +10%. */
  bonusAttackSpeed: number;
  armor: number;
  mr: number;
  mana: number;
  maxMana: number;
  manaPerAttack: number;
  manaRegen: number;
  gainsManaFromDamage: boolean;
  range: number;
  critChance: number;
  critMultiplier: number;
  /** Fraction of damage taken that is ignored, after armor and MR. */
  durability: number;
  /** Flat damage removed from every instance (Kennen). */
  flatReduction: number;
  damageAmp: number;
  omnivamp: number;
  shields: Shield[];
  buffs: TimedBuff[];
  stunnedUntil: number;
  busyUntil: number;
  manaLockedUntil: number;
  nextAttackAt: number;
  nextMoveAt: number;
  targetId: number | null;
  attackCount: number;
  /** Number of item components held (Hitmaker's Big Shot goes to the unit with the most). */
  itemCount: number;
  /** Item effects that react to events; empty for units without such items. */
  fx: ItemHooks;
  /** Summoned by a trait: doesn't count as a survivor for player damage. */
  summoned: boolean;
  /** Free-form per-unit state for abilities and traits. */
  state: Record<string, number>;
  stats: FighterStats;
}

export interface FightOptions {
  seed: number;
  /** TFT stage, used by fighter roles' attack speed. Defaults to 2. */
  stage?: number;
  /** Seconds before the fight is called a draw. Defaults to 30. */
  timeLimit?: number;
  /** Seconds after which overtime makes everyone deal more and more damage. Off by default. */
  overtimeAt?: number;
  /** Seconds per tick. Defaults to 0.05; whole games use 0.1, which is about twice as fast. */
  dt?: number;
  /** Traits switched off for one side, to measure what a trait is worth to that side. */
  disabledTraits?: { team: 0 | 1; traits: ReadonlySet<string> };
  /** Switch off all trait effects. */
  noTraits?: boolean;
  /** Record a text log of key events. */
  log?: boolean;
}

export interface FightResult {
  /** 0 or 1 for the side that won, null for a draw (time ran out). */
  winner: 0 | 1 | null;
  duration: number;
  /** Champions left alive on the winning side (summons don't count). */
  survivors: number;
  fighters: { team: 0 | 1; name: string; star: Star; stats: FighterStats; alive: boolean }[];
  /** Seconds of Captivate each side applied (Classical; unlocks Thresh). */
  captivateSeconds: [number, number];
  /** Active traits per side with their count, e.g. { Slayer: 2 }. */
  activeTraits: [Record<string, number>, Record<string, number>];
  log: string[];
}
