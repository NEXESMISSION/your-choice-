// NOBODY SAW ANYTHING — v3 script: short punchy beats + something for the class to do every ~2 minutes.
// Each item is either a SCENE (beats only) or an INTERACTION the phones answer:
//   choice  — story decision (hidden complicity points; majority decides) · hotseat/rapid variants
//   poll    — no right answer (outfit, cake, "who did it?" predictions)
//   quiz    — one right answer (fastest finger); duel:true = two students face off; team:true = Red vs Blue
//   tap     — tap the clue on the image (spot = target rectangle, 0..1 coordinates)
//   leak, jury, last, footage, reveal, sherlock, montage, board, detboard, flip, awards, post, end — special steps
// Beat fields: html, who (voice for quoted dialogue), img, sfx, music, card, shock, cctv, ts, big, glitch, cake, hold.
import { CHAPTERS, WARM, JURY, OUTFITS, suspectLine, suspectImg, br } from "./story.js";
import * as B from "./beats.js";

const ch = (n) => CHAPTERS.find((c) => c.n === n);
const card = (kicker, title, img, extra = {}) => ({ html: `${kicker}<br><span class="card-title">${title}</span>`, say: `${kicker}. ${title}.`, card: true, img, sfx: "whoosh", ...extra });
const SUSPECTS = ["Sami", "Nour", "Someone from outside", "Meriem (you)"];

export const SCRIPT = [
  // ------------------------------------------------------------ opening
  { id: "rules", k: "scene", music: "lobby", label: "Rules", note: "Read fast. The practice round teaches the tap game.", beats: [
    { html: "Tonight, you are all one person: <b>Meriem</b>.", card: true, img: "K0" },
    { html: "Vote on your phone. The majority decides what Meriem does.", img: "K0" },
    { html: "Some rounds are games: be fast, be right, win points.", img: "K0" },
    { html: "You're split into two teams: <b style='color:#ff5a5f'>🔴 Red</b> and <b style='color:#5aa9ff'>🔵 Blue</b>. Check your phone.", say: "You're split into two teams. Red and Blue. Check your phone.", img: "K0" },
    { html: "And sometimes… the screen picks <b>one</b> of you.", img: "K0", sfx: "riser" },
  ] },
  { id: "tap0", k: "tap", practice: true, label: "Practice: tap the clue", img: "K0", spot: { x0: 0.11, y0: 0.73, x1: 0.46, y1: 0.97 }, pts: 0, music: "lobby",
    q: "Practice round! Find the broken bracelet. Tap it on your phone.",
    found: [{ html: "Easy. <b>Remember that bracelet.</b>", img: "K0", sfx: "stinger" }],
    note: "Practice only (no points). Students learn to tap on the picture. The bracelet matters later." },

  // ------------------------------------------------------------ the party
  { id: "party", k: "scene", music: "party", label: "The party", beats: [
    card("Saturday, 9 PM", "The Party", "P1"),
    { html: "Gammarth. Your parents are in Paris. The villa is all yours.", img: "N_VILLA" },
    { html: "It's your 21st birthday. Forty people said they'd come.", img: "P1" },
    { html: "Nine actually came. Classic.", img: "N_FEW" },
  ] },
  { id: "outfit", k: "poll", label: "Party vote: the outfit", music: "party", img: "P1",
    q: WARM[0].q, opts: WARM[0].opts, w: WARM[0].w, fx: WARM[0].fx,
    result: (v, i) => WARM[0].out ? B.warmOutBeats(0, i) : [],
    note: "Secret: the outfit comes back in the CCTV footage. Don't mention it again." },
  { id: "findnour", k: "tap", label: "Tap: find Nour", img: "P1", spot: { x0: 0.26, y0: 0.16, x1: 0.48, y1: 0.84 }, pts: 250, music: "party",
    q: "Nour films EVERYTHING for her stories. Find her! Tap her.",
    found: [{ html: "<b>NOUR:</b> “Smile! You're going on my story!”", img: "P1" }] },
  { id: "cake", k: "poll", short: "skip", label: "Party vote: the cake", music: "party", img: "P3@",
    q: WARM[1].q, opts: WARM[1].opts, w: WARM[1].w, result: (v, i) => B.warmOutBeats(1, i) },

  // ------------------------------------------------------------ prologue
  { id: "midnight", k: "scene", music: "party-muffled", label: "Midnight → the body", beats: [
    { html: "Midnight. The kitchen.", img: "PR1" },
    { html: "<b>YASSINE:</b> “You owe me 400 dinars, Sami. Since March!”", img: "N_YASSINE" },
    { html: "<b>SAMI:</b> “I SAID I'll pay you!”", img: "N_SAMISHOUT" },
    { html: "Sami storms out. The door slams.", img: "PR2", sfx: "whoosh" },
    { html: "You go up to the rooftop for some air.", img: "PR3@" },
    { html: "The wind is cold.", img: "N_WIND" },
    { html: "And then —", img: null, music: "silence", hold: 1600 },
    { html: "<b>SUNDAY. 7:40 AM.</b>", img: "PR4", sfx: "boom", music: "dread" },
    { html: "Nour is screaming.", img: "PR4" },
    { html: "Yassine is lying at the bottom of the back stairs.", img: "PR5" },
    { html: "He isn't moving.", img: "N_HAND", hold: 1400 },
    { html: "You are <b>Meriem</b>. Your house. Your party. Your friend.", img: "N_MERIEMDOOR" },
  ] },

  // ------------------------------------------------------------ chapter 1
  { id: "ch1", k: "scene", music: "morning", label: "Ch 1 · Ten Minutes", beats: [
    card("Chapter 1", "Ten Minutes", "C1"),
    { html: "Nour called the police. They'll be here in ten minutes.", img: "C1" },
    { html: "Sami is back. Still in last night's jersey. Pacing.", img: "N_SAMIBACK" },
    { html: "The rooftop is a disaster. Bottles. Broken glass.", img: "N_ROOFMESS" },
    { html: "Ten minutes.", img: "N_CLOCK", sfx: "tick" },
  ] },
  { id: "c1", k: "choice", n: 1, music: "vote", label: "Ch 1 · vote" },

  // ------------------------------------------------------------ chapter 2
  { id: "ch2", k: "scene", music: "tension", label: "Ch 2 · The Inspector", beats: [
    card("Chapter 2", "The Inspector", "C2"),
    { html: "Inspector <b>Amira Ben Salah</b>. Calm voice. Small notebook.", img: "C2" },
    { html: "The medical examiner whispers something to her.", img: "N_EXAMINER" },
    { html: "<b>INSPECTOR:</b> “He fell down the back stairs. But he didn't die right away.”", img: "N_STAIRS" },
    { html: "<b>INSPECTOR:</b> “He was alive until two, maybe four. An ambulance could have saved him.”", img: "N_AMBULANCE" },
    { html: (v) => br(v, v.rooftop, "<b>INSPECTOR:</b> “And someone cleaned the rooftop this morning. Interesting.”", "<b>INSPECTOR:</b> “We found broken glass up there. And these.” A small bag of <b>white beads</b>.", "the class cleaned the rooftop"), img: (v) => (v.rooftop ? "N_ROOFCLEAN" : "N_INSPECTORROOF") },
    { html: "<b>INSPECTOR:</b> “Your house, Meriem. Who saw Yassine last?”", img: "N_INSPECTORCLOSE" },
  ] },
  { id: "c2", k: "choice", n: 2, music: "vote", label: "Ch 2 · vote" },
  { id: "samihand", k: "tap", label: "Tap: what's wrong with Sami?", img: "C2S", spot: { x0: 0.32, y0: 0.62, x1: 0.58, y1: 0.99 }, pts: 250, music: "tension",
    q: "Everyone is staring at Sami. What's suspicious? Tap it!",
    found: [{ html: "His knuckles are bandaged. He hit something last night.", img: "C2S" }, { html: "Or <b>someone</b>.", img: "C2S", sfx: "stinger" }] },
  { id: "guess1", k: "poll", guess: 1, label: "Prediction: who did it?", music: "tension", img: "C2S",
    q: "Detectives, your first guess: who killed Yassine?", opts: SUSPECTS, w: [6, 2, 2, 1],
    result: (v, i, counts) => [{ html: `Most of you suspect: <b>${SUSPECTS[i]}</b>.`, img: "C2S" }, { html: "We'll come back to this.", img: "C2S", sfx: "riser" }],
    note: "Remember this result: it pays off right after the twist." },
  { id: "board1", k: "board", n: 1, label: "🏆 Top detectives" },

  // ------------------------------------------------------------ chapter 3
  { id: "ch3", k: "scene", music: "tension", label: "Ch 3 · Who's Lying?", beats: [
    card("Chapter 3", "Who's Lying?", "C3"),
    { html: "Late morning. The Inspector reads you two statements.", img: "C3" },
    { html: "<b>SAMI:</b> “We argued. Just words. I left at 12:30. I never came back.”", img: "N_SAMISTATEMENT" },
    { html: "<b>NOUR:</b> “I was inside all night. Bed at two. I didn't hear a thing.”", img: "N_NOURSTATEMENT" },
    { html: "<b>INSPECTOR:</b> “One of them is lying. Maybe both. You know them, Meriem.”", img: "C3" },
  ] },
  { id: "c3", k: "choice", n: 3, music: "vote", label: "Ch 3 · vote" },
  { id: "q_time", k: "quiz", label: "Fastest finger", music: "rapid", img: "C3S",
    q: "⚡ Fastest finger! What time was Sami's phone outside your gate?", opts: ["00:31", "01:12", "01:50", "07:40"], correct: 2, pts: 200,
    explain: [{ html: "<b>01:50.</b> While Yassine was lying in the garden, twenty metres away.", img: "C6F" }] },
  { id: "duel1", k: "quiz", duel: true, label: "⚔️ Duel", music: "rapid", img: "C3S",
    q: "⚔️ DUEL! If Sami punched Yassine at midnight, in law that punch is…", opts: ["Murder", "Assault", "Nothing, they're friends", "Self-defence"], correct: 1, pts: 200,
    explain: [{ html: "<b>Assault.</b> Hitting someone is a crime on its own, even between friends.", img: "C3S" }, { html: "But did the punch kill him? Keep that question.", img: "C3S" }],
    note: "Two random students are on screen. Everyone else answers too, for points." },

  // ------------------------------------------------------------ chapter 4
  { id: "ch4", k: "scene", music: "morning", label: "Ch 4 · The Bracelet", beats: [
    card("Chapter 4", "The Bracelet", "C4"),
    { html: "Noon. Nour sits next to you with two coffees.", img: "C4" },
    { html: "She's quiet. Too quiet.", img: "N_NOURQUIET" },
    { html: "<b>NOUR:</b> “Meriem… where's your bracelet? The white one I gave you.”", img: "C4" },
    { html: "<b>NOUR:</b> “You had it at one o'clock. It's in all my videos.”", img: "N_NOURVIDEO" },
  ] },
  { id: "wrist", k: "tap", label: "Tap: what is Nour looking at?", img: "C4", spot: { x0: 0.40, y0: 0.74, x1: 0.66, y1: 0.99 }, pts: 250, music: "tension",
    q: "Nour is staring at something on your arm. Tap it.",
    found: [{ html: "A fresh scratch. Long. Red.", img: "C4" }, { html: "Like someone grabbed your wrist… and held on.", img: "C4", sfx: "stinger" }] },
  { id: "c4", k: "choice", n: 4, music: "vote", label: "Ch 4 · 🔥 hot seat",
    pre: [{ html: "Then Nour turns to the class… and points at <b>one of you</b>.", img: "C4", sfx: "riser" }] },

  // ------------------------------------------------------------ chapter 5
  { id: "board2", k: "board", n: 2, short: "skip", label: "🏆 Top detectives" },
  { id: "ch5", k: "scene", music: "tension", label: "Ch 5 · The Confession", beats: [
    card("Chapter 5", "The Confession", "C5"),
    { html: "3 PM. The Inspector questions Sami in the garden.", img: "C5" },
    { html: "He's crying.", img: "N_SAMICRY" },
    { html: "Then he walks inside. The room goes silent.", img: "C5S" },
    { html: "<b>SAMI:</b> “It was me. I hit him at midnight. He fell against the fridge.”", img: "C5S" },
    { html: "<b>SAMI:</b> “I came back at two. I stood outside like a coward. If I'd gone in… I killed him.”", img: "C6F" },
    { html: "<b>INSPECTOR:</b> “Meriem, you were in the kitchen. Is that what happened?”", img: "N_INSPECTORCLOSE" },
  ] },
  { id: "c5", k: "choice", n: 5, music: "vote", label: "Ch 5 · vote" },
  { id: "team1", k: "quiz", team: true, short: "skip", label: "🔴🔵 Team battle", music: "rapid", img: "C5S",
    q: "🔴🔵 TEAM BATTLE! Sami confessed. Is a confession enough to convict him?", opts: ["Yes, he said it himself", "No, it must match the evidence", "Only if he cries", "Only if Meriem agrees"], correct: 1, pts: 150,
    explain: [{ html: "A confession is <b>not proof</b> on its own. It has to match the facts.", img: "C5S" }, { html: "And the facts say: Yassine was alive at 2 AM. Sami's punch didn't kill him.", img: "C5S" }],
    note: "Each phone shows its team. The winning team gets a bonus." },
  { id: "leak", k: "leak", label: "🤫 The secret", music: "vote" },

  // ------------------------------------------------------------ chapter 6
  { id: "ch6", k: "scene", music: "night", label: "Ch 6 · The Buzzing Bag", beats: [
    card("Chapter 6", "The Buzzing Bag", "C6"),
    { html: "Evening. You go up to your room to change.", img: "N_BEDROOM" },
    { html: "Something is buzzing in your bag.", img: "N_BAGBUZZ", sfx: "buzz" },
    { html: "Yassine's phone. 7% battery. 23 missed calls from his mother.", img: "C6" },
    { html: "And a yellow note: <b style='color:var(--red)'>I SAW YOU.</b>", img: "N_NOTE", sfx: "stinger" },
    { html: "“Someone put this here,” you whisper. “Someone wants me to look guilty.”", who: "meriem", img: "N_MIRROR" },
  ] },
  { id: "c6", k: "choice", n: 6, music: "vote", label: "Ch 6 · vote" },
  { id: "guess2", k: "poll", guess: 2, short: "skip", label: "Prediction: last guess", music: "tension", img: "C6S",
    q: "Last chance, detectives: who killed Yassine?", opts: SUSPECTS, w: [5, 3, 2, 2],
    result: (v, i) => [{ html: `Your final answer: <b>${SUSPECTS[i]}</b>.`, img: "C6S" }] },
  { id: "board3", k: "board", n: 3, label: "🏆 Top detectives (last time)" },

  // ------------------------------------------------------------ chapter 7
  { id: "ch7", k: "scene", music: "tension", label: "Ch 7 · The Arrest", beats: [
    card("Chapter 7", "The Arrest", "C7"),
    { html: "10 PM. Everyone in the living room.", img: "C7" },
    { html: "<b>INSPECTOR:</b> “I'm making an arrest tonight.”", img: "N_ARREST" },
    { html: "<b>INSPECTOR:</b> “Meriem, you've helped me all day. Give me one name.”", img: "N_INSPECTORCLOSE" },
    { html: (v) => suspectLine(v), who: "sami", img: (v) => suspectImg(v) },
  ] },
  { id: "c7", k: "choice", n: 7, music: "rapid", label: "Ch 7 · final vote" },

  // ------------------------------------------------------------ finale
  { id: "footage", k: "footage", label: "Finale: the footage", music: "cctv" },
  { id: "reveal", k: "reveal", label: "Finale: MERIEM", music: "twist" },
  { id: "sherlock", k: "sherlock", label: "Who suspected Meriem?", music: "twist-low" },
  { id: "montage", k: "montage", label: "What you did today", music: "twist-low" },
  { id: "last", k: "choice", n: 8, music: "rapid", label: "Last choice" },
  { id: "detboard", k: "detboard", label: "🧠 Best detectives", music: "board" },
  { id: "flip", k: "flip", label: "The flip ⛓", music: "flip" },
  { id: "awards", k: "awards", label: "Awards + charge sheets", music: "board" },
  { id: "post", k: "post", label: "🎞 Post-credits", music: "post" },
  { id: "jury0", k: "jury", j: 0, label: "⚖️ Jury vote: the push", music: "verdict" },
  { id: "jury1", k: "jury", j: 1, short: "skip", label: "⚖️ Jury vote: Nour", music: "verdict" },
  { id: "jury2", k: "jury", j: 2, label: "⚖️ Jury vote: you", music: "verdict" },
  { id: "end", k: "end", label: "The end", music: "post" },
];

// The final choice, after the reveal (chapter "8" for scoring/charge sheets).
export const LAST = {
  n: 8, title: "Last Choice", clock: "22:30", mode: "rapid",
  q: "The Inspector is looking at you. Last choice.",
  opts: [
    { t: "Confess everything.", p: 0, type: "HONEST", crime: null, reveal: "At the very end, you told the truth.",
      out: [{ html: "You tell her everything. The money. The rooftop. The push.", img: "N_CONFESS" }, { html: "Confessing and cooperating can <b>reduce</b> a sentence. It never erases the crime.", img: "M1" }] },
    { t: "Run for the car.", p: 400, type: "EVIDENCE", crime: "Fleeing justice", reveal: "You ran.",
      out: [{ html: "You run. You make it to the car. Your hands are shaking.", img: "N_RUN" }, { html: "Blue lights at the end of the street. Running away is often used as <b>evidence of guilt</b>.", img: "N_RUN", sfx: "boom" }] },
    { t: "“It was an accident!”", p: 300, type: "LIES", crime: "Lying to the police (again)", reveal: "You called it an accident.",
      out: [{ html: "“An accident?” The Inspector plays the footage again. The push. The phone. The beads.", who: "inspector", img: "F2@" }, { html: "A push at the top of the stairs is not an accident. Leaving him to die makes it worse.", img: "F2@" }] },
    { t: "“Nour knew too! She saw him alive!”", p: 300, type: "FRAMING", crime: "Accusing your best friend", reveal: "You blamed Nour.",
      out: [{ html: "Nour goes white. The Inspector turns to her. Slowly.", img: "PC2" }, { html: "For once… you might be telling the truth.", img: "PC2", sfx: "stinger" }] },
  ],
};

/** Beats shown while a choice is open (question) and after it closes (outcome + shock). */
export function choiceDef(n) {
  if (n === 8) return LAST;
  return ch(n);
}
export const CHOICE_IMG = { 1: "C1", 2: "C2", 3: "C3", 4: "C4", 5: "C5S", 6: "C6", 7: "C7", 8: "M1" };

export { SUSPECTS, OUTFITS, JURY };
