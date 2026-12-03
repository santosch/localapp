import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openInBrowser, openLinksInBrowser } from "../src/browser.ts";
import { ROUTES } from "../src/client.ts";
import { LINKS_JS, webLink } from "../src/links.ts";

type Answer = { ok: boolean } | "unreachable";
type Link = Record<string, string> | null;

/** Just enough of a page: links, clicks, fetch and window.open, as they were called. */
function fakePage(answer: Answer) {
  class Element {
    readonly link: Link;
    constructor(link: Link) {
      this.link = link;
    }
    closest(selector: string) {
      if (!selector.startsWith("a[href]") || !this.link) return null;
      const attributes = this.link;
      return {
        getAttribute: (name: string) => attributes[name] ?? null,
        hasAttribute: (name: string) => name in attributes,
      };
    }
  }
  const handlers: Record<string, Set<(event: object) => void>> = {};
  const posted: string[] = [];
  const windows: string[] = [];
  const window: { open: (url: string) => void; localapp?: { openInBrowser: (url: string) => Promise<void> } } = {
    open: (url) => void windows.push(url),
  };
  const globals = {
    Element,
    window,
    location: { origin: "http://127.0.0.1:4520" },
    document: {
      baseURI: "http://127.0.0.1:4520/reviews/7",
      addEventListener: (type: string, handler: (event: object) => void) => (handlers[type] ??= new Set()).add(handler),
      removeEventListener: (type: string, handler: (event: object) => void) => handlers[type]?.delete(handler),
    },
    fetch: async (url: string, init: { body: string }) => {
      expect(url).toBe(ROUTES.open);
      posted.push((JSON.parse(init.body) as { url: string }).url);
      if (answer === "unreachable") throw new TypeError("fetch failed");
      return answer;
    },
  };
  /** Clicks a link with these attributes (none: something else); whether the page let it be followed. */
  const click = async (link: Link, init: { button?: number; type?: string } = {}) => {
    let followed = true;
    const event = {
      target: new Element(link),
      button: init.button ?? 0,
      defaultPrevented: false,
      preventDefault() {
        followed = false;
        this.defaultPrevented = true;
      },
    };
    for (const handler of handlers[init.type ?? "click"] ?? []) handler(event);
    await new Promise((done) => setTimeout(done, 0));
    return followed;
  };
  return { globals, click, posted, windows, window };
}

/** The two ways a page gets it: the script the server serves, and the module from a bundle. */
const WAYS = {
  "links.js": (answer: Answer = { ok: true }) => {
    const page = fakePage(answer);
    runInNewContext(LINKS_JS, { ...page.globals, URL, JSON, String, Error, Object });
    return { ...page, open: (url: string) => page.window.localapp!.openInBrowser(url) };
  },
  "the browser module": (answer: Answer = { ok: true }) => {
    const page = fakePage(answer);
    for (const [name, value] of Object.entries(page.globals)) vi.stubGlobal(name, value);
    openLinksInBrowser();
    return { ...page, open: openInBrowser };
  },
};

afterEach(() => void vi.unstubAllGlobals());

describe.each(Object.entries(WAYS))("links from the app's window, with %s", (_, load) => {
  it("opens links to other sites in the default browser — clicks and middle clicks", async () => {
    const { click, posted, windows } = load();
    expect(await click({ href: "https://github.com/santosch/localapp" })).toBe(false);
    expect(await click({ href: "http://example.com/x" }, { button: 1, type: "auxclick" })).toBe(false);
    expect(posted).toEqual(["https://github.com/santosch/localapp", "http://example.com/x"]);
    expect(windows).toEqual([]);
  });

  it("leaves the app's own links, other schemes, downloads, right clicks and the rest alone", async () => {
    const { click, posted } = load();
    expect(await click({ href: "/reviews/8" })).toBe(true);
    expect(await click({ href: "files?x=1" })).toBe(true);
    expect(await click({ href: "http://127.0.0.1:4520/other" })).toBe(true);
    expect(await click({ href: "mailto:me@example.com" })).toBe(true);
    expect(await click({ href: "https://example.com/report.pdf", download: "" })).toBe(true);
    expect(await click({ href: "https://example.com" }, { button: 2, type: "auxclick" })).toBe(true);
    expect(await click({ href: "http://[" })).toBe(true);
    expect(await click(null)).toBe(true);
    expect(posted).toEqual([]);
  });

  it("opens the link as it would have when the server can't", async () => {
    for (const answer of [{ ok: false }, "unreachable"] as const) {
      const { click, windows } = load(answer);
      await click({ href: "https://example.com/" });
      expect(windows).toEqual(["https://example.com/"]);
    }
  });

  it("opens a link the app's own script asks for", async () => {
    const { posted, open } = load();
    await open("https://example.com/docs");
    expect(posted).toEqual(["https://example.com/docs"]);
  });
});

describe("the browser module", () => {
  const stubbed = () => {
    const page = fakePage({ ok: true });
    for (const [name, value] of Object.entries(page.globals)) vi.stubGlobal(name, value);
    return page;
  };

  it("stops when asked (an effect's cleanup)", async () => {
    const page = stubbed();
    const stop = openLinksInBrowser();
    expect(await page.click({ href: "https://example.com/a" })).toBe(false);
    stop();
    expect(await page.click({ href: "https://example.com/b" })).toBe(true);
    expect(page.posted).toEqual(["https://example.com/a"]);
  });

  it("opens a link once, however often it's started — links.js beside it too", async () => {
    const page = stubbed();
    const stops = [openLinksInBrowser(), openLinksInBrowser()]; // React's strict mode runs an effect twice
    runInNewContext(LINKS_JS, { ...page.globals, URL, JSON, String, Error, Object });
    expect(await page.click({ href: "https://example.com/a" })).toBe(false);
    expect(page.posted).toEqual(["https://example.com/a"]);
    for (const stop of stops) stop();
  });
});

describe("the links the server opens", () => {
  it("are http and https links only, normalised", () => {
    expect(webLink(JSON.stringify({ url: "https://Example.com/a b" }))).toBe("https://example.com/a%20b");
    expect(webLink(JSON.stringify({ url: "javascript:alert(1)" }))).toBeNull();
    expect(webLink(JSON.stringify({ url: "file:///etc/passwd" }))).toBeNull();
    expect(webLink(JSON.stringify({ link: "https://example.com" }))).toBeNull();
    expect(webLink("https://example.com")).toBeNull();
  });
});
