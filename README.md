# Page Toolkit — Summarize & Dark Mode

Chrome (Manifest V3) extension: summarizes any webpage and force-toggles dark mode. Runs entirely client-side — no server/backend required.

## Load locally (development)
1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** → select this `page-toolkit-extension` folder
4. Pin the extension from the toolbar puzzle-piece icon

## Features
- **Dark mode**: toolbar popup, right-click page menu, or `Ctrl+Shift+D`
- **Summarize**: toolbar popup, right-click page menu, or `Ctrl+Shift+S` (shows a notification when triggered outside the popup)
- Works fully offline with a local word-frequency extractive summarizer — no API key needed
- Optional: add your own Groq or Anthropic API key in the extension's **Settings** (gear icon in the popup, or right-click the icon → Options) for AI-generated summaries. The key is stored only in `chrome.storage.local` on your machine and called directly from the browser — never hardcoded in source or sent anywhere else.
- Last summary per page is remembered so reopening the popup shows it again
- **Save** exports the summary as a formatted `.docx` report (title, source URL, timestamp, which summarizer produced it, and the summary as a bulleted list) — built by a small hand-written OOXML/zip writer (`docx.js`) with no external dependency

## Package for distribution
To ship a `.zip` for the Chrome Web Store (or to share the packed extension):

```bash
cd page-toolkit-extension
zip -r ../page-toolkit-extension.zip . -x "*.DS_Store"
```

Then upload the zip at the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) (one-time $5 developer fee).

Alternatively, `chrome://extensions` → **Pack extension** produces a `.crx` + `.pem` for manual/self-hosted distribution.

## Notes
- Extensions can't run on `chrome://`, the Web Store, or other browser-internal pages — the popup/notifications will say so if you try.
- The dark mode toggle uses a CSS `invert()` filter (the same trick tools like Dark Reader build on) rather than per-site theming, so it won't be pixel-perfect on every site.
