# Cards4Links

**Turn plain links into rich visual cards, right inside your Obsidian notes.**

[![Latest release](https://img.shields.io/github/v/release/Mats324/cards4links?label=release&color=7c4dff)](https://github.com/Mats324/cards4links/releases/latest) [![Downloads](https://img.shields.io/github/downloads/Mats324/cards4links/main.js?label=downloads&color=7c4dff)](https://github.com/Mats324/cards4links/releases) [![Tests](https://github.com/Mats324/cards4links/actions/workflows/ci.yml/badge.svg)](https://github.com/Mats324/cards4links/actions/workflows/ci.yml) [![License: GPL v3](https://img.shields.io/badge/license-GPL--3.0-7c4dff)](LICENSE)

Paste a link and get its title, description, image and site in one tidy card. Show it alone, or gather more links in a carousel or a grid. It works on desktop and mobile, in English and Italian.

![A note with a card and a carousel](assets/hero.png)

## ✨ What's new in 1.6.0

- 🎨 **Redesigned cards**, with two new views: **Cover** and **Grid**
- 🪄 **"Create a card?"** appears right below a link, on phones too
- ✏️ **One window to create and edit** any card, with a live preview
- 🎠 **A better carousel**: swipe on phones, use the arrow keys on desktop
- 🗑️ **Delete a card or a whole group** from the ⋯ menu, and undo it if you change your mind
- 🔖 **Raindrop.io**, if you use it: save cards and insert bookmarks
- 🏆 **Achievements**, each with a useful tip
- 🔒 **Security fix**: links that run code are no longer clickable. Updating is recommended

Your existing notes stay valid and are not rewritten. [Full release notes](https://github.com/Mats324/cards4links/releases/tag/1.6.0)

## 🚀 Your first card

1. In Obsidian, open **Settings → Community plugins → Browse**, search for **Cards4Links**, install it and enable it.
2. Paste or type a link in a note.
3. Press **Create a card?**

![A link becomes a card](assets/demo.gif)

Requires Obsidian 1.13.0 or later. For test versions, add `Mats324/cards4links` to [BRAT](https://obsidian.md/plugins?id=obsidian42-brat).

### Other ways to create cards

| You want to | Do this |
|-------------|---------|
| Write or adjust the details first | Command **"Create card"** |
| Turn the copied link into a card | Command **"Paste URL and enhance to card link"**, also in the right-click menu |
| Convert a link already in the note | Select it and press `Ctrl/Cmd+Shift+E`, or hover it |
| Turn several links into a carousel | Select them and press `Ctrl/Cmd+Shift+C` |
| Convert every link you paste | Turn on **Enhance Default Paste** in the settings |

You can change the shortcuts in Obsidian's **Settings → Hotkeys**. If a page can't be read, your link is not lost.

## 🖼️ Pick a view

![Card, Cover, Compact and Minimal views](assets/views.png)

### Groups: carousel and grid

![Four cards in a grid](assets/grid.png)

| View | `view:` | Description |
|------|---------|-------------|
| Card | `card` | Title, description and site, with the image on one side |
| Cover | `cover` | Large image on top |
| Compact | `compact` | Smaller card with a small image |
| Minimal | `minimal` | A single row, no image |
| Carousel | `carousel` | Group of cards to scroll through |
| Grid | `grid` | Group of cards side by side |

A group takes the view of its first card. A carousel shows arrows and dots only when some cards are out of view; swipe, or use the arrow keys, Home and End.


Open the **⋯** menu of any card to:
- switch the whole group between **Carousel** and **Grid**;
- **add links** at the end (on a single card, this creates a carousel);
- **remove** one card, or **delete** the whole group.

## ✏️ Make it yours

![The window to edit a card, with its preview](assets/edit.png)

- **Edit** the link, title, description, image and view with the pencil.
- **Keep track** of what you have watched or read.
- **Choose the look**: image on the left, on the right or hidden, and light or dark cards whatever your Obsidian theme is.
- **Keep images in your vault** to see them offline. You can review and delete them at any time.

### Writing a card by hand

A card is a small block of text in your note, so you can always read it and change it yourself:

````markdown
```cardlink
url: https://example.com
title: "My title"
description: "Optional"
image: https://example.com/image.png
view: cover
thumbnail: left
```
````

Only `url` and `title` are required. `thumbnail` (`left`, `right` or `none`) sets the image position for that card alone. Separate more cards with a `---` line to make a group.

## 🔖 Raindrop.io

Optional and off by default. Turn it on in **Settings → Raindrop**.

- **Save a card** from its **⋯** menu, or all of them with the command **"Save all cards in this note to Raindrop"**. Links already in your account are not duplicated.
- **Insert bookmarks** with the command **"Insert cards from Raindrop"**: search, pick one for a card or more for a carousel.

There is no automatic sync: later changes on either side are not copied to the other.

**Setup:** in Raindrop open [Settings → Integrations](https://app.raindrop.io/settings/integrations), create an app and copy its **Test token**. In the plugin settings, add it as a secret and select it.

**Privacy:** nothing is sent to Raindrop until you enable it. Saving sends the card's URL, title, description, image address and your tags to `api.raindrop.io`; searching sends the text you type. The token is kept in Obsidian's secret storage, not in the plugin's data file. A saved card gets a `raindrop:` field with the bookmark's id; delete that line to save the card again.

## 🔒 Your data

- **Your notes stay yours.** Cards are plain text inside your notes, readable without the plugin.
- **No account, no ads, no usage tracking.** Counters and achievements stay in your vault.
- **When it goes online:** to read the page when you create a card or fetch its details, and to load the card's image and icon from the addresses in the card. Raindrop is contacted only if you turn it on.
- **Clipboard:** suggestions for copied links are off by default. If you turn them on, the clipboard is checked for a link on your device only. The paste command reads it when you run it.
- **Open source**, with automatic tests on every change. Release files are built on GitHub and carry a [verifiable attestation](https://github.com/Mats324/cards4links/attestations).

## ⚙️ Settings

Open them quickly with `Ctrl/Cmd+Shift+,`.

<details>
<summary>All settings</summary>

Settings are organized into five sections.

#### Paste & Integration

| Setting | Description |
|---------|-------------|
| Enhance Default Paste | Auto-fetch metadata when pasting a URL |
| Show Commands in Menu | Show in right-click context menu |
| Suggest Cards for Links | Offer a card when the cursor is on a link (enabled by default) |
| Suggest Cards for Copied Links | Offer a card for the link in the clipboard when the cursor is on an empty line (off by default). The clipboard is read only on your device, to look for a link; nothing is stored or sent. On iPhone and iPad it is read only when you press the button |
| Enhance on Hover | Hover a URL to reveal a "Convert to card" action |
| Tooltip Lifetime | How long the hover tooltip stays visible (0–5 s) |

#### Card Style

| Setting | Description |
|---------|-------------|
| Default Card View | Default view: Card / Cover / Compact / Minimal |
| Card Theme | Default / Light / Dark |
| Thumbnail Position | Right / Left / No thumbnail |
| Enable Watched/Read | Track watched/read status on cards (enabled by default) |

#### Image Cache

| Setting | Description |
|---------|-------------|
| Cache Images Locally | Download card images to vault for offline access |
| Cache Storage | Global folder / Per note |
| Cache Folder Name | Folder path for cached images (global mode) |
| Cache TTL | How long before re-downloading (7–180 days / Never) |
| Manage Cache | Browse and delete cached images from a dedicated modal |

#### Raindrop

| Setting | Description |
|---------|-------------|
| Enable Raindrop | Show the menu entry and the Raindrop commands (off by default) |
| Raindrop Token | The secret that holds your token |
| Collection for Saved Cards | Where cards are saved (Unsorted by default) |
| Tags for Saved Cards | Optional, separated by commas |

#### Plugin

| Setting | Description |
|---------|-------------|
| Language | 🌐 Auto (follows Obsidian) / 🇬🇧 English / 🇮🇹 Italiano |
| Achievements | Progress and tips unlocked so far |
| Achievement Notices | Show a notice when you reach one (enabled by default) |
| Cards Created | Cards generated since last reset (with Reset button) plus a total lifetime count that is never reset |

</details>

## 💬 Help and ideas

Found a bug, or missing something? [Open an issue](https://github.com/Mats324/cards4links/issues) and say which version of Obsidian and which device you use.

## ❤️ Support

Cards4Links is free. If it is useful to you, you can support its development:

[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?logo=paypal&logoColor=white)](https://www.paypal.me/linkpaypalme)

## License

GNU General Public License v3.0
