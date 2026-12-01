const LEVEL0_ROASTS = [
  'Tutorial spikes? Really?',
  'Your hitbox excuse is invalid.',
  'Walked right into it.',
  'Calibration: still questionable.',
];

const level0Sandbox = {
  id: 0,
  code: 'LVL 00',
  name: 'Physics & Rage Calibration Sandbox',
  narratorIntro: 'Calibration room. Try not to embarrass yourself on the tutorial spikes.',
  narratorShame: 'Behold: a 2x Shame Replay of every terrible decision you just made.',
  narratorZeroDeath: 'Zero deaths? Fine. Enjoy the fake sense of competence.',
  clearTitle: 'Sandbox Cleared — Ready for Real Levels',

  spawn: { x: 75, y: 396 },

  exit: { x: 855, y: 236, w: 46, h: 64 },

  platforms: [
    // Starting paper ledge
    { x: 20, y: 430, w: 210, h: 110, type: 'solid' },
    // Variable-jump calibration step
    { x: 265, y: 376, w: 125, h: 24, type: 'solid' },
    // Lower pit floor containing spike patch (100px below step so player is never soft-locked)
    { x: 230, y: 476, w: 340, h: 64, type: 'solid' },
    // Electric Yellow moving platform carrying player to exit ledge
    {
      x: 435,
      y: 320,
      w: 120,
      h: 24,
      type: 'moving',
      startX: 435,
      endX: 605,
      startY: 320,
      endY: 320,
      speed: 95,
      phase: 0,
    },
    // Right elevated exit ledge
    { x: 755, y: 300, w: 185, h: 240, type: 'solid' },
  ],

  hazards: [
    {
      x: 325,
      y: 452,
      w: 108,
      h: 24,
      type: 'spikes',
      direction: 'up',
      sound: 'bonk',
    },
  ],

  entities: [],
  triggers: [],
  roasts: LEVEL0_ROASTS,

  onDeath(_cause, api) {
    const count = api.getDeaths() + 1;
    if (count === 1) {
      api.setNarrator('That spike was completely stationary. Impressive.');
    } else if (count === 2) {
      api.setNarrator('Are you testing hitboxes or is this a lifestyle?');
    } else if (count === 3) {
      api.setNarrator('Steam detected. Your blood pressure is now visible from orbit.');
    } else {
      api.setNarrator(`Death #${count}. The tutorial is winning.`);
    }

    const roast = LEVEL0_ROASTS[(count - 1) % LEVEL0_ROASTS.length];
    return { roast, soundKey: 'bonk' };
  },

  onReset(api) {
    const count = api.getDeaths();
    if (count >= 3) {
      api.setNarrator(`Attempt #${count + 1}. Try jumping OVER the red triangles.`);
    }
  },
};

export default level0Sandbox;
