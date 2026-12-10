# GitHub Legacy Browser Polyfill

[中文](README.md) | English

A two-file browser extension that makes github.com usable again on older Chromium-based browsers.

## Symptoms

If GitHub started misbehaving in your browser in early December 2026, this is most likely the cause:

- Repository pages show "Something went wrong"
- The avatar menu does not open, and the green Code button shows no clone URL
- Clicking a file or an issue changes the address bar but not the page
- The DevTools console (F12) shows `TypeError: Promise.withResolvers is not a function`

## Why it happens

GitHub ships its own compatibility library, [github/browser-support](https://github.com/github/browser-support),
which fills in newer JavaScript built-ins that older browsers lack (polyfills).
On 2026-12-09 it merged [PR #127](https://github.com/github/browser-support/pull/127), which removed a set of polyfills
and raised the support floor to Chrome / Edge 132, Firefox 128 and Safari 18.

Since then the github.com front end calls these built-ins directly. When a browser does not have them, the call throws,
and every part of the page that needs JavaScript to come alive stays dead.
GitHub [officially supports only the latest browsers](https://docs.github.com/en/get-started/using-github/supported-browsers),
and browsers below the floor are excluded from its error reporting, so a fix from GitHub's side is unlikely.

## What it adds

Each shim installs only when the browser lacks the built-in; native implementations are always left in place.

| Built-in | Native in Chrome since |
| --- | --- |
| `Promise.withResolvers` | 119 |
| `Object.groupBy`, `Map.groupBy` | 117 |
| The 7 `Set` methods: `union`, `intersection`, `difference`, `symmetricDifference`, `isSubsetOf`, `isSupersetOf`, `isDisjointFrom` | 122 |
| `Array.fromAsync` | 121 |
| `AbortSignal.any` | 116 |
| `URL.canParse` | 120 |
| `URL.parse` | 126 |
| `bytes()` on `Request` / `Response` / `Blob` | 132 |

`Promise.try` and Iterator helpers are still polyfilled by GitHub itself, so this extension leaves them alone.

## Install

Requires a Chromium-based browser, version 111 or later. The extension injects into the page's own script context with
`"world": "MAIN"`, which Chromium supports from 111 onwards.

1. Download this repository (Code → Download ZIP and extract, or `git clone`) and put the `extension` folder somewhere
   it can **stay**. The browser loads the extension straight from that folder; delete it and the extension is gone.
2. Open `chrome://extensions` (or your browser's extension page) and turn on Developer mode.
3. Click "Load unpacked" and select the `extension` folder.
4. Reload GitHub.

## How it works

`manifest.json` declares a single content script that runs `polyfills.js` on `*.github.com` only,
in the page's own script context, before any page script (`document_start`).

The extension requests no extra permissions, makes no network requests, and neither reads nor sends page content.
All of its code is `extension/polyfills.js`; feel free to read it before installing.

## Limitations

- **It follows GitHub's changes.** If GitHub starts using another built-in that older browsers lack, pages will break
  again. Issues with the console error attached are welcome.
- **New syntax cannot be polyfilled.** If GitHub ships syntax that an older browser cannot parse, no shim can help;
  only a browser upgrade can.
- **It does not make an old browser safe.** Older browsers have publicly known security vulnerabilities. This extension
  only keeps GitHub working. If you can upgrade your browser, please do.

## Tests

```bash
node test/unit_polyfills.mjs
```

The test loads the shims into a separate JS context with the native built-ins removed, then compares their results with
Node's own native implementations. It needs a Node recent enough to ship those built-ins natively.

The extension was also checked on an older Chromium-based browser, with and without it installed: the errors disappear,
and the menus, the Code button and in-page navigation work again.

## License

[MIT](LICENSE)
