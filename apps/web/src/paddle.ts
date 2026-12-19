/**
 * Paddle.js v2, loaded on demand from Paddle's CDN (they require it be loaded
 * from there, not bundled). Checkout opens as an overlay over the app.
 */
type PaddleEvent = { name?: string; data?: unknown };
interface PaddleJs {
  Environment: { set: (env: "sandbox") => void };
  Initialize: (opts: { token: string; eventCallback?: (e: PaddleEvent) => void; checkout?: { settings?: Record<string, unknown> } }) => void;
  Checkout: { open: (opts: Record<string, unknown>) => void; close: () => void };
}
declare global {
  interface Window {
    Paddle?: PaddleJs;
  }
}

const SRC = "https://cdn.paddle.com/paddle/v2/paddle.js";
let loading: Promise<PaddleJs> | null = null;
let listener: ((e: PaddleEvent) => void) | null = null;

/** Loads and initialises Paddle.js once per page. Events go to the latest `onEvent`. */
export function loadPaddle(cfg: { environment: "sandbox" | "production"; clientToken: string }, onEvent?: (e: PaddleEvent) => void): Promise<PaddleJs> {
  listener = onEvent ?? listener;
  loading ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    script.onload = () => {
      const P = window.Paddle;
      if (!P) return reject(new Error("Paddle didn't load"));
      if (cfg.environment === "sandbox") P.Environment.set("sandbox");
      P.Initialize({ token: cfg.clientToken, eventCallback: (e) => listener?.(e) });
      resolve(P);
    };
    script.onerror = () => {
      loading = null;
      reject(new Error("Couldn't load the checkout. Check the connection and try again."));
    };
    document.head.appendChild(script);
  });
  return loading;
}
