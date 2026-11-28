// Browser storage. Every access is guarded: private windows and blocked storage must not break the game.
import * as R from "./rules.js";

export function loadGame() {
  try { return JSON.parse(localStorage.getItem(R.SAVE_KEY)); } catch (_) { return null; }
}
export function saveGame(data) {
  try { localStorage.setItem(R.SAVE_KEY, JSON.stringify(data)); } catch (_) {}
}
export function loadSettings() {
  try { return JSON.parse(localStorage.getItem(R.SETTINGS_KEY)) || {}; } catch (_) { return {}; }
}
export function saveSettings(settings) {
  try { localStorage.setItem(R.SETTINGS_KEY, JSON.stringify(settings)); } catch (_) {}
}
