/**
 * Password rules, following NIST SP 800-63B-4 (2025):
 * - at least 15 characters, because a password is the only sign-in factor
 *   (no MFA yet); up to 128, so long passphrases work;
 * - no composition rules (no forced symbols, digits or capitals);
 * - every character allowed, spaces and emoji included;
 * - reject passwords that are common, guessable patterns, or built from
 *   the account's own details or the product's name.
 * The API also rejects passwords found in known breaches (see the API's
 * breach check). Shared by the API and the web and mobile sign-up forms.
 */

export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;

export interface PasswordContext {
  email?: string;
  name?: string;
  teamName?: string;
}

export interface PasswordCheck {
  ok: boolean;
  /** Plain-language reasons the password can't be used; empty when ok. */
  problems: string[];
  /** 0 (empty) to 4 (strong), for a meter. Below 3 is never ok. */
  strength: 0 | 1 | 2 | 3 | 4;
  label: "" | "Too short" | "Weak" | "Fair" | "Good" | "Strong";
}

/** Count characters the way a person does (an emoji is one). */
export const passwordLength = (pw: string) => [...pw.normalize("NFKC")].length;

// Common passwords and phrases that are 15+ characters or become so when
// repeated; shorter ones fail the length rule anyway.
const COMMON = [
  "password", "passw0rd", "p@ssword", "p@ssw0rd", "letmein", "welcome", "admin", "administrator", "iloveyou", "qwerty",
  "qwertyuiop", "asdfghjkl", "zxcvbnm", "monkey", "dragon", "football", "baseball", "superman", "batman", "sunshine",
  "princess", "trustno1", "master", "shadow", "starwars", "whatever", "changeme", "default", "secret", "abc123",
  "correcthorsebatterystaple", "thequickbrownfoxjumpsoverthelazydog", "passwordpassword", "mypasswordis", "thisismypassword",
  "ilovemyfamily", "iloveyouforever", "letmeinnow", "openthedoor", "helloworld", "goodmorning", "happybirthday",
];
const CONTEXT_WORDS = ["rigg", "riggstudio", "riggsurvey", "survey", "signal", "rayon"];
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz"];

const squash = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[@4]/g, "a")
    .replace(/3/g, "e")
    .replace(/[1!|]/g, "i")
    .replace(/0/g, "o")
    .replace(/[$5]/g, "s")
    .replace(/7/g, "t")
    .replace(/[^a-z]/g, "");

/** Length of the password once runs of a sequence (abcd, 4321, qwerty) are collapsed. */
function withoutSequences(pw: string) {
  const s = pw.toLowerCase();
  let kept = 0;
  let run = 0;
  for (let i = 0; i < s.length; i++) {
    const a = s[i - 1];
    const b = s[i]!;
    const inSequence =
      a !== undefined &&
      (b.charCodeAt(0) - a.charCodeAt(0) === 1 ||
        b.charCodeAt(0) - a.charCodeAt(0) === -1 ||
        b === a ||
        ROWS.some((r) => r.includes(a + b) || r.includes(b + a)));
    run = inSequence ? run + 1 : 0;
    if (run < 2) kept++;
  }
  return kept;
}

/** Shortest unit that the password repeats, e.g. "abcabcabc" → 3. */
function repeatUnit(pw: string) {
  for (let n = 1; n <= pw.length / 2; n++) {
    if (pw.length % n === 0 && pw.slice(0, n).repeat(pw.length / n) === pw) return n;
  }
  return pw.length;
}

export function checkPassword(pw: string, ctx: PasswordContext = {}): PasswordCheck {
  const len = passwordLength(pw);
  if (len === 0) return { ok: false, problems: [`Use at least ${PASSWORD_MIN} characters.`], strength: 0, label: "" };
  const problems: string[] = [];
  if (len < PASSWORD_MIN) problems.push(`Use at least ${PASSWORD_MIN} characters (${len} so far). A short phrase is easiest to remember.`);
  if (len > PASSWORD_MAX) problems.push(`Use at most ${PASSWORD_MAX} characters.`);

  const plain = squash(pw);
  const personal = [ctx.email?.split("@")[0], ...(ctx.name ?? "").split(/\s+/), ctx.email, ctx.name, ctx.teamName, ...(ctx.teamName ?? "").split(/\s+/)]
    .map((w) => squash(w ?? ""))
    .filter((w) => w.length >= 3);
  let rest = plain;
  for (const w of [...COMMON, ...CONTEXT_WORDS, ...personal].sort((a, b) => b.length - a.length)) rest = rest.split(w).join("");

  if (COMMON.includes(plain) || (plain.length > 0 && repeatUnit(plain) < plain.length && COMMON.includes(plain.slice(0, repeatUnit(plain)))))
    problems.push("This is a commonly used password. Pick something less predictable.");
  else if (repeatUnit(pw) <= 4) problems.push("Avoid repeating the same characters.");
  else if (withoutSequences(pw) < 8) problems.push("Avoid sequences like abcd, 1234 or qwerty.");
  else if (personal.some((w) => plain.includes(w)) && rest.length < 10) problems.push("Don't build it from your name, email or company.");
  else if (rest.length < 6 && plain.length >= 6) problems.push("Avoid common words and the app's name on their own.");

  // Strength for the meter: length matters most; variety adds a little.
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z\d]/].filter((r) => r.test(pw)).length;
  const words = pw.trim().split(/[\s\-_.]+/).filter((w) => w.length >= 3).length;
  let strength: PasswordCheck["strength"] = len < PASSWORD_MIN ? 1 : 2;
  if (problems.length === 0) strength = len >= 24 || (len >= 18 && (kinds >= 3 || words >= 4)) ? 4 : 3;
  const label = (["", "Too short", "Weak", "Good", "Strong"] as const)[strength] ?? "";
  return { ok: problems.length === 0, problems, strength, label: len < PASSWORD_MIN ? "Too short" : problems.length ? "Weak" : label };
}
