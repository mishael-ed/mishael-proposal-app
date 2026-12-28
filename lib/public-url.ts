// The address clients are given. Pure.

const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[.*\])$/i;

/** Why this address can't be put in front of a client, or null if it can. */
export function publicUrlProblem(value: string | null | undefined): string | null {
  if (!value) return "the public address (PUBLIC_BASE_URL) isn't set";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "the public address (PUBLIC_BASE_URL) isn't a web address";
  }
  if (PRIVATE_HOST.test(url.hostname) || !url.hostname.includes(".")) return "the public address (PUBLIC_BASE_URL) points at a local or private machine";
  if (url.protocol !== "https:") return "the public address (PUBLIC_BASE_URL) must start with https://";
  return null;
}
