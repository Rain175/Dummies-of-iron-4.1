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
      { fig: "a", text: "The warlords have divided China, and Japan is tightening its grip along our coast. If we keep fighting each other, our country will fall piece by piece." },
      { fig: "b", text: "Moscow is watching. Bring the provinces under one government, and China may yet become a power that can turn back Japan." },
    ],
    outro: [{ fig: "a", text: "The last warlord has surrendered. At last, the provinces answer to one government. Now we can turn east and drive the invader from our land." }],
    letter: { title: "Letter 1", body: "Hey Lucas, happy late birthday (again) hope you have a great year even if I barely know you, hope we can become friends overtime\n-Toby" },
  },
  {
    title: "Conquer Japan",
    objective: "Force Japan to surrender",
    note: "Japan surrenders when you hold 85% of its provinces. Japan only fights back after you attack it.",
    scene: "assets/scenes/stage2.png",
    intro: [
      { fig: "a", text: "With China united, we can no longer wait. Japan has occupied our ports and cities; we will carry the fight across the sea and force its armies to surrender." },
      { fig: "b", text: "Your victory could change the balance in Asia. Show the world that China can stand on its own." },
    ],
    outro: [
      { fig: "a", text: "Japan has surrendered. Our homeland is scarred, but its armies can no longer threaten China." },
      { fig: "b", text: "Your victory has changed Asia. Germany's invasion has widened the war in Europe, and Moscow is preparing to enter the fight. The next decision may shape the future of both our nations." },
    ],
    letter: { title: "Letter 2", body: "Hey bro,\n\nIk I don't we don't talk much and stuff, but I really appreciate you as a friend and I'm happy I'm your friend (or that u consider me as one) and I think ur fun, kind and an amazing person, so I wish u an amazing day and I hope ur happy.\nHave a good bday!\n-Sofia" },
  },
  {
    title: "USSR alliance",
    objective: "Form an alliance with the USSR",
    note: "Accept to form the alliance. Declining blocks your attacks on the USSR for 60 seconds. The stage stays open.",
    decision: true,
    scene: "assets/scenes/stage3.png",
    intro: [
      { fig: "b", text: "Germany has invaded Poland, and Japan has already brought war to Asia. The Axis threatens both our nations. The Soviet Union will join the war against them; will China stand with us?" },
      { fig: "a", text: "China has fought Japan for years. If the Soviet Union commits to this fight, we can face the Axis together—but this must be an alliance of equals." },
    ],
    outro: [{ fig: "a", text: "Then China accepts. Our armies and the Soviet Union will fight as allies against the Axis. This is no longer someone else's war—we are in it together." }],
    letter: { title: "Letter 3", body: "Bro I wish you a great year till next birthday and I wish you the same every birthday. You are a really good friend, it is always fun hanging out with you and talking with you, I hope you have an amazing day today and get everything you want, happy birthday bro\n\n-Martin" },
  },
  {
    title: "Italy and the war",
    objective: "Force Italy to surrender",
    note: "Hold 85% of Italy's provinces. Post-WW2 borders apply from the start of this stage.",
    scene: "assets/scenes/stage4.png",
    intro: [{ fig: "a", text: "[placeholder] Italy is next." }],
    outro: [{ fig: "b", text: "[placeholder] Italy is finished." }],
    letter: { title: "Letter 4", body: "Yo dude i havent actually met you that much but im happy your my friend and i hope you think too but i hope we can get along very well and have more chances meet, happy birthday 🥳🥳\n-Mrudil" },
  },
  {
    title: "Help the Allies: Germany",
    objective: "The Allies take Germany",
    note: "The Allies must force Germany to surrender within 1,200 game days, which is 20 minutes at 1x. China never attacks Germany. If they fail, the game ends.",
    scene: "assets/scenes/stage5.png",
    intro: [{ fig: "b", text: "[placeholder] Germany is the last wall." }],
    outro: [{ fig: "a", text: "[placeholder] Germany has fallen." }],
    letter: { title: "Letter 5", body: "Happy birthday bro!!\nHope you had an amazing day today. Honestly crazy how far we’ve come along with all the random stuff we end up doing. And I still haven't forgotten that day at Popeyes when your own mom violated you right in front of everyone by calling your Dih \"short and straight.\" Genuine comedy gold.\nAnyway, try not to spontaneously combust, and happy holidays too lol\n-Nithilan" },
  },
  {
    title: "Clear Europe",
    objective: "Take all of Europe",
    note: "Take every European province except USSR land, including the passive countries. Then the map updates.",
    scene: "assets/scenes/stage6.png",
    intro: [{ fig: "a", text: "[placeholder] Germany is gone. Europe is still full of enemies." }],
    outro: [{ fig: "b", text: "[placeholder] Europe is ours, except the Soviet lands." }],
    letter: { title: "Letter 6", body: "Hey Lucas, Happy Birthday 🥳🥳 (even though your birthday was like 2 weeks ago).\nHope you had a birthday. I still remember the day meeting you, it was in the 4th of primary. Those were the times we had Rushi, Alex and Arthur (I didn't know Dani at that time). We had a time, in 4th grade, 5th grade and 6th grade. You were like one of my friends when I came to Barcelona, thank you very much for being very kind to me and I hope this friendship continues like this. Once again Happy Birthday bro 🥳🥳🥳.\n-Sashtik" },
  },
  {
    title: "Cold War: the USA",
    objective: "Force the USA to surrender",
    note: "The USSR takes half of the USA's provinces slowly. You take the rest and must take at least one yourself. Hold 85% of the USA's provinces to win.",
    scene: "assets/scenes/stage7.png",
    intro: [{ fig: "a", text: "[placeholder] The Cold War starts now." }],
    outro: [{ fig: "b", text: "[placeholder] The USA is ours." }],
    letter: { title: "Letter 7", body: "Hai Lucas, so glad you're growing up so fast! Despite occasionally seeing each other, Ur still a good friend to me like the others, and it was fun spending time in SIL together. I'm happy that some of your interests and hobbies are similar to mine making it easy to relate in some conversations. And now that you're 16, i can finally make unemployed jokes lmao, you can also get driving, aviation and boating licenses, so have fun bro ;P.\n\n-Arthur" },
  },
  {
    title: "Betrayal: the USSR",
    objective: "Force the USSR to surrender",
    note: "The USSR turns on you and attacks your provinces slowly. Hold 85% of the USSR's provinces to win.",
    scene: "assets/scenes/stage8.png",
    intro: [{ fig: "a", text: "[placeholder] The final stage. Take the Soviet lands." }],
    outro: [{ fig: "b", text: "[placeholder] The USSR has fallen." }],
    letter: { title: "Letter 8", body: "Hey buddy!! Happy birthday!\n\nMan I can’t belive that you are 16 now!\nIt's been years now hasn’t it?\nYeah man, I hope you enjoy the gifts that I gave, you even though it's just a Steam giftcard and a drawing.\n\nI wanted to thank you for being my friend dude, you are one of the most important friends that I have, you were there for me at the worst times of my life and you always made me feel better and I seriously appreciate that a lot from you.\n\nAnd I hope that even after you leave Spain to go to the UK to study we can still be in contact and even see each other some days when possible.\n\nI will always be there for you too, I will try to help you with anything man, i’m on your side.\n\nAnyways dude, i’m so happy to celebrate this party with you and with all the rest.\n-From Daniel" },
  },
];
