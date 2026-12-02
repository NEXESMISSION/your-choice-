// End-to-end crypto between the projector (host) and each phone / the presenter remote.
// - Every phone has its own ECDH P-256 key pair; the host has one too (public key sent in every state).
//   Both sides derive the same AES-GCM key, so each phone's private data (points, hot seat, the secret leak,
//   charge sheet) is readable ONLY by that phone, and its votes can only come from that phone.
// - The remote shares the host key (?k=...) and derives an AES-GCM key from it: commands and presenter
//   notes are encrypted + authenticated, and the key itself never travels over the network.
// WebCrypto needs a secure context (https or localhost). Without it we fall back to plain messages,
// which the host only accepts when it is itself not on https (local testing).
const subtle: SubtleCrypto | undefined = (globalThis as any).crypto?.subtle;
export const CRYPTO = !!subtle;

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (bytes: Uint8Array) => { let s = ""; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export type KeyPair = { pub: JsonWebKey; priv: JsonWebKey };
export type Box = { iv: string; ct: string };

export async function genKeyPair(): Promise<KeyPair> {
  const kp = (await subtle!.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"])) as CryptoKeyPair;
  return { pub: await subtle!.exportKey("jwk", kp.publicKey), priv: await subtle!.exportKey("jwk", kp.privateKey) };
}

export async function sharedKey(privJwk: JsonWebKey, pubJwk: JsonWebKey): Promise<CryptoKey> {
  const priv = await subtle!.importKey("jwk", privJwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
  const pub = await subtle!.importKey("jwk", { kty: pubJwk.kty, crv: pubJwk.crv, x: pubJwk.x, y: pubJwk.y, ext: true }, { name: "ECDH", namedCurve: "P-256" }, false, []);
  return subtle!.deriveKey({ name: "ECDH", public: pub }, priv, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** AES-GCM key derived from a shared secret string (the presenter key). */
export async function secretKey(secret: string): Promise<CryptoKey> {
  const raw = await subtle!.digest("SHA-256", enc.encode("nsa-presenter:" + secret));
  return subtle!.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(key: CryptoKey, obj: unknown): Promise<Box> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle!.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj))));
  return { iv: b64(iv), ct: b64(ct) };
}

/** Throws if the box was not sealed with this key (= authentication). */
export async function open<T = any>(key: CryptoKey, box: Box): Promise<T> {
  const pt = await subtle!.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, key, unb64(box.ct));
  return JSON.parse(dec.decode(pt));
}

export const samePub = (a?: JsonWebKey | null, b?: JsonWebKey | null) => !!a && !!b && a.x === b.x && a.y === b.y;
