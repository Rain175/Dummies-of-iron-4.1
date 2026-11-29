// Tunable rules and constants. Edit values here; no logic.

export const START_DATE = Date.UTC(1938, 0, 1);
export const DEADLINE_DAYS = Math.round((Date.UTC(1970, 11, 31) - START_DATE) / 86400000);

// Game time runs at 1 day per second at 1x.
export const SPEEDS = [1, 2, 4];
export const PACE_SECONDS = 300;            // pacing target shown to the player, not a limit
export const DECLINE_SECONDS = 60;          // Stage 3: declining blocks attacks on the USSR this long
export const ALLY_TIME_LIMIT = 1200;        // Stage 5: Allies must take Berlin within this (prototype value)

// Troops and combat
// Defence cap per faction: the most troops a province regrows to. Passive nations have none.
// Attackers must out-number the defender, so caps sit below what a full stack can send.
export const DEF_CAP = { china: 14, warlord: 12, axis: 8, allied: 13, usa: 9, soviet: 10, passive: 10 };  // USSR matches neutral Europe (Norway, Sweden): 10, and 25 in Clear Europe
// Clear Europe: enemy-held European provinces (passive nations included) hold this many extra troops.
export const EUROPE_DEFENCE_BONUS = 15;
export const CAPITAL_BONUS = 2;             // extra cap for a capital province
export const REGEN_PER_SECOND = 0.25;
export const ATTACK_FRACTION = 0.9;         // share of the attacking stack that is sent
export const INVASION_STAGE = 1;           // from Conquer Japan on, coastal provinces can launch naval invasions (Japan is islands)
export const PLAYER_MIN_TROOPS = 2;         // minimum stack to select or attack from
export const BOT_MIN_TROOPS = 6;            // bots only attack from stacks this big

export const BOT_INTERVAL = { warlord: 1.6, axis: 3, allied: 1.6, usa: 4, soviet: 5 };
export const BETRAYAL_ATTACK_INTERVAL = 12; // game days between Soviet betrayal attacks (slow, no capitals)

// Stage indices (see content.js)
export const ALLIES_STAGE = 4;              // Allies take Germany; China never attacks Germany
export const EUROPE_STAGE = 5;              // Clear Europe: every European province except USSR land
export const USA_STAGE = 6;                 // USA: the USSR takes half its provinces slowly

// A nation surrenders when this share of its provinces has been taken (any side).
export const SURRENDER_FRACTION = 0.85;
export const SURRENDER_NATIONS = ["Empire of Japan", "Italy", "Germany", "United States", "USSR"];

// Clear Europe: nations whose provinces count (by origin, including passive ones).
export const EUROPE_NATIONS = [
  "Spain", "Portugal", "France", "United Kingdom", "Belgium", "Netherlands", "Denmark",
  "Norway", "Sweden", "Finland", "Poland", "Czechoslovakia", "Hungary", "Romania",
  "Bulgaria", "Yugoslavia", "Albania", "Greece", "Italy", "Germany",
];

// USA stage: the USSR takes this share of USA provinces, one every SOVIET_HELP_INTERVAL days.
export const SOVIET_HELP_SHARE = 0.5;
export const SOVIET_HELP_INTERVAL = 40;

// Capitals: used for their capital bonus and to protect China's capital during the betrayal.
export const CAPITALS = {
  "Chinese warlords": [116.4, 39.9],
  "Empire of Japan": [139.7, 35.7],
  "Italy": [12.5, 41.9],
  "Germany": [13.4, 52.5],
  "United States": [-77.0, 38.9],
  "USSR": [37.6, 55.8],
};

// Factions. Anything not listed is passive: it neither attacks nor can be attacked.
export const FACTION = {
  "Chinese warlords": "china",
  "Xinjiang": "warlord",
  "Tibet": "warlord",
  "Empire of Japan": "axis",
  "Italy": "axis",
  "Germany": "axis",
  "United Kingdom": "allied",
  "France": "allied",
  "Belgium": "allied",
  "Netherlands": "allied",
  "Denmark": "allied",
  "USSR": "soviet",
  "United States": "usa",
};

// Post-WW2 borders: these nations' provinces pass to the USSR when Stage 4 starts.
export const POST_WAR_EASTERN = [
  "Poland", "Czechoslovakia", "Hungary", "Romania", "Bulgaria",
  "Yugoslavia", "Albania", "Estonia", "Latvia", "Lithuania",
];

export const FACTION_COLOR = {
  standard: {
    china: [201, 162, 74], warlord: [127, 255, 212], axis: [79, 93, 107],
    allied: [111, 122, 62], soviet: [138, 47, 47], usa: [62, 95, 134],
  },
  // Okabe-Ito palette, for colour-blind players
  colorblind: {
    china: [230, 159, 0], warlord: [213, 94, 0], axis: [86, 180, 233],
    allied: [0, 158, 115], soviet: [204, 121, 167], usa: [0, 114, 178],
  },
};

export const SAVE_KEY = "dummies-of-iron-4-save-v4";
export const SETTINGS_KEY = "dummies-of-iron-4-settings-v1";

// Small formatting helpers shared by the UI and the rules.
export function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
export function fmtDate(days) {
  return new Date(START_DATE + Math.floor(days) * 86400000).toISOString().slice(0, 10);
}

// Difficulty. Set when a campaign starts (Settings chooses it for the next new campaign).
// bots: bot action interval multiplier (lower = faster bots). regen: troop regrowth multiplier.
// riot: chance per check that a weak China province rebels into a warlord province.
// propaganda: chance per check that a weak enemy province next to China defects to China.
// events: random event frequency multiplier.
export const DIFFICULTY = {
  easy:      { label: "Easy",      bots: 1.4,  regen: 1.3, riot: 0.04, propaganda: 0.06, events: 0.5 },
  normal:    { label: "Normal",    bots: 1.0,  regen: 1.0, riot: 0.2,  propaganda: 0.05, events: 1 },
  hard:      { label: "Hard",      bots: 0.75, regen: 0.9, riot: 0.3,  propaganda: 0.04, events: 1.25 },
  nightmare: { label: "Nightmare", bots: 0.55, regen: 0.8, riot: 0.4,  propaganda: 0.03, events: 1.5 },
};
export const DEFAULT_DIFFICULTY = "normal";
export const RIOT_CHECK_DAYS = 10;
export const RIOT_MAX_TROOPS = 6;          // a China province at or below this many troops can riot
export const EVENT_INTERVAL_DAYS = 45;      // game days between random events (before difficulty)
export const SUPPLY_SHOCK_DAYS = 60;        // how long a supply shortage halves regrowth

// Attacks take time: troops march for this many game days, then fight on arrival.
export const ATTACK_TRAVEL_DAYS = 5;
export const NAVAL_TRAVEL_DAYS = 3;        // a sea attack sets sail: this plus the voyage
export const NAVAL_DAYS_PER_BLOCK = 0.08;  // game days per 4x4 block of sea crossed
