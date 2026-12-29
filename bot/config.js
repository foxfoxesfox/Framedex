// Everything you might want to change about the bot. Nothing here is secret.
// Channels and roles are found by name, so if you rename one in Discord, change it here too.
export const SITE = 'https://wf.foxesvx.dev';
export const GUILD = 'Planarcadia';

export const CHANNELS = {
  baro: 'baro',
  fissures: 'fissures',
  sortie: 'sortie',
  archon: 'archon-hunt',
  arbitration: 'arbitration',
  alertsSetup: 'alerts-setup', // where people choose which alerts ping them
  lfgRoles: 'lfg-roles', // where people pick their squad types
  welcome: 'welcome', // where newcomers read the rules and apply
  applications: 'applications', // where Officers approve or reject them
};

// squad types for /lfg. Each one gets a role ("LFG Relics") and a channel (#lfg-relics) that only people with the role see.
// To add one, add a line here, deploy, and run /setup again
export const LFG = [
  { name: 'Relics', what: 'Void Fissures and sharing relics' },
  { name: 'Bosses', what: 'Eidolons, Profit-Taker, the Exploiter Orb and other bosses' },
  { name: 'Weeklies', what: 'Archon Hunt, Netracells and Archimedeas' },
  { name: 'Steel Path', what: 'Steel Path missions and the Circuit' },
  { name: 'Endless', what: 'Arbitrations, Sanctuary Onslaught and long survivals' },
  { name: 'Liches', what: 'Kuva Liches, Sisters, Codas and Railjack' },
  { name: 'Farming', what: 'resources, credits and levelling gear' },
  { name: 'Help', what: 'quests, the star chart, or anything you’re stuck on' },
].map(k => ({ ...k, role: `LFG ${k.name}`, channel: `lfg-${k.name.toLowerCase().replace(/ /g, '-')}` }));

// joining: approved people get the first role, rejected ones the second
export const MEMBER_ROLE = 'Member'; // opens the clan channels, whatever someone's rank is
export const GUEST_ROLE = 'Guest'; // also the lowest rank, for example for someone who stopped playing
export const REAPPLY_HOURS = 24; // how long someone rejected waits before applying again
// shown in #welcome; run /setup after changing them
export const RULES = [
  'Be decent. No harassment, slurs or drama.',
  'No scams, real-money trading or account selling. Trades go in #trading.',
  'Keep it safe for work.',
  'No spam or self-promotion.',
];

// alerts are silent unless someone turns their ping on in #alerts-setup, which gives them one of these roles.
// Only the people with the role are notified
export const PING_ROLES = {
  Baro: 'Baro Ki’Teer has arrived',
  Sortie: 'the new Sortie, every day',
  'Archon Hunt': 'the new Archon Hunt, every week',
  Arbitration: 'the new Arbitration, every hour',
  'Steel Path': 'a new Steel Path Omnia fissure',
};
// the clan's ranks, named as in the game, highest first. They're titles: only the ones in OFFICER_ROLES can do more.
// /setup creates the others, in this order.
// `days` is how long someone has to be in the server to get that rank by themselves; ranks without it are given by hand
export const RANKS = [
  { name: 'Aeon', color: 0xffd23f },
  { name: 'Emanator', color: 0xff3d8b },
  { name: 'Arbiter', color: 0xff9f43 },
  { name: 'Pathstrider', color: 0xb78cff, days: 90 },
  { name: 'Navigator', color: 0x2de2e6, days: 60 },
  { name: 'Memokeeper', color: 0xf4b6c2, days: 30 },
  { name: 'Ranger', color: 0x8be04e, days: 14 },
  { name: 'Trailblazer', color: 0x4fa3ff, days: 0 },
  { name: GUEST_ROLE, color: 0x8a849c },
];
export const START_RANK = 'Trailblazer'; // what someone gets when they're approved
// who may decide on applications and use /roles (server admins always can)
export const OFFICER_ROLES = ['Aeon', 'Emanator'];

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
