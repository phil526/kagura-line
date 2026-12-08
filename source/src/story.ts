// The story (Philip, 8 Dec: "Delivery + sister"). A courier carries a hand-delivered override key up the sealed
// tether. Every night the line plays the same 12 seconds from Aoi, the courier's sister, an engineer at the Crown.
// The Warden Core sealed the tether thirty days ago and speaks in her voice. The twist at the top: the key case
// holds Aoi's backup. The company sent the courier up to wipe her; the Warden locked the line to keep her alive.
//
// Radio lines may start with a speaker tag: "@op " (dispatch, the default), "@aoi " (the sister's recording) or
// "@warden " (the Warden Core wearing her face).

export const SISTER = 'AOI';

/** Radio on arriving at each floor (0..6). */
export const FLOOR_RADIO: string[][] = [
  [
    '@op Anchor Docks. The tether has been sealed for thirty days. You are the first courier through the gate.',
    '@op The Warden Core turned the maintenance units. Keep the key case shut and keep climbing.',
    '@aoi ...this is Aoi, Crown deck. If anyone hears this, don\'t let them send the k—',
  ],
  [
    '@op Docks, deck two. That broadcast repeats every night, same minute, same twelve seconds.',
    '@op I know it\'s her voice. Nobody up there has answered in a month. Stay on the job.',
  ],
  [
    '@op Transit Concourse. Commuters rode the climber cars from here.',
    '@warden You came back. You always come back.',
    '@op ...That was not the loop. It answered you.',
  ],
  [
    '@op Security androids still think it is rush hour. Do not let them box you in.',
    '@warden Turn around, little courier. Nothing up here needs delivering.',
  ],
  [
    '@op Server Stacks. The crew\'s backups were stored on these racks.',
    '@aoi If you\'re carrying the case... don\'t open it. Not yet. Bring it to me.',
  ],
  [
    '@warden I know what is in your case. I know WHO is in your case.',
    '@op Ignore it. Deliver the key. That is the contract.',
  ],
  [
    '@op That is the Warden Core. Break its rings, then hit the core.',
    '@warden I sealed this line to keep her safe. They sent you to delete her.',
    '@op Roll through the patterns. Finish it.',
  ],
];

/** Said when the courier dies: the insurance reprint explains the restart. */
export const DEATH_RADIO = ['@op Courier? Courier, respond!', '@op I have no vitals... Courier! Talk to me!', '@op Signal lost. Pulling you back to the lift. Insurance reprint authorised.'];
export const DEATH_TITLE = 'SIGNAL LOST';
export const DEATH_SUB = 'COURIER INSURANCE ACTIVE · BODY REPRINT READY';

/** The ending: the case opens. */
export const ENDING_REVEAL = [
  'The Warden Core goes dark. The key case clicks open in your hands.',
  'There is no key inside. There is a drive, warm, with one name on it: AOI.',
  'The company never wanted the line reopened. They wanted the last copy of her gone.',
];
export const ENDING_CHOICES = [
  { label: 'RESTORE AOI', text: 'You slot the drive into the Crown. The tether lights come back on, floor by floor, all the way down to the sea. Somewhere above you, a familiar voice says your name.' },
  { label: 'DELIVER THE CASE', text: 'You seal the case and ride the lift down. The contract is paid in full. Every night, at the same minute, the line still plays twelve seconds of her voice.' },
];

/** The opening: five shots, about 40 seconds. */
export const INTRO_SUB = {
  storm: 'Thirty days ago, the Kagura Line went dark.',
  radio: '...this is Aoi, Crown deck. If anyone hears this, don\'t let them send the k—',
  ride: 'One courier. One sealed case. One way up.',
  gate: 'ANCHOR DOCKS · LOCKDOWN',
};
