// Everything you might want to change about the bot. Nothing here is secret.
// Channels and roles are found by name, so if you rename one in Discord, change it here too.
export const SITE = 'https://wf.foxesvx.dev';
export const GUILD = 'Planarcadia';

export const CHANNELS = {
  baro: 'baro',
  fissures: 'fissures',
  missions: 'sortie-archon', // daily sortie, weekly Archon Hunt and the hourly Arbitration
  lfg: 'lfg',
};

// ping roles people can give themselves with the /roles buttons, and what each one is for
export const PING_ROLES = {
  Baro: 'Baro Ki’Teer has arrived',
  'Steel Path': 'a new Steel Path fissure worth running',
  Arbitration: 'the Arbitration changed (every hour)',
  LFG: 'someone is looking for a squad',
};
// who may use /roles (server admins always can)
export const OFFICER_ROLES = ['Officer', 'Warlord'];

// Steel Path fissures open all day long, so only these tiers ping, and at most once per this many hours
export const STEEL_PATH_TIERS = ['Omnia'];
export const STEEL_PATH_HOURS = 3;

// only these Arbitration mission types ping, e.g. ['Survival', 'Defense']; null means all of them
export const ARBITRATION_MISSIONS = null;

// hours before Baro leaves to post the reminder
export const BARO_LEAVING_HOURS = 4;

// a wishlist ping per person at most once per this many hours, and how many relics a person can list
export const WISH_HOURS = 6;
export const WISH_MAX = 25;
