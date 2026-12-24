# About:Blank Lab

A small, single-page explainer for how `about:blank` tabs work, with a launcher for opening any link inside one.

**Live page:** https://just-rice.github.io/about-blank-lab/

## What's on the page

- **The launcher.** Two big lines: where you'll be, and what the address bar will say. Three ways to open a link: blank tab, blob tab and normal tab. After you launch, the page peels back to show what's really in the tab.
- **How it works.** What `about:blank` is, why the page that opens a blank tab may write into it, the code, and an honest list of what the trick hides (the address bar) and what it doesn't (network traffic, extensions, the site itself).
- **Which sites open.** Why sites like Google and GitHub refuse to be shown in a frame (`X-Frame-Options` / `frame-ancestors`, which protect against clickjacking), and what works inside the tab.
- **Look inside a tab.** An experiment that reads facts about a fresh about:blank tab from its opener.

Everything runs in the browser: one `index.html` plus one font file, no build step, no server, no tracking.

## Design rules

- A plain page and one typeface (Geist, bundled in `fonts/` under the SIL Open Font License).
- One accent: the blue browsers give an unstyled link. A struck-out name means the site refuses framing.
- One moment to remember: the page peel after a launch. Everything else stays still.
- Every dead end uses the same screen: what you wanted, what happened, why, and what to do next.
- Say what just happened, and let people take it back.

## Checking it

These need [Playwright](https://playwright.dev) with Chromium installed.

- `node tests/console-errors.js` loads the page on a phone (390×844) and a desktop, and fails on any console error or sideways scrolling.
- `node tests/url-input.js` checks how typed text becomes a web address.
- `node tests/launch-and-recover.js` launches in all three modes, then breaks things on purpose: a reloaded tab, a closed tab, a site that takes over, a blocked pop-up, no connection.
