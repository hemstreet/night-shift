// The three elves on tonight's rota. Always the same three.

export const STAPLER = 0;
export const CANE = 1;
export const BOMBS = 2;

export type Elf = {
  name: string;
  tool: string;
  /** What it is good for, in a few plain words. */
  skill: string;
  file: string;
  /** Metres. */
  range: number;
  /** Shots a second while standing still. */
  rate: number;
  damage: number;
  /** Metres a second. */
  speed: number;
  /** Bombs are thrown over the pallets; the other two need to see. */
  needsSight: boolean;
};

export const STAFF: Elf[] = [
  {
    name: 'Dennis',
    tool: 'Wide Stapler',
    skill: 'close, hits three at once',
    file: 'Asked for a chair in 2009. Request pending.',
    range: 3.6,
    rate: 3,
    damage: 21,
    speed: 2.6,
    needsSight: true,
  },
  {
    name: 'Maureen',
    tool: 'Long Cane',
    skill: 'far, through a whole row',
    file: 'Keeps a list. Management is on it.',
    range: 9,
    rate: 1,
    damage: 60,
    speed: 2.6,
    needsSight: true,
  },
  {
    name: 'Colin',
    tool: 'Bauble Bombs',
    skill: 'slow, hits a whole crowd',
    file: 'Passed fire safety by clearing the room.',
    range: 7,
    rate: 0.5,
    damage: 110,
    speed: 2.6,
    needsSight: false,
  },
];

/** How an elf's tool behaves, beyond the numbers above. */
export const TOOLS = {
  staplerTargets: 3,
  /** Cosine of the half angle the stapler sprays. */
  staplerSpread: 0.7,
  caneWidth: 0.5,
  blastRadius: 1.7,
  bombFlight: 0.6,
  /** Shooting while walking happens at this share of the normal rate. */
  walkingShare: 0.25,
};

/** Hard hats each of them wears. A hit costs one; without any left, the elf goes down. */
export const HATS = 2;
