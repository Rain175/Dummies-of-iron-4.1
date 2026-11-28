// CONTENT: edit here. All text and image paths are placeholders.
// Each stage: title, objective, note, scene PNG, intro and outro dialogue, letter.
// Dialogue lines: { fig: "a" | "b", text }. Figure sprites are PNG slots under assets/.

export const FIGURES = {
  a: { name: "Figure A", sprite: "assets/sprites/figure-a.png" },
  b: { name: "Figure B", sprite: "assets/sprites/figure-b.png" },
};

export const EVENTS = {
  postwar: {
    title: "Event: post-WW2 borders",
    scene: "assets/scenes/postwar.png",
    lines: [{ fig: "a", text: "[placeholder] The war is over. The borders are redrawn." }],
  },
  betrayal: {
    title: "Event: betrayal",
    scene: "assets/scenes/betrayal.png",
    lines: [
      { fig: "b", text: "[placeholder] The USSR has turned on you." },
      { fig: "a", text: "[placeholder] Hold the line. The capital is the objective." },
    ],
  },
};

// Random events. The game picks one every so often; effects are applied in js/game.js.
export const RANDOM_EVENTS = [
  { id: "famine", title: "Famine in the provinces", text: "Harvests fail. Every province you hold loses a fifth of its troops." },
  { id: "hero", title: "A hero rises", text: "A local commander joins you. A random province of yours gains 6 troops." },
  { id: "supply", title: "Supply shortage", text: "Railways are cut. Regrowth is halved for a while." },
  { id: "aid", title: "Foreign aid", text: "Supplies arrive from abroad. Three of your provinces gain 4 troops." },
];

export const STAGES = [
  {
    title: "Reunite China",
    objective: "Defeat the warlords",
    note: "Take every warlord province. The warlords attack you from the start.",
    scene: "assets/scenes/stage1.png",
    intro: [
      { fig: "a", text: "[placeholder] The warlords are moving on the capital." },
      { fig: "b", text: "[placeholder] Then we unite the country first." },
    ],
    outro: [{ fig: "a", text: "[placeholder] The warlords are beaten. China is one again." }],
    letter: { title: "Letter 1", body: "[placeholder letter text]\n\nReplace this with the real writing." },
  },
  {
    title: "Conquer Japan",
    objective: "Force Japan to surrender",
    note: "Japan surrenders when you hold 85% of its provinces. Japan only fights back after you attack it.",
    scene: "assets/scenes/stage2.png",
    intro: [{ fig: "a", text: "[placeholder] Japan will not stop on its own." }],
    outro: [{ fig: "b", text: "[placeholder] Japan has fallen. Now the north." }],
    letter: { title: "Letter 2", body: "[placeholder letter text]" },
  },
  {
    title: "USSR alliance",
    objective: "Form an alliance with the USSR",
    note: "Accept to form the alliance. Declining blocks your attacks on the USSR for 60 seconds. The stage stays open.",
    decision: true,
    scene: "assets/scenes/stage3.png",
    intro: [{ fig: "b", text: "[placeholder] Stand with us, or stand alone." }],
    outro: [{ fig: "a", text: "[placeholder] An alliance, then. For now." }],
    letter: { title: "Letter 3", body: "[placeholder letter text]" },
  },
  {
    title: "Italy and the war",
    objective: "Force Italy to surrender",
    note: "Hold 85% of Italy's provinces. Post-WW2 borders apply from the start of this stage.",
    scene: "assets/scenes/stage4.png",
    intro: [{ fig: "a", text: "[placeholder] Italy is next." }],
    outro: [{ fig: "b", text: "[placeholder] Italy is finished." }],
    letter: { title: "Letter 4", body: "[placeholder letter text]" },
  },
  {
    title: "Help the Allies: Germany",
    objective: "The Allies take Germany",
    note: "The Allies must force Germany to surrender within 1,200 game days, which is 20 minutes at 1x. China never attacks Germany. If they fail, the game ends.",
    scene: "assets/scenes/stage5.png",
    intro: [{ fig: "b", text: "[placeholder] Germany is the last wall." }],
    outro: [{ fig: "a", text: "[placeholder] Germany has fallen." }],
    letter: { title: "Letter 5", body: "[placeholder letter text]" },
  },
  {
    title: "Clear Europe",
    objective: "Take all of Europe",
    note: "Take every European province except USSR land, including the passive countries. Then the map updates.",
    scene: "assets/scenes/stage6.png",
    intro: [{ fig: "a", text: "[placeholder] Germany is gone. Europe is still full of enemies." }],
    outro: [{ fig: "b", text: "[placeholder] Europe is ours, except the Soviet lands." }],
    letter: { title: "Letter 6", body: "[placeholder letter text]" },
  },
  {
    title: "Cold War: the USA",
    objective: "Force the USA to surrender",
    note: "The USSR takes half of the USA's provinces slowly. You take the rest and must take at least one yourself. Hold 85% of the USA's provinces to win.",
    scene: "assets/scenes/stage7.png",
    intro: [{ fig: "a", text: "[placeholder] The Cold War starts now." }],
    outro: [{ fig: "b", text: "[placeholder] The USA is ours." }],
    letter: { title: "Letter 7", body: "[placeholder letter text]" },
  },
  {
    title: "Betrayal: the USSR",
    objective: "Force the USSR to surrender",
    note: "The USSR turns on you and attacks your provinces slowly. Hold 85% of the USSR's provinces to win.",
    scene: "assets/scenes/stage8.png",
    intro: [{ fig: "a", text: "[placeholder] The final stage. Take the Soviet lands." }],
    outro: [{ fig: "b", text: "[placeholder] The USSR has fallen." }],
    letter: { title: "Letter 8", body: "[placeholder letter text]" },
  },
];
