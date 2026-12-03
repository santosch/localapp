/**
 * For the app's pages, in the browser: `@santosch/localapp/browser`. Links to other sites open in
 * the default browser. The app's window is a Chromium app window (`--app`), which opens a link's new
 * window as a tab of its own browser — Chrome, say, when the default is Firefox — and a plain click
 * on a link would take the app's window itself away. So links go to the server, and the server
 * hands them to the system.
 *
 * ```ts
 * import { openLinksInBrowser } from "@santosch/localapp/browser";
 * const stop = openLinksInBrowser();
 * ```
 *
 * Without a bundler, the server serves the same as a script: `<script src="/__localapp/links.js">`.
 */
import { ROUTES } from "./routes.ts";

/**
 * All of it, in one function that uses nothing from outside itself: the server serves its source
 * as `/__localapp/links.js` too. Keep it so — no imports, no names of this module in here.
 */
export function linkOpener(route: string) {
  /** Opens a link in the default browser; if the server can't, as a new window, as it would have. */
  const openInBrowser = (url: string | URL): Promise<void> =>
    fetch(route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: String(url) }),
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
      })
      .catch(() => void window.open(url, "_blank", "noopener"));

  const onClick = (event: MouseEvent) => {
    // A handler of the app's took it already (or a second copy of this one); a right click isn't one to follow.
    if (event.defaultPrevented || event.button > 1) return;
    const link = event.target instanceof Element ? event.target.closest("a[href], area[href]") : null;
    if (!link || link.hasAttribute("download")) return;
    let url: URL;
    try {
      url = new URL(link.getAttribute("href") ?? "", document.baseURI);
    } catch {
      return;
    }
    if (url.origin === location.origin || (url.protocol !== "http:" && url.protocol !== "https:")) return;
    event.preventDefault();
    void openInBrowser(url.href);
  };

  /** Clicks, Ctrl/Cmd-clicks and middle clicks on links to other sites: the function that stops it. */
  const openLinksInBrowser = (): (() => void) => {
    document.addEventListener("click", onClick);
    document.addEventListener("auxclick", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("auxclick", onClick);
    };
  };

  return { openInBrowser, openLinksInBrowser };
}

const opener = linkOpener(ROUTES.open);

/**
 * Opens a link in the default browser, through the app's server (`http` and `https` links). If the
 * server can't, the link opens as a new window, as `window.open` would.
 */
export const openInBrowser: (url: string | URL) => Promise<void> = opener.openInBrowser;

/**
 * Has clicks, Ctrl/Cmd-clicks and middle clicks on links to other sites open them in the default
 * browser. The app's own links, downloads, other schemes and links a handler of the app's took stay
 * as they are. Returns the function that stops it (a React effect's cleanup, say).
 */
export const openLinksInBrowser: () => () => void = opener.openLinksInBrowser;
