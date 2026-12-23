import { linkEmail, type Mail } from "./mail";

const SITE = "https://rigg.design";

/** The one email after sign-up: back to their design, the phone app, and where help is. */
export function welcomeEmail(p: { to: string; name: string; designPath: string | null; appUrl: string }): Mail {
  const app = p.appUrl.replace(/\/+$/, "");
  return linkEmail({
    to: p.to,
    name: p.name,
    subject: p.designPath ? "Your first design is ready in RiggStudio" : "Welcome to RiggStudio",
    intro: p.designPath
      ? "Your first room is drawn and wired as a finished example. Open it, put in the products and prices you use, and the bill of materials follows."
      : "RiggStudio takes an AV project from the site survey to the drawing, the bill of materials and the proposal. Start with a template: it opens as a finished design you can change.",
    button: p.designPath ? "Open your design" : "Open RiggStudio",
    url: `${app}${p.designPath ?? "/"}`,
    links: [
      { label: "Get Rigg Survey", url: `${SITE}/download`, note: "Draw the room on site with your phone. It works offline." },
      { label: "Visit the help center", url: `${SITE}/help`, note: "Short guides to every step, with pictures." },
    ],
    outro: "Questions? Reply to this email and we'll help.",
  });
}
