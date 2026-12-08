// The three zones of the Kagura Line climb, each with its painted texture set, lamps, fog and colour grade.
export type RGB = [number, number, number];
export type ZoneKey = 'docks' | 'transit' | 'servers';

export interface Zone {
  key: ZoneKey;
  name: string;
  floors: number; // floors in this zone
  fog: RGB; fogDensity: number;
  ambient: RGB; keyLight: RGB;
  lamps: RGB[]; // lamp colours, the first is the common one
  grade: { lift: RGB; gain: RGB; sat: number };
  wallH: number;
  foes: string[]; // which foes appear (weighted by repetition)
  propSide: 'container' | 'train' | 'tank';
  radio: string[]; // operator lines on arrival
}

export const ZONES: Zone[] = [
  {
    key: 'docks', name: 'ANCHOR DOCKS', floors: 2,
    fog: [0.012, 0.018, 0.022], fogDensity: 0.011,
    ambient: [0.34, 0.38, 0.40], keyLight: [0.48, 0.54, 0.60],
    lamps: [[0.80, 0.88, 1.0], [0.50, 0.85, 0.95], [1.0, 0.62, 0.28]],
    grade: { lift: [0.012, 0.022, 0.026], gain: [0.9, 0.98, 1.0], sat: 0.6 },
    wallH: 3.0,
    foes: ['crawler', 'crawler', 'gull', 'gull', 'picket', 'hauler'],
    propSide: 'container',
    radio: ['Anchor Docks. The tether starts here. Everything above us went quiet six days ago.', 'Maintenance units are running hostile. Keep moving up. Lifts only open once a deck is clear.'],
  },
  {
    key: 'transit', name: 'TRANSIT CONCOURSE', floors: 2,
    fog: [0.012, 0.016, 0.02], fogDensity: 0.01,
    ambient: [0.36, 0.36, 0.40], keyLight: [0.52, 0.52, 0.60],
    lamps: [[0.80, 0.90, 1.0], [0.40, 0.85, 0.90], [1.0, 0.70, 0.38]],
    grade: { lift: [0.015, 0.018, 0.028], gain: [0.94, 0.97, 1.02], sat: 0.68 },
    wallH: 3.2,
    foes: ['picket', 'picket', 'gull', 'crawler', 'hauler', 'turret'],
    propSide: 'train',
    radio: ['Transit Concourse. Commuters used to ride the climber cars from here.', 'Security androids still think it is rush hour. Do not let them box you in.'],
  },
  {
    key: 'servers', name: 'SERVER STACKS', floors: 2,
    fog: [0.008, 0.025, 0.022], fogDensity: 0.013,
    ambient: [0.26, 0.34, 0.34], keyLight: [0.35, 0.60, 0.58],
    lamps: [[0.45, 0.95, 0.80], [0.75, 0.90, 1.0], [0.50, 0.75, 0.95]],
    grade: { lift: [0.01, 0.03, 0.026], gain: [0.9, 1.0, 0.97], sat: 0.66 },
    wallH: 3.2,
    foes: ['gull', 'gull', 'picket', 'turret', 'hauler', 'crawler'],
    propSide: 'tank',
    radio: ['Server Stacks. Whatever turned the machines is running from in here.', 'Its core sits at the top of the stacks. Shut it down and the tether is ours.'],
  },
];

/** Floor n (0-based) across the whole climb -> its zone and its number inside the zone. */
export function zoneOf(n: number): { zone: Zone; zi: number; local: number; boss: boolean } {
  let k = n;
  for (let zi = 0; zi < ZONES.length; zi++) {
    const z = ZONES[zi];
    if (k < z.floors) return { zone: z, zi, local: k, boss: false };
    k -= z.floors;
  }
  return { zone: ZONES[ZONES.length - 1], zi: ZONES.length - 1, local: ZONES[ZONES.length - 1].floors, boss: true };
}
export const TOTAL_FLOORS = ZONES.reduce((s, z) => s + z.floors, 0) + 1; // + the boss floor
