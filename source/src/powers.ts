// Power-ups (0.2.0): weapon mods take the gun slot for a while; buffs run alongside them.
export type WeaponPower = 'rapid' | 'spread' | 'pierce' | 'ricochet' | 'arc' | 'homing' | 'rail';
export type BuffPower = 'drone' | 'shield' | 'slip' | 'overclock' | 'magnet' | 'echo';
export type PowerKind = 'hp' | WeaponPower | BuffPower;

export interface PowerDef { name: string; sub: string; col: number; time: number; weapon: boolean }
export const POWERS: Record<Exclude<PowerKind, 'hp'>, PowerDef> = {
  rapid: { name: 'RAPID FIRE', sub: '12 SECONDS', col: 0xffd040, time: 12, weapon: true },
  spread: { name: 'SPREAD SHOT', sub: '12 SECONDS', col: 0xff60c0, time: 12, weapon: true },
  pierce: { name: 'PIERCE ROUNDS', sub: '12 SECONDS', col: 0x60e0ff, time: 12, weapon: true },
  ricochet: { name: 'RICOCHET ROUNDS', sub: 'SHOTS BOUNCE OFF WALLS', col: 0xff9a30, time: 12, weapon: true },
  arc: { name: 'ARC CHAIN', sub: 'HITS JUMP TO TWO MORE', col: 0x9a80ff, time: 12, weapon: true },
  homing: { name: 'HOMING SWARM', sub: 'SHOTS FIND THEIR TARGET', col: 0x70ff90, time: 12, weapon: true },
  rail: { name: 'RAIL CHARGE', sub: 'HOLD FIRE TO CHARGE A BEAM', col: 0xe8f8ff, time: 12, weapon: true },
  drone: { name: 'DRONE BUDDY', sub: '20 SECONDS', col: 0x40f0d0, time: 20, weapon: false },
  shield: { name: 'SHIELD BUBBLE', sub: 'BLOCKS 3 HITS', col: 0x60b0ff, time: 0, weapon: false },
  slip: { name: 'TIME SLIP', sub: 'THE WORLD SLOWS · 6 SECONDS', col: 0xc0a0ff, time: 6, weapon: false },
  overclock: { name: 'OVERCLOCK', sub: 'PULSE ×3 · 15 SECONDS', col: 0x80f0ff, time: 15, weapon: false },
  magnet: { name: 'MAGNET GRAB', sub: 'PICK-UPS COME TO YOU', col: 0xff5070, time: 10, weapon: false },
  echo: { name: 'ECHO DASH', sub: 'ROLLS LEAVE A BOMB · 15 SECONDS', col: 0xffb0e0, time: 15, weapon: false },
};
export const ALL_POWERS = Object.keys(POWERS) as Exclude<PowerKind, 'hp'>[];
export const pickPower = () => ALL_POWERS[Math.floor(Math.random() * ALL_POWERS.length)];
