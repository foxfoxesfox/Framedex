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
  daily: 'dailies', // everything that starts over at midnight UTC
  weekly: 'weeklies', // and on Monday
  missions: 'mission-alerts', // limited-time alerts, and invasions with rare rewards
  worlds: 'open-worlds', // day and night on the Plains, and the other worlds
  alertsSetup: 'alerts-setup', // where people choose which alerts ping them
  lfgRoles: 'lfg-roles', // where people pick their squad types
  lfg: 'lfg', // where everyone looks for a squad, and where /lfg posts
  welcome: 'welcome', // where newcomers read the rules and apply
  ranks: 'ranks', // the guide to ranking up
  info: 'info', // links to the website
  applications: 'applications', // where Officers approve or reject them
};
// channels that are only for reading: the bot and admins write there. /setup closes them for everyone else
export const READ_ONLY = [...Object.entries(CHANNELS).filter(([key]) => !['lfg', 'applications'].includes(key)).map(([, name]) => name), 'announcements'];
// what each channel is for: /help lists them, and /setup makes them the channels' topics (it leaves a topic someone wrote alone)
export const TOPICS = {
  alertsSetup: 'Choose your pings',
  missions: 'Alerts and rare invasions',
  daily: 'Resets every day',
  weekly: 'Resets every Monday',
  sortie: 'Today’s Sortie',
  archon: 'This week’s Archon Hunt',
  arbitration: 'This hour’s Arbitration',
  baro: 'Baro’s stock and next visit',
  fissures: 'Open Void Fissures',
  worlds: 'Day and night cycles',
  info: 'Website and links',
  lfgRoles: 'Choose your squads',
  lfg: 'Find a squad',
  ranks: 'How to rank up',
};

// squad types for /lfg. Each one gets a role ("LFG Relics") that people tag in #lfg to ping whoever picked it.
// To add one, add a line here, deploy, and run /setup again. People pick them by reacting with the emoji in #lfg-roles
export const LFG = [
  { name: 'Relics', emoji: '🔮', what: 'Void Fissures' },
  { name: 'Bosses', emoji: '👹', what: 'Eidolons, Profit-Taker, Exploiter Orb' },
  { name: 'Weeklies', emoji: '📅', what: 'Archon Hunt, Netracells, Archimedeas' },
  { name: 'Steel Path', emoji: '💀', what: 'Steel Path, Circuit' },
  { name: 'Endless', emoji: '⏳', what: 'Arbitrations, Onslaught, long survivals' },
  { name: 'Liches', emoji: '👑', what: 'Liches, Sisters, Codas, Railjack' },
  { name: 'Farming', emoji: '💎', what: 'bounties, resources, credits, levelling' },
  { name: 'Help', emoji: '❓', what: 'quests, star chart, anything you’re stuck on' },
  { name: 'Sorties', emoji: '🎯', what: 'daily Sortie' },
].map(k => ({ ...k, role: `LFG ${k.name}` }));
export const LFG_COLOR = 0xb78cff; // of these roles and the message in #lfg-roles

// joining: approved people get the first role, rejected ones the second
export const MEMBER_ROLE = 'Member'; // opens the clan channels, whatever someone's rank is
export const GUEST_ROLE = 'Guest'; // the lowest rank: newcomers, rejected people, and anyone you want to put on hold
export const REAPPLY_HOURS = 24; // how long someone rejected waits before applying again
// shown in #welcome and in the application form; run /setup after changing them
export const RULES = [
  'Be decent. No harassment, slurs or drama.',
  'No scams, real-money trading or account selling. Trades go in #trading.',
  'Keep it safe for work.',
  'No spam or self-promotion.',
];

// alerts are silent unless someone reacts with their emoji in #alerts-setup, which gives them one of these roles.
// Only the people with the role are notified. Each role is named after its channel; `was` is an older name that /setup renames
export const PING_ROLES = {
  Baro: { emoji: '🛒', what: 'when he arrives' },
  Sortie: { emoji: '🎯', what: 'daily' },
  'Archon Hunt': { emoji: '🏹', what: 'weekly' },
  Arbitration: { emoji: '🏆', what: 'hourly' },
  Fissures: { emoji: '🌀', what: 'Steel Path Omnia', was: 'Steel Path' },
  Weeklies: { emoji: '📅', what: 'Monday reset', was: 'Weekly Reset' },
  'Mission Alerts': { emoji: '🚨', what: 'alerts and rare invasions' },
  'Open Worlds': { emoji: '🌙', what: 'night on the Plains' },
  Dailies: { emoji: '⏰', what: 'daily reset' },
};
export const PING_COLOR = 0xff3d8b; // of these roles and the message in #alerts-setup
// the clan's ranks, named as in the game, highest first. They're titles: only the ones in OFFICER_ROLES can do more.
// /setup creates the others, in this order.
// `months` is how long someone has to be in the server before they can apply for that rank; the others are given by hand.
// `staff` is what someone with that rank does, and how many months someone has to be here to apply for it
export const RANKS = [
  { name: 'Aeon', color: 0xffd23f, staff: { what: 'leader' } },
  { name: 'Emanator', color: 0xff3d8b, staff: { what: 'admin', months: 24 } },
  { name: 'Arbiter', color: 0xff9f43, staff: { what: 'moderator', months: 12 } },
  { name: 'Pathstrider', color: 0xb78cff, months: 36 },
  { name: 'Navigator', color: 0x2de2e6, months: 24 },
  { name: 'Memokeeper', color: 0xf4b6c2, months: 12 },
  { name: 'Ranger', color: 0x8be04e, months: 6 },
  { name: 'Trailblazer', color: 0x4fa3ff },
  { name: GUEST_ROLE, color: 0x8a849c },
];
export const START_RANK = 'Trailblazer'; // what someone gets when they're approved
// staff applications: an admin opens and closes them with /staff, and #ranks shows one of these
export const STAFF_NOTES = { open: 'We’re looking for new staff. Apply below.', closed: 'We’re not looking for new staff right now.' };
// what the form asks besides the role: up to four, at most 45 characters each (the hint 100)
export const STAFF_QUESTIONS = [
  { ask: 'Why do you want to join the staff?' },
  { ask: 'Have you moderated or led a clan before?', hint: 'Where, and what you did. No experience is fine.' },
  { ask: 'When are you usually online?', hint: 'Days, hours and your time zone', short: true },
];
export const RANK_ASK_DAYS = 30; // after "Not yet", how long until someone can apply again
// what the officers look at, shown in the guide in #ranks; run /setup after changing it
export const CONTRIBUTIONS = [
  'Dojo donations',
  'Hosting or filling squads',
  'Helping newer members',
  'Being active in game and here',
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
