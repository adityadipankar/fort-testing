import { createHash } from "node:crypto";

/** Answers whether a password appears in known data breaches. */
export type BreachCheck = (password: string) => Promise<boolean>;

/**
 * Have I Been Pwned "range" lookup (k-anonymity): only the first 5 hex
 * characters of the password's SHA-1 leave the server, never the password or
 * its full hash. Padding hides the response size. If the service is slow or
 * down, sign-up goes ahead (fail open) rather than locking people out.
 */
export const hibpBreached: BreachCheck = async (password) => {
  const hash = createHash("sha1").update(password, "utf8").digest("hex").toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true", "User-Agent": "riggstudio-api" },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return false;
    const text = await res.text();
    for (const line of text.split("\n")) {
      const [s, count] = line.trim().split(":");
      if (s === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch {
    return false;
  }
};
