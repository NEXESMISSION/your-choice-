export type Voice = { edge: string; rate: string; pitch: string; web: string[]; label: string };
export type Segment = { speaker: string; text: string };
export const VOICES: Record<string, Voice>;
export function toPlain(html: string): string;
export function segments(html: string, who?: string | null): Segment[];
export function fnv(s: string): string;
export function voFile(seg: Segment): string;
export function ttsText(seg: Segment): string;
