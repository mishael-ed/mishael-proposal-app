// Spots address typos that are still valid addresses. Pure. A hint, never a rejection.

const DOMAINS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com", "gmal.com": "gmail.com",
  "yahooo.com": "yahoo.com", "yaho.com": "yahoo.com", "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "outlok.com": "outlook.com",
};
const ENDINGS = /\.(con|cmo|ocm|comm|vom|xom|coom)$/i;

export function suggestEmail(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1).toLowerCase();
  const fixed = DOMAINS[domain] ?? (ENDINGS.test(domain) ? domain.replace(ENDINGS, ".com") : null);
  return fixed ? `${email.slice(0, at + 1)}${fixed}` : null;
}
