/** When everything happens, in seconds. From the reveal on, every cut is on a beat of 0.7 s. */
export const DURATION = 59;
export const BEAT = 0.7;
export const SHOTS = {
  eye: [0, 4.6],
  alone: [4.6, 9.9],
  peek: [9.9, 13],
  reveal: [13, 17.2],
  day: [17.2, 24.9],
  visit: [24.9, 34],
  wound: [34, 36.8],
  worn: [36.8, 39.6],
  stiff: [39.6, 42.4],
  mind: [42.4, 47.3],
  sunrise: [47.3, 52.9],
  end: [52.9, 59],
};

/** `say` is for the voice, where the name has to be spelt the way it sounds. */
export const NARRATION = [
  { at: 0.45, text: "Don't look now." },
  { at: 1.95, text: "But someone's noticed you've been at it all day." },
  { at: 4.95, text: "Your computer sees you every single day." },
  { at: 7.65, text: "It has never once asked how you are." },
  { at: 10.75, text: "So, meet the one who does." },
  { at: 14.0, text: "Busu Busu.", say: "Boosoo Boosoo." },
  { at: 17.5, text: "It keeps you company while you work." },
  { at: 19.95, text: "And the longer you go without a break, the sleepier it gets." },
  { at: 25.5, text: "It waits for you to pause." },
  { at: 28.55, text: "Then it comes all the way over, just to ask." },
  { at: 34.15, text: "Wound up? You breathe together." },
  { at: 36.95, text: "Worn out? It turns down the lights." },
  { at: 39.75, text: "Stiff? You both get up." },
  { at: 42.5, text: "And whatever's on your mind," },
  { at: 44.05, text: "it eats." },
  { at: 47.8, text: "You give most of your day to a screen." },
  { at: 50.45, text: "Busu Busu gives some of it back.", say: "Boosoo Boosoo gives some of it back." },
  { at: 53.5, text: "Go on. Take a break." },
];
