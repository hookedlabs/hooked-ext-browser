# Browser for hooked

A [hooked](https://github.com/hookedlabs/hooked) extension. It adds a Browser tab to the sessions of
the macOS desktop app, and gives agents tools to drive it. Install it from the Store tab of the
Extensions page, or with Install from git and `https://github.com/hookedlabs/hooked-ext-browser`.

Each session has its own browser: the tab shows a WebKit page with back, reload and an address bar,
and the session's agent drives the same page. A session's browser closes, and frees its memory, once
the session is archived. The browsers share their cookies, kept across launches, so you sign in to a
site once. The tools need a session that hooked launched (it knows the session by its launch key).

## Tools

| Tool | What it does |
|---|---|
| `browser_open` | Opens a URL and waits for the page to load. |
| `browser_snapshot` | Reads the page: title, URL, headings, text, and each link, button and field with a ref such as `e12`. |
| `browser_click` | Clicks an element by its ref. |
| `browser_type` | Puts text in a field by its ref, and presses Enter with `submit`. |
| `browser_scroll` | Scrolls by a screen, or to the top or the bottom. |
| `browser_back` | Goes back. |
| `browser_screenshot` | Saves a PNG of the page under `~/.claude/hooked/browser/screenshots` and gives its path. |
| `browser_eval` | Runs JavaScript in the page and returns a JSON value. |

The tools work while the tab is not shown: the page stays loaded at its size, out of sight.

## How it works

The extension's service sends each step to the desktop app as a `browserCommand` event, and the app
answers at `POST /api/browser/result`. The steps are plain (go to a URL, run a script, take a
picture). The snapshot, click and type logic are scripts in `lib/scripts.js`. Only the macOS app has
the web view. Without it, a tool answers after 15 seconds that no app answered.

## Develop

```bash
npm test                                  # the tests (node:test)
HOOKED_CHECKOUT=../hooked npm run check   # loads the extension into a real hooked
```

## Versions

A release is a tag `vX.Y.Z` on `main`, with the same version in `extension.json`.
