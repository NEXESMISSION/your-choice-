// Beat builders: what the projector shows/plays, one beat at a time.
// A beat = { html, who?, say?, img?, sfx?, card?, shock?, cctv?, ts?, big?, glitch?, cake? }
//  - html: text on screen
//  - who:  speaker for quoted dialogue (see voice.js); say: text to voice instead of html ("" = silent)
//  - img:  scene image id (/images/<id>.jpg), sfx: sound effect name, card: chapter title card
import { PROLOGUE, CHAPTERS, WARM, LEAK, FOOTAGE, POST, JURY, OUTFITS, val } from "./story.js";

export const RULES = [
  "Follow the story on the big screen.",
  "When a question appears, vote on your phone before the timer ends.",
  "The majority decides what Meriem does.",
  "Smart, bold moves earn Investigation Points. Fast answers earn a bonus.",
  "Watch out: sometimes the screen picks one of you.",
  "The best detectives get their face on the board.",
];

const OUTFIT_KEY = ["a", "b", "c", "d"];
export const outfitKey = (v) => OUTFIT_KEY[Math.max(0, OUTFITS.indexOf(v.outfit))];

// Speaker for quoted dialogue: per chapter, per line (l), per outcome option (o), and the end-of-chapter hook (h)
const WHO = {
  1: { l: [], o: [null, null, "sami", null], h: "nour" },
  2: { l: [null, "inspector", "inspector", "inspector"], o: ["sami", null, "nour", "meriem"], h: "examiner" },
  3: { l: [null, "sami", "nour", "inspector"], o: [null, "nour", "inspector", "inspector"], h: "sami" },
  4: { l: [null, "nour", null, null], o: ["nour", "nour", "nour", "nour"], h: null },
  5: { l: [null, null, "sami", "inspector"], o: ["sami", null, "nour", "inspector"], h: "inspector" },
  6: { l: [null, null, null, null, "meriem"], o: [null, null, null, null], h: "inspector" },
  7: { l: [null, "inspector", "sami", null], o: ["inspector", "inspector", "inspector", "inspector"], h: null },
};
const LINE_IMG = {
  1: ["C1", "C1", "C1", "C1"], 2: ["C2", "C2", "C2", "C2"], 3: ["C3", "C3", "C3", "C3"], 4: ["C4", "C4", "C4", "C4"],
  5: ["C5", "C5", "C5S", "C5S"], 6: ["C6", "C6", "C6", "C6", "C6"], 7: ["C7", "C7", "C7", "C7"],
};
const LINE_SFX = { 4: [null, null, null, "riser"], 6: [null, "buzz", null, "stinger", null], 7: [null, null, null, "tick"] };
const HOOK = {
  1: { img: "C1S", sfx: "shatter" }, 2: { img: "C2S", sfx: "boom" }, 3: { img: "C3S", sfx: "stinger" },
  4: { img: "C4", sfx: "glitch", glitch: "C4G" }, 5: { img: "N_PHONECALL", sfx: "ring" }, 6: { img: "C6S", sfx: "boom" },
};
// One picture per outcome: what the class just made Meriem do (falls back to the last picture if not generated yet)
const OUT_IMG = {
  1: ["N_SWEEP", "N_GATHER", "N_POCKETS", "N_GATEWAIT"], 2: ["N_UNDERLINE", "N_NOURCOFFEE", "N_NOURNOD", "N_WRITE"],
  3: ["N_SAMIWHITE", "N_NOURTURN", "N_BLOODTEST", "N_LAPTOP"], 4: ["N_NOURLOOK", "N_NOURQUIET", "N_NOURLOOK", "N_HANDSQUEEZE"],
  5: ["N_CUFFS", "N_CUFFS", "N_NOURICE", "N_INSPECTORCLOSE"], 6: ["N_BACKPACK", "N_THROW", "C6F", "N_STAIRSTOP"],
  7: ["N_WALKSAMI", "N_WALKNOUR", "N_VIDEO", "N_VIDEO"],
};
export const MOOD = { 1: "morning", 2: "tension", 3: "tension", 4: "morning", 5: "tension", 6: "night", 7: "tension" };

export const rulesBeats = () => [{ html: "Tonight, you are all one person. Meriem.", card: true, img: "K0" }, ...RULES.map((r) => ({ html: r, img: "K0" }))];

export const warmQuestionBeats = (w) => [{ html: WARM[w].q, img: "P1" }];
export const warmOutBeats = (w, i) => [{ html: WARM[w].out(i), img: w === 0 ? "P2" + OUTFIT_KEY[i] : "P3@", cake: w === 1 ? WARM[1].opts[i] : null, sfx: "pop" }];

const PRO_IMG = ["P1", "PR1", "PR2", "PR3@", null, "PR4", "PR5", "PR5"];
const PRO_SFX = [null, null, null, null, "cut", "boom", null, null];
export const prologueBeats = () => PROLOGUE.map((l, i) => ({ html: l, img: PRO_IMG[i], sfx: PRO_SFX[i], hold: i === 4 ? 1600 : undefined }));

export function chapterBeats(c, v) {
  const lines = c.lines(v);
  return [
    { html: `Chapter ${c.n}<br><span class="card-title">${c.title}</span>`, say: `Chapter ${c.n}. ${c.title}.`, card: true, img: LINE_IMG[c.n][0], sfx: "whoosh" },
    ...lines.map((l, i) => ({ html: l, who: WHO[c.n].l[i] ?? null, img: LINE_IMG[c.n][i] ?? LINE_IMG[c.n][0], sfx: LINE_SFX[c.n]?.[i] ?? null })),
  ];
}

export const questionBeats = (q, img) => [{ html: q, img }];

export function outcomeBeats(c, i, v) {
  const o = c.opts[i];
  const imgs = LINE_IMG[c.n];
  const beats = [{ html: val(o.out, v), who: WHO[c.n].o[i], img: OUT_IMG[c.n]?.[i] || imgs[imgs.length - 1] }];
  if (c.hook) beats.push({ html: c.hook, who: WHO[c.n].h, img: HOOK[c.n].img, sfx: HOOK[c.n].sfx, glitch: HOOK[c.n].glitch, shock: true, hold: 1500 });
  return beats;
}

export const boardBeats = (n) => [{ html: n === 3 ? "Your top detectives. For the last time." : "Your top detectives.", sfx: "riser" }];

export const leakBeats = () => [{ html: "Three of you just received a secret.", img: "LK", sfx: "buzz" }, { html: "Check your phone. Or don't.", img: "LK" }];
export function leakResultBeats(anyLeak) {
  return anyLeak
    ? [{ html: "Someone leaked it to the big screen.", sfx: "stinger", img: "LK" }, { html: LEAK.msg, who: "yassine", img: "LK" }, { html: "M.? Everyone in the room is doing the same maths.", img: "LK" }]
    : [{ html: "Nobody leaked.", img: "LK" }, { html: "Three of you knew something. Three of you stayed silent.", img: "LK" }];
}

const FOOT_IMG = ["F1", "F1G@", "F1G@", "F2@", "F2@", "F2@", "F2@", "F3", "F3"]; // F1G: the girl following him, in the outfit the class chose
export function footageBeats(v) {
  const k = outfitKey(v);
  return [
    { html: "Mr. Hedi's doorbell camera. Installed last month. It points straight at your back staircase.", img: "C6S", sfx: "static" },
    ...FOOTAGE(v).map((f, i) => ({ html: f[1], ts: f[0], img: FOOT_IMG[i] === "F3" ? "F3" + k : FOOT_IMG[i], cctv: true, sfx: i === 3 ? "boom" : null, hold: 900 })),
  ];
}

export function meriemBeats(v) {
  return [
    { html: "MERIEM", say: "Meriem.", big: true, img: "M1", sfx: "boom", hold: 1800 },
    { html: "You weren't looking for the killer.", img: "M1" },
    { html: "<b>You were looking for who saw you.</b>", img: "M1", sfx: "stinger" },
    { html: LEAK.msg, who: "yassine", img: "M1" },
    { html: "<b>M.</b> is Meriem. The club treasurer. 3,200 dinars. He went up there to give you a chance.", img: "M1" },
    { html: `The ${v.outfit}? You chose it. At the party. Remember?`, img: "P2" + outfitKey(v), sfx: "stinger", hold: 1500 },
  ];
}

export const montageLine = (clock, text) => ({ html: `<span class="t">${clock}</span> ${text}`, say: text, img: null });
export const MONTAGE_OUTRO = (honest) => [
  { html: honest ? "And every time you chose the truth… <b>she bent it.</b>" : "Not once, all day, did you choose the truth." },
  { html: "You helped her all day. Fast. Bold. Proud of your points.", sfx: "boom" },
];

export const flipBeats = () => [
  { html: "Those weren't Investigation Points.", sfx: "glitch" },
  { html: "<b>They were Complicity Points.</b>", sfx: "boom", hold: 1200 },
];
export const awardsBeats = () => [{ html: "And now… the awards.", sfx: "riser" }];

export const POST_TEXT = [
  "<b>I SAW YOU.</b> The note in your bag was Nour's.",
  "She “found the body” at 7:40. She'd known since 2:01.",
  "She asked about your bracelet. She already knew.",
  "Meriem wasn't the only one who left him there.",
  "Nobody saw anything. <b>Everybody did something.</b>",
];
export function postBeats() {
  return [
    { html: "Wait. The footage isn't over.", img: "PC1", sfx: "static", cctv: true },
    ...POST.map((f) => ({ html: f[1], ts: f[0], img: "PC1", cctv: true, hold: 900 })),
    ...POST_TEXT.map((t, i) => ({ html: t, img: "PC2", sfx: i === 0 ? "boom" : i === 4 ? "stinger" : null })),
  ];
}

export const juryQuestionBeats = (j) => [{ html: JURY[j].q, img: "V1" }];
export function juryExplainBeats(j) {
  const parts = JURY[j].explain.split(/(?<=[.?!])\s+(?=[A-Z<])/);
  return parts.map((p) => ({ html: p, img: "V1" }));
}

export const endBeats = () => [
  { html: "Nobody saw anything.", img: "K0" },
  { html: "Everybody did something.", img: "K0" },
  { html: "<b>Including you.</b>", img: "K0", sfx: "boom" },
];

export { CHAPTERS, WARM, JURY, OUTFITS };
