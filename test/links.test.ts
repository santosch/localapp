import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { ROUTES } from "../src/client.ts";
import { LINKS_JS, webLink } from "../src/links.ts";

/** Just enough of a page for `links.js`: links, clicks, fetch and window.open, as they were called. */
function page(answer: { ok: boolean } | "unreachable" = { ok: true }) {
  class Element {
    readonly link: Record<string, string> | null;
    constructor(link: Record<string, string> | null) {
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
  const handlers: Record<string, ((event: object) => void)[]> = {};
  const posted: string[] = [];
  const windows: string[] = [];
  const window: { open: (url: string) => void; localapp?: { openInBrowser: (url: string) => Promise<void> } } = {
    open: (url) => void windows.push(url),
  };
  runInNewContext(LINKS_JS, {
    Element,
    URL,
    JSON,
    String,
    Error,
    Object,
    window,
    location: { origin: "http://127.0.0.1:4520" },
    document: {
      baseURI: "http://127.0.0.1:4520/reviews/7",
      addEventListener: (type: string, handler: (event: object) => void) => (handlers[type] ??= []).push(handler),
    },
    fetch: async (url: string, init: { body: string }) => {
      expect(url).toBe(ROUTES.open);
      posted.push((JSON.parse(init.body) as { url: string }).url);
      if (answer === "unreachable") throw new TypeError("fetch failed");
      return answer;
    },
  });
  /** Clicks a link with these attributes (none: something else); whether the page let it be followed. */
  const click = async (link: Record<string, string> | null, init: { button?: number; type?: string } = {}) => {
    let followed = true;
    const event = {
      target: new Element(link),
      button: init.button ?? 0,
      defaultPrevented: false,
      preventDefault: () => (followed = false),
    };
    for (const handler of handlers[init.type ?? "click"] ?? []) handler(event);
    await new Promise((done) => setTimeout(done, 0));
    return followed;
  };
  return { click, posted, windows, window };
}

describe("links from the app's window", () => {
  it("opens links to other sites in the default browser — clicks and middle clicks", async () => {
    const { click, posted, windows } = page();
    expect(await click({ href: "https://github.com/santosch/localapp" })).toBe(false);
    expect(await click({ href: "http://example.com/x" }, { button: 1, type: "auxclick" })).toBe(false);
    expect(posted).toEqual(["https://github.com/santosch/localapp", "http://example.com/x"]);
    expect(windows).toEqual([]);
  });

  it("leaves the app's own links, other schemes, downloads, right clicks and the rest alone", async () => {
    const { click, posted } = page();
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
      const { click, windows } = page(answer);
      await click({ href: "https://example.com/" });
      expect(windows).toEqual(["https://example.com/"]);
    }
  });

  it("gives the app's own script localapp.openInBrowser()", async () => {
    const { posted, window } = page();
    await window.localapp?.openInBrowser("https://example.com/docs");
    expect(posted).toEqual(["https://example.com/docs"]);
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
