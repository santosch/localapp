import { linkOpener } from "./browser.ts";
import { ROUTES } from "./routes.ts";

/**
 * Links to other sites, from the app's window to the default browser. The window is a Chromium app
 * window (`--app`), which opens a link's new window as a tab of its own browser — Chrome, say, when
 * the default is Firefox — and a plain click on a link would take the app's window itself away. So
 * the window's script hands such links to the server, and the server to the system.
 */

/** The link a window asks to open (`{ "url": … }`), normalised — or null: only http and https links open. */
export function webLink(body: string): string | null {
  try {
    const { url } = JSON.parse(body) as { url?: unknown };
    if (typeof url !== "string") return null;
    const link = new URL(url);
    return link.protocol === "http:" || link.protocol === "https:" ? link.href : null;
  } catch {
    return null;
  }
}

/**
 * What a window loads to open links to other sites in the default browser, without a bundler: the
 * browser module's code (`linkOpener`, its own source), started, with `localapp.openInBrowser(url)`
 * for links the app's own script opens.
 */
export const LINKS_JS = `(() => {
  const { openInBrowser, openLinksInBrowser } = (${linkOpener.toString()})(${JSON.stringify(ROUTES.open)});
  openLinksInBrowser();
  window.localapp = Object.assign(window.localapp ?? {}, { openInBrowser });
})();
`;
