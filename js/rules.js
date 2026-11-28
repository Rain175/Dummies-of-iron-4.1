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
export const DEF_CAP = { china: 14, warlord: 5, axis: 8, allied: 13, usa: 9, soviet: 9 };
export const CAPITAL_BONUS = 2;             // extra cap for a capital province
export const REGEN_PER_SECOND = 0.5;
export const ATTACK_FRACTION = 0.9;         // share of the attacking stack that is sent
export const INVASION_STAGE = 3;           // from this stage (Italy on), coastal provinces can launch naval invasions
export const PLAYER_MIN_TROOPS = 2;         // minimum stack to select or attack from
export const BOT_MIN_TROOPS = 6;            // bots only attack from stacks this big

export const BOT_INTERVAL = { warlord: 1.6, axis: 3, allied: 1.6, usa: 4, soviet: 5 };

// Capitals: surrender happens when the capital falls.
export const CAPITALS = {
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
    china: [201, 162, 74], warlord: [143, 63, 44], axis: [79, 93, 107],
    allied: [111, 122, 62], soviet: [138, 47, 47], usa: [62, 95, 134],
  },
  // Okabe-Ito palette, for colour-blind players
  colorblind: {
    china: [230, 159, 0], warlord: [213, 94, 0], axis: [86, 180, 233],
    allied: [0, 158, 115], soviet: [204, 121, 167], usa: [0, 114, 178],
  },
};

export const SAVE_KEY = "dummies-of-iron-4-save-v3";
export const SETTINGS_KEY = "dummies-of-iron-4-settings-v1";

// Small formatting helpers shared by the UI and the rules.
export function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
export function fmtDate(days) {
  return new Date(START_DATE + Math.floor(days) * 86400000).toISOString().slice(0, 10);
}
