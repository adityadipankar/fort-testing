/**
 * The plain dotted canvas behind the log-in and sign-up forms, like an empty
 * flowmap. Decorative only; the dot colour comes from the map tokens so it
 * follows the theme.
 */
export function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <svg width="100%" height="100%">
        <defs>
          <pattern id="ab-dots" width="24" height="24" patternUnits="userSpaceOnUse">
            <circle className="ab-dot" cx="1" cy="1" r="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#ab-dots)" />
      </svg>
    </div>
  );
}
