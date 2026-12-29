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
  weekly: 'weekly-reset', // everything that starts over on Monday
  missions: 'mission-alerts', // limited-time alerts, and invasions with rare rewards
  worlds: 'open-worlds', // day and night on the Plains, and the other worlds
  alertsSetup: 'alerts-setup', // where people choose which alerts ping them
  lfgRoles: 'lfg-roles', // where people pick their squad types
  lfg: 'lfg', // where everyone looks for a squad, and where /lfg posts
  welcome: 'welcome', // where newcomers read the rules and apply
  ranks: 'ranks', // the guide to ranking up
  applications: 'applications', // where Officers approve or reject them
};
// what each channel is for: /help lists them, and /setup makes them the channels' topics (it leaves a topic someone wrote alone)
export const TOPICS = {
  alertsSetup: 'Choose which alerts ping you',
  missions: 'Limited-time alerts, and invasions with rare rewards',
  baro: 'What Baro Ki’Teer sells, and when he’s back',
  sortie: 'Today’s Sortie and what it can give',
  archon: 'This week’s Archon Hunt and its shard',
  weekly: 'What you can do once a week: Teshin, the Circuit, Archimedeas and Nightwave',
  arbitration: 'This hour’s Arbitration',
  worlds: 'Day and night on the Plains of Eidolon, and the other open worlds',
  fissures: 'Every open Void Fissure, always up to date',
  lfgRoles: 'Choose which squads you’re pinged for',
  lfg: 'Find people to play with',
  ranks: 'How to rank up in the clan',
};

// squad types for /lfg. Each one gets a role ("LFG Relics") that people tag in #lfg to ping whoever picked it.
// To add one, add a line here, deploy, and run /setup again. People pick them by reacting with the emoji in #lfg-roles
export const LFG = [
  { name: 'Relics', emoji: '🔮', what: 'Void Fissures and sharing relics' },
  { name: 'Bosses', emoji: '👹', what: 'Eidolons, Profit-Taker, the Exploiter Orb and other bosses' },
  { name: 'Weeklies', emoji: '📅', what: 'Archon Hunt, Netracells and Archimedeas' },
  { name: 'Steel Path', emoji: '💀', what: 'Steel Path missions and the Circuit' },
  { name: 'Endless', emoji: '⏳', what: 'Arbitrations, Sanctuary Onslaught and long survivals' },
  { name: 'Liches', emoji: '👑', what: 'Kuva Liches, Sisters, Codas and Railjack' },
  { name: 'Farming', emoji: '💎', what: 'bounties, resources, credits and levelling gear' },
  { name: 'Help', emoji: '❓', what: 'quests, the star chart, or anything you’re stuck on' },
  { name: 'Sorties', emoji: '🎯', what: 'the daily Sortie' },
].map(k => ({ ...k, role: `LFG ${k.name}` }));
export const LFG_COLOR = 0xb78cff; // of these roles and the message in #lfg-roles

// joining: approved people get the first role, rejected ones the second
export const MEMBER_ROLE = 'Member'; // opens the clan channels, whatever someone's rank is
export const GUEST_ROLE = 'Guest'; // the lowest rank: newcomers, rejected people, and anyone you want to put on hold
export const REAPPLY_HOURS = 24; // how long someone rejected waits before applying again
// shown in #welcome; run /setup after changing them
export const RULES = [
  'Be decent. No harassment, slurs or drama.',
  'No scams, real-money trading or account selling. Trades go in #trading.',
  'Keep it safe for work.',
  'No spam or self-promotion.',
];

// alerts are silent unless someone reacts with their emoji in #alerts-setup, which gives them one of these roles.
// Only the people with the role are notified. Each role is named after its channel; `was` is an older name that /setup renames
export const PING_ROLES = {
  Baro: { emoji: '🛒', what: 'Baro Ki’Teer has arrived' },
  Sortie: { emoji: '🎯', what: 'the new Sortie, every day' },
  'Archon Hunt': { emoji: '🏹', what: 'the new Archon Hunt, every week' },
  Arbitration: { emoji: '🏆', what: 'the new Arbitration, every hour' },
  Fissures: { emoji: '🌀', what: 'a new Steel Path Omnia fissure', was: 'Steel Path' },
  'Weekly Reset': { emoji: '📅', what: 'Monday’s list of what you can do again' },
  'Mission Alerts': { emoji: '🚨', what: 'a limited-time alert, or an invasion with a rare reward' },
  'Open Worlds': { emoji: '🌙', what: 'night on the Plains of Eidolon, for hunting Eidolons' },
};
export const PING_COLOR = 0xff3d8b; // of these roles and the message in #alerts-setup
// the clan's ranks, named as in the game, highest first. They're titles: only the ones in OFFICER_ROLES can do more.
// /setup creates the others, in this order.
// `months` is how long someone has to be in the server before the bot asks the officers about that rank; the others are given by hand
export const RANKS = [
  { name: 'Aeon', color: 0xffd23f },
  { name: 'Emanator', color: 0xff3d8b },
  { name: 'Arbiter', color: 0xff9f43 },
  { name: 'Pathstrider', color: 0xb78cff, months: 36 },
  { name: 'Navigator', color: 0x2de2e6, months: 24 },
  { name: 'Memokeeper', color: 0xf4b6c2, months: 12 },
  { name: 'Ranger', color: 0x8be04e, months: 6 },
  { name: 'Trailblazer', color: 0x4fa3ff },
  { name: GUEST_ROLE, color: 0x8a849c },
];
export const START_RANK = 'Trailblazer'; // what someone gets when they're approved
export const RANK_ASK_DAYS = 30; // after "Not yet", how long until the bot asks again
// what the officers look at, shown in the guide in #ranks; run /setup after changing it
export const CONTRIBUTIONS = [
  'Donating resources, credits or Forma to dojo research and rooms',
  'Hosting squads, or filling a spot when someone needs people',
  'Helping newer members with quests, bosses and gear',
  'Being around: playing with the clan and talking here',
];
// who may decide on applications and promotions (server admins always can)
export const OFFICER_ROLES = ['Aeon', 'Emanator'];

// Steel Path fissures open all day long, so only these tiers ping, and at most once per this many hours
export const STEEL_PATH_TIERS = ['Omnia'];
export const STEEL_PATH_HOURS = 3;

// only these Arbitration mission types ping, e.g. ['Survival', 'Defense']; null means all of them
export const ARBITRATION_MISSIONS = null;

// minutes before night falls on the Plains to ping the Open Worlds role
export const NIGHT_MINUTES = 5;

// hours before Baro leaves to post the reminder
export const BARO_LEAVING_HOURS = 4;

// a wishlist ping per person at most once per this many hours, and how many relics a person can list
export const WISH_HOURS = 6;
export const WISH_MAX = 25;
