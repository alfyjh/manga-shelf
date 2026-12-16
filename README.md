# Manga shelf

A single-page tracker for manga, novels and comics. It reads a StoryGraph CSV export and shows every series you've started, with a volume-by-volume grid for read, reading, owned and still-to-buy.

This repo is **code only**. Your library is stored separately, in a private repo, so nothing personal lives here.

## Where your data lives

Your shelf is saved as `data.json` in a **private** GitHub repo of yours that only you can open. It is never stored in this public repo, in the web page, or on any other server. The page reads and writes it through the GitHub API, using a token you paste in on each device.

## How it works

- `index.html` is the whole app. It is served by GitHub Pages.
- Your shelf is one `data.json` in a **private** data repo. The page reads and writes it through the GitHub API, so every change is a commit with full history.
- Each device needs a fine-grained personal access token, limited to the data repo with Contents set to Read and write. It is pasted in once and kept in that browser's local storage only.

## Set up

1. Create a private repo for the data.
2. Create a fine-grained token at github.com/settings/personal-access-tokens: only that repo, Contents: Read and write.
3. Open the Pages site, paste the token, press Connect.
4. In StoryGraph, export your library (Manage Account, Export StoryGraph Library), then use Import StoryGraph export in the page.

## Series info

After an import, new series are looked up on AniList from the page itself (series names only, no Claude, no key). Press Look up now in the banner, or Look up again in a series, to redo one.

## Series info from a computer (optional)

```
python3 lookup_series.py your-export.csv
```

This asks AniList for status and volume counts (series names only) and writes `series_info.json`. Import that file in the page. Don't commit it.

## iPhone widget

`shelf-widget.js` is a script for the free Scriptable app. It shows how many volumes are left to buy and the next few titles, as a home screen or lock screen widget. Paste it into a new Scriptable script, run it once to enter your data repository and token (kept in the iPhone Keychain), then add a Scriptable widget and choose the script.
