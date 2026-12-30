// How to play each fighter, in plain words, for the fighter select screen and the pause menu.
// W, A, S and D aim. {attack}, {special} and {shield} stand for those keys in the layout in use
// (src/game/keys.ts fills them in).

export interface Guide {
  /** One line on how the fighter wins. */
  style: string;
  /** The four specials: [keys, name, what it does]. */
  specials: [string, string, string][];
  /** Two or three tips that make the fighter work. */
  tips: string[];
}

export const GUIDES: Record<string, Guide> = {
  blaze: {
    style: 'An all-rounder. Good at everything, best up close with fast combos.',
    specials: [
      ['{special}', 'Ember', 'Throws a fireball that bounces along the floor.'],
      ['A or D + {special}', 'Comet Kick', 'A flying kick that also turns you back to the stage.'],
      ['W + {special}', 'Rising Blaze', 'A rising uppercut that hits many times. Use it to get back.'],
      ['S + {special}', 'Cyclone', 'A spinning attack that pulls you up a little in the air.'],
    ],
    tips: [
      'Throw an opponent up, then jump and hit them again with up air.',
      'Forward air is slow, but the middle of the swing sends opponents straight down. Use it past the ledge.',
      'Use the fireball to make CPUs come to you.',
    ],
  },
  volt: {
    style: 'A speedster. Very fast and light, so hit first and do not get hit.',
    specials: [
      ['{special}', 'Pulse Shot', 'Fast laser shots that do small damage and do not make the target flinch.'],
      ['A or D + {special}', 'Lightning Dash', 'Dashes far in a straight line. You cannot act after it until you land.'],
      ['W + {special}', 'Rocket', 'Charges, then flies in the direction you hold. Use it to get back.'],
      ['S + {special}', 'Reflector', 'Sends projectiles back at the thrower.'],
    ],
    tips: [
      'Run in, attack, and run out before they can hit back.',
      'You fall fast. Jump early when you come back to the stage.',
      'Up smash launches far for a light fighter.',
    ],
  },
  granite: {
    style: 'The heaviest fighter. Slow to start, very hard to launch, and every big swing can end a stock.',
    specials: [
      ['{special}', 'Magma Breath', 'Breathes magma in front of you. It weakens the longer you hold it, then needs a rest.'],
      ['A or D + {special}', 'Quarry Grip', 'A lunging grab that goes through shields, then a slam.'],
      ['W + {special}', 'Rampart Spin', 'A spinning shell. On the ground it hits many times; in the air it carries you up.'],
      ['S + {special}', 'Meteor Pound', 'Jumps and drops straight down. The landing cracks the floor on both sides.'],
    ],
    tips: [
      'Your big swings keep going when you are hit lightly, so swing through weak attacks.',
      'You are a large target and easy to combo. Shield, then punish with a grab or a smash.',
      'Do not Meteor Pound off the stage: it drops straight down.',
    ],
  },
  talos: {
    style: 'A heavy robot. Hard to launch, strong at long range, and returns from far away.',
    specials: [
      ['{special}', 'Eye Ray', 'Fires a laser. It gets stronger the longer you wait between shots.'],
      ['A or D + {special}', 'Rotor', 'Spins your arms. It hits many times and bounces projectiles back.'],
      ['W + {special}', 'Thruster', 'Flies up for a long time. Hold a direction to steer. Fuel refills when you land.'],
      ['S + {special}', 'Spinning Top', 'Sets a top on the floor that rolls into opponents.'],
    ],
    tips: [
      'Throw the top, then attack while the opponent deals with it.',
      'Hold W + {special} longer to fly farther. Watch the fuel.',
      'You are big, so shield more and punish missed attacks.',
    ],
  },
  vesper: {
    style: 'A heavy floating lamp. Keep opponents away with the ring and the light, then swing big.',
    specials: [
      ['{special}', 'Lamp Sweep', 'A beam of light that swings up from the floor. It hits several times.'],
      ['A or D + {special}', 'Round Trip', 'Throws the ring you ride on. It comes back, and can hit both ways.'],
      ['W + {special}', 'Updraft', 'Hold to keep rising, and steer with A and D. You cannot act again until you land.'],
      ['S + {special}', 'Hush', 'A burst around you that pushes opponents away and sends shots back.'],
    ],
    tips: [
      'Throw the ring, then walk in behind it.',
      'You cannot throw a second ring until the first is home.',
      'Forward smash is slow and strong. Save it for a missed attack.',
    ],
  },
  tango: {
    style: 'Slow and sturdy. Keep opponents at the end of your hoses, and finish with something heavy.',
    specials: [
      ['{special}', 'Broadcast', 'Sends a radio wave forward from the screen. One at a time.'],
      ['A or D + {special}', 'Long Reach', 'The hose arm shoots out. It hits hardest at full length.'],
      ['W + {special}', 'Canister', 'The canister burns and lifts you. Steer with A and D. You cannot act again until you land.'],
      ['S + {special}', 'Reboot', 'Pulls everything in and switches off. Most hits do not move you. Then it starts up with a shock around you.'],
    ],
    tips: [
      'Long Reach hits from far away, but it is slow to come back. Do not throw it out up close.',
      'Use Reboot when you expect one hit. A grab still gets through.',
      'Forward smash falls on its face. It is your strongest move and your slowest.',
    ],
  },
  opal: {
    style: 'Small, light and quick. Get in close, hit twice, and leave before the answer.',
    specials: [
      ['{special}', 'Pearl', 'A slow pearl that drifts forward and stays in the way. One at a time.'],
      ['A or D + {special}', 'Tumbleball', 'Rolls forward as a ball. In the air it carries you back to the stage.'],
      ['W + {special}', 'Jack-in-the-Box', 'Squashes down, then springs up head first. Steer with A and D.'],
      ['S + {special}', 'Shy', 'Hides in the hood. If a hit comes in that moment, OPAL springs open and hits back harder.'],
    ],
    tips: [
      'You are the lightest fighter, so you fly far. Move more than you block.',
      'Throw a pearl, then follow it in.',
      'Forward smash is a headbutt. It is strong but short, so step in first.',
    ],
  },
  kestrel: {
    style: 'A swordswoman. Long reach, and the tip of the blade hits hardest.',
    specials: [
      ['{special}', 'Shatterpoint', 'Hold to charge a thrust. Fully charged, it breaks a shield.'],
      ['A or D + {special}', 'Gale Dance', 'A chain of up to four slashes. Press again, with W or S to change the hit.'],
      ['W + {special}', 'Rising Crescent', 'A fast rising slash. Use it to get back.'],
      ['S + {special}', 'Still Wind', 'A counter. If you get hit during it, you strike back harder.'],
    ],
    tips: [
      'Stay at sword length so only the tip hits. It launches much farther.',
      'Forward smash at the right distance KOs early.',
      'Counter only when you expect a hit. Missing leaves you open.',
    ],
  },
  wraith: {
    style: 'A soldier with explosives. Slow to move, so set traps and make the opponent come to you.',
    specials: [
      ['{special}', 'Frag', 'Pulls out a grenade. Let go to throw it. Hold to cook it, but it blows up in your hand if you wait too long.'],
      ['A or D + {special}', 'Seeker', 'Fires a missile you fly with W and S. You stand still while you steer. Press {shield} to stop.'],
      ['W + {special}', 'Rotor Pack', 'A rotor lifts you up slowly. Attack to let go early. Use it to get back.'],
      ['S + {special}', 'Breach Charge', 'Sticks a bomb on the floor, or on an opponent next to you. Press S + {special} again to set it off.'],
    ],
    tips: [
      'Stick the charge near the ledge, then set it off when the opponent climbs up.',
      'Fly the missile at opponents who are off the stage.',
      'Up tilt and forward smash KO early. Forward smash is slow, so use it on a missed attack.',
    ],
  },
  harrier: {
    style: 'A hound and a bird. Fill the screen with tricks from afar, and win the long way home.',
    specials: [
      ['{special}', 'Hop Gourd', 'The hound kicks a gourd. Press {special} to shoot it along. It blows up on an opponent, or soon after the last shot.'],
      ['A or D + {special}', 'Clay Disc', 'Throws a clay disc: flat if you stand still, high if you move. Press {special} to shoot it. A slow disc bursts into shards.'],
      ['W + {special}', 'Updraft', 'The bird carries the hound high and far. Steer with A and D. Attack to let go early. You cannot act again until you land.'],
      ['S + {special}', 'Phantom Archer', 'Calls a ghost archer in front of you. It fires one arrow after a short wait. Each archer is a little different.'],
    ],
    tips: [
      'Kick the gourd, then shoot it into the opponent as they come at you.',
      'Call an archer and stay near it. An opponent who chases you walks into the arrow.',
      'The gourd blast hurts you too. Step away before it goes off.',
    ],
  },
};
