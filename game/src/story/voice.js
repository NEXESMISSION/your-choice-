// Voice casting + text segmentation, shared by the projector (browser) and the VO generator (node).
// A beat's text is split into segments: narration (narrator voice) and quoted dialogue (character voice).

export const VOICES = {
  narrator:  { edge: "en-GB-RyanNeural",   rate: "-8%", pitch: "-2Hz", web: ["Ryan", "Christopher", "Guy", "Andrew", "Davis"], label: "" },
  meriem:    { edge: "en-US-AvaNeural",    rate: "+0%", pitch: "+0Hz", web: ["Ava", "Aria", "Jenny", "Michelle"], label: "MERIEM" },
  nour:      { edge: "en-US-EmmaNeural",   rate: "+0%", pitch: "+2Hz", web: ["Emma", "Michelle", "Jenny"], label: "NOUR" },
  sami:      { edge: "en-US-BrianNeural",  rate: "+4%", pitch: "-2Hz", web: ["Brian", "Eric", "Guy"], label: "SAMI" },
  inspector: { edge: "en-GB-SoniaNeural",  rate: "-4%", pitch: "-2Hz", web: ["Sonia", "Libby", "Hazel"], label: "INSPECTOR" },
  yassine:   { edge: "en-US-AndrewNeural", rate: "+0%", pitch: "+0Hz", web: ["Andrew", "Roger", "Guy"], label: "YASSINE" },
  examiner:  { edge: "en-GB-ThomasNeural", rate: "-4%", pitch: "-3Hz", web: ["Thomas", "George"], label: "EXAMINER" },
};

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&quot;": '"', "&#39;": "'" };

export function toPlain(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, (m) => ENTITIES[m] ?? " ")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const PREFIX = /^(SAMI|NOUR|INSPECTOR|YASSINE|MERIEM)\s*(\([^)]*\))?\s*:\s*/;

function push(out, speaker, t) {
  t = t.replace(/^[\s,;:—–-]+/, "").replace(/[\s,;:—–-]+$/, "").trim();
  if (!/[a-z0-9]/i.test(t)) return;
  const prev = out[out.length - 1];
  if (prev && prev.speaker === speaker) prev.text += " " + t;
  else out.push({ speaker, text: t });
}

/** Split a beat into voiced segments. `who` = speaker for quoted dialogue when the line doesn't say. */
export function segments(html, who) {
  let text = toPlain(html);
  if (!text) return [];
  let lineSpeaker = null;
  const m = text.match(PREFIX);
  if (m) { lineSpeaker = m[1].toLowerCase(); text = text.slice(m[0].length); }
  const out = [];
  const re = /“([^”]*)”/g;
  let i = 0, mm;
  while ((mm = re.exec(text))) {
    push(out, "narrator", text.slice(i, mm.index));
    const after = text.slice(re.lastIndex, re.lastIndex + 24).toLowerCase();
    const sp = lineSpeaker || (/^\W*you (say|whisper|ask)/.test(after) ? "meriem" : null) || who || "narrator";
    push(out, sp, mm[1]);
    i = re.lastIndex;
  }
  push(out, "narrator", text.slice(i));
  return out;
}

export function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/** File name (under /vo) of the pre-generated mp3 for a segment. */
export function voFile(seg) {
  return `${seg.speaker}-${fnv(seg.speaker + "|" + seg.text)}.mp3`;
}

/** Text actually sent to the TTS engine (small pronunciation fixes). */
export function ttsText(seg) {
  return seg.text
    .replace(/\bM\.(?=\s|$|”|,)/g, "M")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/…/g, "... ");
}
