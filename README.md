# Cards4Links

Paste URLs to generate beautiful card-styled links in Obsidian.

Turn any URL into a rich visual card with title, description, thumbnail, favicon, and host — directly in your editor. No more ugly raw links.

Visit my repo: https://github.com/Mats324/cards4links

## How to Use

### Create a card
Use the command palette → **"Create card"**. Paste a link, let the plugin read the page, change what you like and check the preview. With the cursor on a link, the card takes its place.

### Method 1: Paste & Enhance command
Use the command palette → **"Paste URL and enhance to card link"**.
![Use Case](assets/Use%20Case%201.gif)


### Method 2: Paste a URL (auto-enhance)
Enable **"Enhance default paste"** in settings, then paste any URL normally.

### Method 3: Select & Enhance
Select a URL (or markdown link) and run **"Enhance selected URL to card link"** (`Ctrl+Shift+E`).

### Method 4: Right-click
Right-click in the editor → **"Paste URL and enhance to card link"**.

## Main Features

- **Paste & Enhance** — Paste a URL and instantly get a styled card
    - **Context Menu** — Right-click any URL to enhance it
- **Card Suggestion** — With the cursor on a link, a small "Create a card?" appears below it, on desktop and phones. It moves nothing in the note, goes away by itself, and can be refused or turned off
- **Copied Link Suggestion** — After you copy a link, get the offer of a card on the next empty line (off by default)
- **Enhance on Hover** — Hover a URL in the editor to reveal a polished "Convert to card" action (custom popover, icon + label, configurable tooltip lifetime)
- **Rich Metadata** — Auto-fetches Open Graph data (title, description, image)
- **Multiple Views** — Card, Cover, Compact and Minimal for one link, Carousel and Grid for groups
- **One Window to Create and Edit** — Link, title, description, image and view, with a live preview
- **Watched/Read Tracking** — Mark video cards as "Watched" and articles as "Read"
- **Carousel** — Combine multiple URLs into a scrollable card carousel (separate with `---` or select 2+ URLs)
- **Responsive** — Looks great on desktop and mobile
- **Card Theme** — Force light or dark card colors independently of Obsidian
- **Image Caching** — Download images to vault for offline access (TTL configurable)
- **Cache Cleanup** — Browse and delete cached images from a dedicated modal, or empty it with the command **"Clear image cache"**
- **Localized (EN/IT)** — Interface language follows Obsidian, with an optional manual override (Settings → Language)
- **Achievements** — Reach 1, 3, 5, 10, 50, 100 and 1000 cards: each one unlocks a useful tip. See your progress in Settings → Achievements
- **Card Counter** — Track how many cards you've created (visible in Settings, with a reset option), plus a global lifetime total that is never reset

### Specific Features
- **Edit Button** — Change title, description, image or link of any card
- **More Menu (⋯)** — Change view, copy the link, refresh the image, add links, remove a card from a group, delete a card or a whole group
- **Custom Thumbnails** — Display on the right, left, or hide entirely
- **Quick Settings** — `Ctrl+Shift+,` to open plugin settings directly

### Carousel and grid
Select 2+ URLs and run **"Create carousel from selected URLs"** (`Ctrl+Shift+C`) to generate a scrollable card carousel.

Edit it from the **⋯** menu of any card:
- **Carousel / Grid** switches the whole group.
- **Add links** adds one or more links at the end. On a single card, it turns the card into a carousel.
- **Remove this card** removes it. When only one is left, it goes back to being a single card.

Links that can't be fetched are never lost: they stay in the note, or in the window for another try.

![Carousel](assets/Carousel.gif)


### Raindrop.io
Optional and off by default. Turn it on in **Settings → Raindrop**.

- **Save a card** from its **⋯** menu, or all of them with the command **"Save all cards in this note to Raindrop"**. Links already in your account are not duplicated.
- **Insert bookmarks** with the command **"Insert cards from Raindrop"**: search, pick one for a card or more for a carousel.

There is no automatic sync: later changes on either side are not copied to the other.

**Setup:** in Raindrop open [Settings → Integrations](https://app.raindrop.io/settings/integrations), create an app and copy its **Test token**. In the plugin settings, add it as a secret and select it.

**Privacy:** nothing is sent to Raindrop until you enable it. Saving sends the card's URL, title, description, image address and your tags to `api.raindrop.io`; searching sends the text you type. The token is kept in Obsidian's secret storage, not in the plugin's data file. A saved card gets a `raindrop:` field with the bookmark's id; delete that line to save the card again.

## Views for a single card

![Type of view | 200](assets/Types%20of%20view.png)


| View | `view:` | Description |
|------|---------|-------------|
| Card | `card` | Title, description and site, with the image on one side |
| Cover | `cover` | Large image on top |
| Compact | `compact` | Smaller card with a small image |
| Minimal | `minimal` | A single row, no image |
| Carousel | `carousel` | Group of cards to scroll through |
| Grid | `grid` | Group of cards side by side |

A group takes the view of its first card. A carousel shows arrows and dots only when some cards are out of view; swipe, or use the arrow keys, Home and End.

### Writing a card by hand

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

## Installation

> **Requires Obsidian 1.13.0 or later.**

### From Obsidian Community Store
1. Open Obsidian Settings → Community Plugins
2. Browse → Search "Cards4Links"
3. Install & Enable

### From GitHub (via BRAT)
1. Install the [BRAT](https://obsidian.md/plugins?id=obsidian42-brat) plugin
2. Add the repo: `Mats324/cards4links`
3. Enable Cards4Links

## Settings

Settings are organized into five sections.

### Paste & Integration

| Setting | Description |
|---------|-------------|
| Enhance Default Paste | Auto-fetch metadata when pasting a URL |
| Show Commands in Menu | Show in right-click context menu |
| Suggest Cards for Links | Offer a card when the cursor is on a link (enabled by default) |
| Suggest Cards for Copied Links | Offer a card for the link in the clipboard when the cursor is on an empty line (off by default). The clipboard is read only on your device, to look for a link; nothing is stored or sent. On iPhone and iPad it is read only when you press the button |
| Enhance on Hover | Hover a URL to reveal a "Convert to card" action |
| Tooltip Lifetime | How long the hover tooltip stays visible (0–5 s) |

### Card Style

| Setting | Description |
|---------|-------------|
| Default Card View | Default view: Card / Cover / Compact / Minimal |
| Card Theme | Default / Light / Dark |
| Thumbnail Position | Right / Left / No thumbnail |
| Enable Watched/Read | Track watched/read status on cards (enabled by default) |

### Image Cache

| Setting | Description |
|---------|-------------|
| Cache Images Locally | Download card images to vault for offline access |
| Cache Storage | Global folder / Per note |
| Cache Folder Name | Folder path for cached images (global mode) |
| Cache TTL | How long before re-downloading (7–180 days / Never) |
| Manage Cache | Browse and delete cached images from a dedicated modal |

### Raindrop

| Setting | Description |
|---------|-------------|
| Enable Raindrop | Show the menu entry and the Raindrop commands (off by default) |
| Raindrop Token | The secret that holds your token |
| Collection for Saved Cards | Where cards are saved (Unsorted by default) |
| Tags for Saved Cards | Optional, separated by commas |

### Plugin

| Setting | Description |
|---------|-------------|
| Language | 🌐 Auto (follows Obsidian) / 🇬🇧 English / 🇮🇹 Italiano |
| Achievements | Progress and tips unlocked so far |
| Achievement Notices | Show a notice when you reach one (enabled by default) |
| Cards Created | Cards generated since last reset (with Reset button) plus a total lifetime count that is never reset |

## ❤️ Support

[![Donate with PayPal](https://img.shields.io/badge/Donate-PayPal-00457C?logo=paypal&logoColor=white)](https://www.paypal.me/linkpaypalme)

## License

GNU General Public License v3.0
