// 0.10.0 (Philip: "Add the leveling up system where we get XP and it can go into different stats such as attack,
// health, and more across like an RPG"): machines give XP, each level gives a stat point, six stats to spend on.
// Kept in the save with the credits, so the courier grows across runs.
export type StatId = 'atk' | 'vit' | 'def' | 'agi' | 'foc' | 'luk';
export interface StatDef { name: string; short: string; desc: string; per: string }
export const STATS: Record<StatId, StatDef> = {
  atk: { name: 'ATTACK', short: 'ATK', desc: 'Every gun, blade and blast hits harder.', per: '+8% DAMAGE' },
  vit: { name: 'HEALTH', short: 'HP', desc: 'More health to soak hits with.', per: '+12 MAX HP' },
  def: { name: 'ARMOUR', short: 'DEF', desc: 'Rounds and blasts hurt less.', per: '-5% DAMAGE TAKEN' },
  agi: { name: 'SPEED', short: 'SPD', desc: 'Run faster and roll again sooner.', per: '+4% SPEED · -5% ROLL WAIT' },
  foc: { name: 'FOCUS', short: 'FOC', desc: 'Pulse recharges sooner and Surge fills faster.', per: '-6% PULSE WAIT · +8% SURGE' },
  luk: { name: 'FORTUNE', short: 'LUK', desc: 'Machines drop more credits and more power-ups.', per: '+10% CREDITS · MORE DROPS' },
};
export const STAT_IDS = Object.keys(STATS) as StatId[];
export const STAT_MAX = 10;
/** XP needed to go from this level to the next. */
export const xpNeed = (level: number) => 100 + (level - 1) * 70;
export interface Progress { xp: number; level: number; points: number; stats: Partial<Record<StatId, number>> }
export const stat = (p: Progress, id: StatId) => p.stats[id] ?? 0;
/** The multipliers the game uses. */
export function mods(p: Progress) {
  return {
    atk: 1 + 0.08 * stat(p, 'atk'),
    maxHp: 100 + 12 * stat(p, 'vit'),
    def: 1 - 0.05 * stat(p, 'def'),
    speed: 1 + 0.04 * stat(p, 'agi'),
    roll: 1 - 0.05 * stat(p, 'agi'),
    pulse: 1 - 0.06 * stat(p, 'foc'),
    surge: 1 + 0.08 * stat(p, 'foc'),
    luck: 1 + 0.1 * stat(p, 'luk'),
  };
}
export type Mods = ReturnType<typeof mods>;
