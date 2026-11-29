// Entry point: loads the save or starts a new campaign, then runs the game clock.
import * as R from "./rules.js";
import { Game, W, H, N, NAMES } from "./game.js";
import { UI } from "./ui.js";
import { loadGame, saveGame, loadSettings } from "./storage.js";

const defaults = {
  colourBlind: false,
  reduceMotion: !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  largeText: false,
  numbers: true,
  difficulty: "normal",
  sound: true,
  distributeKey: "d",
};

const app = { game: null, settings: { ...defaults, ...loadSettings() } };
try {
  const saved = loadGame();
  app.game = saved ? Game.fromSave(saved) : Game.create([], app.settings.difficulty);
} catch (_) {
  app.game = Game.create([], app.settings.difficulty);
}

const ui = new UI(app);

let last = performance.now();
let sinceSave = 0;
function loop(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  app.game.step(dt);
  ui.frame();
  sinceSave += dt;
  if (sinceSave >= 5) { sinceSave = 0; saveGame(app.game.serialize()); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// Handle for tests and debugging.
window.__dummies = {
  app, ui, R, W, H, N, NAMES,
  get game() { return app.game; },
};
