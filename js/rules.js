// Tunable rules and constants. Edit values here; no logic.

export const START_DATE = Date.UTC(1938, 0, 1);
export const DEADLINE_DAYS = Math.round((Date.UTC(2000, 11, 31) - START_DATE) / 86400000);

// Game time runs at 2 days per second at 1x.
export const DAYS_PER_SECOND = 2;
export const SPEEDS = [1, 2, 4];
export const PACE_SECONDS = 900;            // pacing target shown to the player, not a limit
export const DECLINE_DAYS = 120;             // 60 seconds at 1x and 2 game days per second
export const ALLY_TIME_LIMIT = 2400;        // Stage 5: Allies must take Berlin within this many game days
export const BETRAYAL_ATTACK_DELAY = 30;    // game days before the first Soviet betrayal attack
export const BETRAYAL_ATTACK_INTERVAL = 20; // game days between slow Soviet betrayal attacks
export const BETRAYAL_ATTACK_FRACTION = 0.03;

// Troops and combat
// Defence cap per territory cell. Passive nations have none.
export const DEF_CAP = { china: 14, warlord: 40, axis: 20, allied: 22, usa: 20, soviet: 24 };
export const CAPITAL_BONUS = 2;             // extra cap for a capital province
export const REGEN_PER_DAY = 0.045;
export const ATTACK_FRACTION = 0.10;        // share of the national army committed per battle
export const BOT_ATTACK_FRACTION = 0.06;
export const ATTACK_DAMAGE_MULTIPLIER = 1.2;
export const ATTACKER_LOSS_FRACTION = 0.38;
export const FRONT_DEFENSE_FRACTION = 0.08;
export const CAPITAL_CAPTURE_FRACTION = 0.85; // damage needed to take a capital rather than exhaust the army
export const INVASION_STAGE = 3;           // from this stage (Italy on), coastal provinces can launch naval invasions
export const LAND_TRAVEL_BASE = 3;
export const LAND_TRAVEL_PER_CELL = 0.05;
export const SEA_TRAVEL_BASE = 7;
export const SEA_TRAVEL_PER_CELL = 0.12;
export const PLAYER_ATTACK_INTERVAL = 3.5;   // automatic attack orders, in game days
export const BOT_MIN_TROOPS = { warlord: 4, axis: 6, allied: 6, usa: 6, soviet: 6 };

export const BOT_INTERVAL = { warlord: 3.8, axis: 6, allied: 5, usa: 7, soviet: 5.8 };

// Capitals: surrender happens when the capital falls or the national army is exhausted.
export const CAPITALS = {
  "Chinese warlords": [116.4, 39.9],
  "Empire of Japan": [139.7, 35.7],
  "Italy": [12.5, 41.9],
  "Germany": [13.4, 52.5],
  "United States": [-77.0, 38.9],
  "USSR": [37.6, 55.8],
};

export const EUROPE_TARGETS = [
  "United Kingdom", "France", "Belgium", "Netherlands", "Luxembourg",
  "Switzerland", "Spain", "Portugal", "Ireland", "Andorra", "Norway", "Sweden",
  "Denmark", "Finland", "Poland", "Czechoslovakia", "Hungary", "Romania",
  "Bulgaria", "Yugoslavia", "Albania", "Greece", "Estonia", "Latvia",
  "Lithuania", "Turkey",
];

// Anything not listed is passive until it mobilizes for the European front.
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
