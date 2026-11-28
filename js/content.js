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
    objective: "Take Japan, Korea, Taiwan and Manchuria",
    note: "Japan remains neutral until you click one of its provinces to declare war. Capture Tokyo to take the Japanese state; Mongolia does not count.",
    scene: "assets/scenes/stage2.png",
    intro: [{ fig: "a", text: "[placeholder] Japan will not stop on its own." }],
    outro: [{ fig: "b", text: "[placeholder] Japan has fallen. Now the north." }],
    letter: { title: "Letter 2", body: "[placeholder letter text]" },
  },
  {
    title: "USSR alliance",
    objective: "Form an alliance with the USSR",
    note: "Accept to form the alliance. Declining blocks your attacks on the USSR for 60 seconds at 1x. The stage stays open.",
    decision: true,
    scene: "assets/scenes/stage3.png",
    intro: [{ fig: "b", text: "[placeholder] Stand with us, or stand alone." }],
    outro: [{ fig: "a", text: "[placeholder] An alliance, then. For now." }],
    letter: { title: "Letter 3", body: "[placeholder letter text]" },
  },
  {
    title: "Italy and the war",
    objective: "Conquer Italy",
    note: "Capture Rome. Post-WW2 borders apply from the start of this stage.",
    scene: "assets/scenes/stage4.png",
    intro: [{ fig: "a", text: "[placeholder] Italy is next." }],
    outro: [{ fig: "b", text: "[placeholder] Italy is finished." }],
    letter: { title: "Letter 4", body: "[placeholder letter text]" },
  },
  {
    title: "Help the Allies: Germany",
    objective: "China and the Allies take Germany",
    note: "China can join the Allied advance. Capture Berlin within 1,200 game days (10 minutes at 1x) or the campaign ends.",
    scene: "assets/scenes/stage5.png",
    intro: [{ fig: "b", text: "[placeholder] Germany is the last wall." }],
    outro: [{ fig: "a", text: "[placeholder] Germany has fallen." }],
    letter: { title: "Letter 5", body: "[placeholder letter text]" },
  },
  {
    title: "The European front",
    objective: "Conquer the rest of Europe",
    note: "Advance through every remaining European state. China and the USSR attack in parallel; the USSR is an ally for this campaign.",
    scene: "assets/scenes/europe.png",
    intro: [
      { fig: "a", text: "[placeholder] Germany has fallen, but Europe is not yet united." },
      { fig: "b", text: "[placeholder] Soviet forces will advance beside us. We must keep the front moving." },
    ],
    outro: [{ fig: "a", text: "[placeholder] Europe is under our control. The alliance may not last." }],
    letter: { title: "Letter 6", body: "[placeholder letter text]" },
  },
  {
    title: "Cold War: the USA",
    objective: "Conquer the USA",
    note: "Capture Washington. Taking the USA triggers the USSR betrayal.",
    scene: "assets/scenes/stage6.png",
    intro: [{ fig: "a", text: "[placeholder] The Cold War starts now." }],
    outro: [{ fig: "b", text: "[placeholder] The USA is ours." }],
    letter: { title: "Letter 7", body: "[placeholder letter text]" },
  },
  {
    title: "Betrayal: the USSR",
    objective: "Conquer the USSR",
    note: "Win condition. Capture Moscow. Soviet forces begin with a delay and launch attacks gradually.",
    scene: "assets/scenes/stage7.png",
    intro: [{ fig: "a", text: "[placeholder] The final stage. Take the capital." }],
    outro: [{ fig: "b", text: "[placeholder] The USSR has fallen." }],
    letter: { title: "Letter 8", body: "[placeholder letter text]" },
  },
];
