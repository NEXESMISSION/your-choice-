// Round player avatar: selfie if we have one (and it loads), else coloured initials.
import { useState } from "react";

export type RosterEntry = { id: string; name: string; color: string; photo?: string | null };
export const initials = (n: string) => n.trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

export default function Avatar({ p, size = 48, ring }: { p?: RosterEntry | null; size?: number; ring?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const style: React.CSSProperties = { width: size, height: size, fontSize: Math.round(size * 0.38), background: p?.color || "#333", boxShadow: ring ? `0 0 0 3px ${ring}` : undefined };
  if (p?.photo && broken !== p.photo) return <span className="av" style={style}><img src={p.photo} alt="" onError={() => setBroken(p.photo!)} /></span>;
  return <span className="av" style={style}>{p ? initials(p.name) : "?"}</span>;
}
