# Try the Prosa extension

[Italiano](README_it.md)

Prosa for Chrome and Firefox on a computer opens articles in a calm reading view, in the same tab. It is an experiment, not in the browsers' stores: you download it ready to use and load it by hand. Once it is loaded, here is [how to use it](https://ondata.github.io/prosa/extension.html).

You need Chrome, or Firefox 147 or later.

## 1. Download it

On the [extension's releases](https://github.com/ondata/prosa/releases?q=%22Prosa+extension%22), take the newest file for your browser: `prosa-chrome-….zip` or `prosa-firefox-….zip`.

## 2. Load it

**In Chrome**

1. Extract the zip into a folder you will keep: Chrome reads the extension from there.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and select the folder.
5. Pin Prosa to the toolbar, and reload the tabs you already had open.

**In Firefox**

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on** and select the zip, without extracting it.

Firefox removes it when it restarts: load it again the same way. If articles do not open, check in `about:addons`, under Prosa › **Permissions**, that it may access all websites.

## 3. Check that it works

Open an article, for example on [Wikipedia](https://en.wikipedia.org/wiki/Lighthouse): it opens in the reading view. **Esc** gives the page back.

## Update it

It does not update itself. Download the new zip, then:

- in Chrome, empty the folder, extract the new zip into it, press the round arrow on Prosa in `chrome://extensions` and reload the open tabs;
- in Firefox, load the new zip as the first time.

## Report a page that goes wrong

An article that does not open, or a page that should not: [open an issue](https://github.com/ondata/prosa/issues/new) with the page's address, what you expected, what happened, and your browser and its version. Issues are public: for a private page, such as your mail, describe it without its address, its text or screenshots.

## Build it yourself

Only to change it, or to try what is not released yet. With [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.12 or later, this downloads only the folders it needs and builds it (about 130 MB, nearly all tools):

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/ondata/prosa.git
cd prosa
git sparse-checkout set extension src scripts patches src-tauri/icons
npm ci
npm run extension
```

You get `extension/dist` for Chrome and `extension/dist-firefox` for Firefox: load these folders instead of the zip, in Firefox by selecting the `manifest.json` inside. To update, `git pull`, then the last two commands again.

## For developers

What the extension does, and how it differs from the app and between the two browsers, is in [design/EXTENSION.md](../design/EXTENSION.md). Run every command from the root of the repository. The build does not need the Android tools.

`npm run extension:test` and `npm run extension:test:firefox`, after building, try the extension on local pages with a disposable profile. Run one at a time. Set `CHROME` or `FIREFOX` to the browser's executable if it is not in the default Windows location.

Chrome's error list names the build by its file, for example `content-0.4.0.js`: an entry with another version comes from a tab that was not reloaded.

To keep the extension in Firefox after a restart, sign an unlisted build with addons.mozilla.org: set `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` to your AMO API credentials, run `npx web-ext@10 sign --source-dir extension/dist-firefox --channel unlisted`, and open the `.xpi` it writes in `web-ext-artifacts/` with Firefox. Each version can be signed once: raise `version` in `extension/manifest.json` before signing again. An unlisted build does not update itself.
