# woodenTAMPER — English bar menu (QR)

The mobile menu behind the QR code on the tables at **woodenTAMPER** (BAR & Coffee, Gangseo-gu, Seoul).
**English / 한국어** — the toggle in the header switches the whole menu, categories and notes at once.
One static page, no build step, no CDN — open `index.html` or browse it live at
**https://woodentamper.github.io/bar-menu/**

## What is in here

```
index.html            the page
styles.css            all styling (dark by default, light theme toggle top right)
app.js                tabs, search, picture viewer
data/menu.json        every menu item and the info cards  ← edit this
assets/img/           food and bottle photos used by the menu
assets/fonts/         Cormorant Garamond (SIL Open Font License)
```

Only menu material lives in this repository. Costs, sales figures, guest data and
working files stay outside it.

## Adding or changing a menu item

Everything is driven by `data/menu.json`. Add an object to `items` and it appears in the
menu, in search and — if you give it an `image` — with a thumbnail.

Every item carries both languages: the English fields at the top level and a `ko` block
(`{"name": "들 꽃", "lines": ["- 설명…"]}`). Items without a `ko` block fall back to English.

```json
{
  "id": "sig-new-drink",          // unique, lowercase, dashes
  "section": "signature",         // must match an id in "sections"
  "name": "New Drink",
  "korean_name": "새 술",          // optional
  "abv": "12%",                   // optional
  "glass": "Short",               // Short / Long / Hot (optional)
  "strength": "◆◆◇",              // optional
  "price": 18000,
  "price_30": null,               // whisky only: the 30 ml price
  "price_takeaway": null,         // coffee only
  "price_label": null,            // "3 drams", "bottle 750 ml", …
  "origin": "Speyside / Oloroso sherry cask",   // optional line under the name
  "grapes": "Shiraz",             // wine only
  "blurb": "House favourite",     // optional italic line
  "description": "One or two sentences in plain English.",
  "note": "Optional extra line.",
  "rating": "Body ★★★  Tannin ★★",  // wine only
  "pours": ["Ardbeg 10", "Lagavulin 16"],  // tasting sets only
  "tags": ["peat", "sweet"],      // what guests can search for
  "image": "assets/img/name.jpg", // optional
  "rec": true,                    // shows the gold ★
  "badge": "New for Q2 2026",     // optional small chip
  "ko": {                         // Korean version of the same item
    "name": "새 술",
    "lines": ["- 설명 한두 문장."]
  }
}
```

To add a photo, drop a JPEG in `assets/img/` and point `image` at it. Nothing else changes.

Sections, tab names and the "Best Collection" ranking are defined in the same file
(`sections`, `tabs`, `best`); each carries a `ko` block too. The info cards at the
bottom (hours, stamps, review, how to order whisky) are in `info`. Interface wording
(search box, buttons, footer) lives in `ui.en` / `ui.ko`.

A limited-time tab ("Event") can be removed later by deleting its section, its items
and its entry in `tabs` / the `all` tab list.

## Publishing a change

```bash
git add -A && git commit -m "menu: add autumn signature" && git push
```

GitHub Pages redeploys within a minute; the QR code keeps pointing at the same address.
