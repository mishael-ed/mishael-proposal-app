// Signed session cookie using Web Crypto, so it works in proxy.ts and route handlers alike.
// Value format: "<email>.<expiry-ms>.<hex hmac>". The role is looked up on every request, so
// removing or changing an account takes effect immediately.

export const SESSION_COOKIE = "proposal_session";
export const SESSION_TTL_MS = 12 * 3600 * 1000;

const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// "." separates the parts, so it has to be escaped inside the email.
const encodeEmail = (e: string) => encodeURIComponent(e).replace(/\./g, "%2E");

export async function signSession(secret: string, email: string, now = Date.now()): Promise<string> {
  const data = `${encodeEmail(email)}.${now + SESSION_TTL_MS}`;
  return `${data}.${await hmac(secret, data)}`;
}

/** The signed-in email, or null if the cookie is missing, tampered with or expired. */
export async function verifySession(secret: string, value: string | undefined, now = Date.now()): Promise<string | null> {
  if (!value) return null;
  const [email, exp, sig] = value.split(".");
  if (!email || !exp || !sig || !/^\d+$/.test(exp) || Number(exp) < now) return null;
  const expected = await hmac(secret, `${email}.${exp}`);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0 ? decodeURIComponent(email) : null;
}
