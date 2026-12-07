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
    ambient: [0.30, 0.33, 0.38], keyLight: [0.45, 0.50, 0.62],
    lamps: [[1.0, 0.62, 0.28], [1.0, 0.30, 0.62], [0.30, 0.85, 1.0]],
    grade: { lift: [0.02, 0.03, 0.04], gain: [1.04, 1.0, 0.95], sat: 0.92 },
    wallH: 3.0,
    foes: ['crawler', 'crawler', 'gull', 'gull', 'picket', 'hauler'],
    propSide: 'container',
    radio: ['Anchor Docks. The tether starts here. Everything above us went quiet six days ago.', 'Maintenance units are running hostile. Keep moving up. Lifts only open once a deck is clear.'],
  },
  {
    key: 'transit', name: 'TRANSIT CONCOURSE', floors: 2,
    fog: [0.02, 0.01, 0.025], fogDensity: 0.01,
    ambient: [0.34, 0.30, 0.38], keyLight: [0.55, 0.45, 0.62],
    lamps: [[1.0, 0.25, 0.70], [0.25, 0.95, 1.0], [1.0, 0.80, 0.55]],
    grade: { lift: [0.03, 0.01, 0.04], gain: [1.03, 0.97, 1.04], sat: 1.0 },
    wallH: 3.2,
    foes: ['picket', 'picket', 'gull', 'crawler', 'hauler', 'turret'],
    propSide: 'train',
    radio: ['Transit Concourse. Commuters used to ride the climber cars from here.', 'Security androids still think it is rush hour. Do not let them box you in.'],
  },
  {
    key: 'servers', name: 'SERVER STACKS', floors: 2,
    fog: [0.008, 0.025, 0.022], fogDensity: 0.013,
    ambient: [0.26, 0.34, 0.34], keyLight: [0.35, 0.60, 0.58],
    lamps: [[0.25, 1.0, 0.75], [0.65, 0.35, 1.0], [1.0, 0.70, 0.30]],
    grade: { lift: [0.01, 0.04, 0.03], gain: [0.96, 1.04, 1.0], sat: 0.95 },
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
