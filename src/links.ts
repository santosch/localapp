import { ROUTES } from "./client.ts";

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
 * What a window loads to open links to other sites in the default browser: clicks, Ctrl/Cmd-clicks
 * and middle clicks on them. If the server can't open one, it opens as it would have (a new window).
 * `localapp.openInBrowser(url)` does the same for a link the app's own script opens.
 */
export const LINKS_JS = `(() => {
  const openInBrowser = (url) =>
    fetch(${JSON.stringify(ROUTES.open)}, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: String(url) }),
    })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
      })
      .catch(() => void window.open(url, "_blank", "noopener"));
  const onClick = (event) => {
    // A handler of the app's took it already; a right click isn't one to follow.
    if (event.defaultPrevented || event.button > 1) return;
    const link = event.target instanceof Element ? event.target.closest("a[href], area[href]") : null;
    if (!link || link.hasAttribute("download")) return;
    let url;
    try {
      url = new URL(link.getAttribute("href"), document.baseURI);
    } catch {
      return;
    }
    if (url.origin === location.origin || (url.protocol !== "http:" && url.protocol !== "https:")) return;
    event.preventDefault();
    openInBrowser(url.href);
  };
  document.addEventListener("click", onClick);
  document.addEventListener("auxclick", onClick);
  window.localapp = Object.assign(window.localapp ?? {}, { openInBrowser });
})();
`;
