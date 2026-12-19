# woodenTAMPER — bar menu (QR)

The mobile menu behind the QR code on the tables at **woodenTAMPER** (BAR & Coffee, Gangseo-gu, Seoul).
One static page, no build step, no CDN — open `index.html` or browse it live at
**https://woodentamper.github.io/bar-menu/**

**Nine languages**: 한국어 · English · Deutsch · 日本語 · 简体中文 · 繁體中文 · Монгол · Русский · Español.
The globe button in the header opens the picker; the choice is remembered and the browser
language is used on a first visit.

## What is in here

```
index.html                     the page
styles.css                     all styling (dark by default, light theme toggle top right)
whisky-card.css                the 63 x 88 mm whisky tasting card popup (front / QR back)
app.js                         tabs, search, language picker, guide, best collection, picture viewer, whisky card
data/menu.json                 every menu item, section, info card, tabs and UI wording  ← edit this
print.html                     the A4 full menu (20 pages, Korean) with a print / PDF button
assets/img/                    food and bottle photos used by the menu and the print menu
assets/img/watercolors/        watercolour bottle illustrations (600 x 800 WebP) for the 59 whiskies
assets/woodenTAMPER_Menu_KO.pdf  the printed 26-page Korean menu (linked from Guide and the footer)
assets/woodenTAMPER_Menu_EN.pdf  the printed 26-page English menu (linked from Guide and the footer)
assets/woodenTAMPER_Full_Menu_A4_Auto.pdf  the A4 full menu PDF (20 pages), regenerated from data/menu.json
assets/fonts/                  Cormorant Garamond, Gowun Batang, Pretendard, Noto Serif KR card subsets
tools/build_full_menu_print.py builds print.html and the A4 PDF from data/menu.json
```

Only menu material lives in this repository. Costs, sales figures, guest data and
working files stay outside it.

## Tabs (top strip, in order)

`guide` (default landing page) · `best` · `all` · `signatures` · `highball` · `mocktail` ·
`long` · `short` · `beer` · `wine` · `whisky` · `tasting` · `coffee` · `food` · `event`

- **Guide** holds the house rules (hours, food, stamps, reviews, coffee, how to read the menu,
  how to order whisky, address), the two PDF menu buttons (Korean / English) and two quick links,
  **Best** and **All**. An old link to a retired tab (a former `#cocktail_pick` / `#whisky_pick`
  bookmark) opens the Guide instead of an empty screen.
- **All** lists the sections in menu order and ends with `event`; the temporary Event tab keeps its
  own place in the strip.
- **Whisky** starts straight at the blended / single malt lists — tasting sets have their own tab.

## Adding or changing a menu item

Everything is driven by `data/menu.json`. Add an object to `items` and it appears in the menu,
in search and — if you give it an `image` — with a thumbnail.

English lives in the base fields; every other language is a block with the same shape
(`ko`, `de`, `ja`, `zh-CN`, `zh-TW`, `mn`, `es`, `ru`):

```json
{
  "id": "sig-new-drink",          // unique, lowercase, dashes
  "section": "signature",         // must match an id in "sections"
  "name": "New Drink",
  "korean_name": "새 술",          // optional, shown under the name outside Korean
  "abv": "12%",                   // shown as 12도 in Korean, ABV 12% elsewhere
  "glass": "Short",               // Short / Long / Hot (optional)
  "strength": "◆◆◆",             // optional
  "price": 18000,
  "price_30": null,               // whisky only: the 30 ml price
  "price_takeaway": null,         // coffee only
  "price_label": null,            // "3 drams", "bottle 750 ml", …
  "origin": "Speyside / Oloroso sherry cask",
  "grapes": "Shiraz",             // wine only
  "blurb": "House favourite",     // optional italic line
  "description": "One or two sentences in plain English.",
  "note": "Optional extra line.",
  "pours": ["Ardbeg 10", "Lagavulin 16"],  // tasting sets only
  "tags": ["peat", "sweet"],      // search and section chips
  "image": "assets/img/name.jpg",
  "watercolor": "assets/img/watercolors/w-sig-new-drink.webp",  // whisky card bottle (optional)
  "rec": true,                    // shows the gold ★
  "ko": {
    "name": "새 술",
    "lines": ["설명 한두 문장."],
    "origin": "스페이사이드 / 올로로소 셰리 캐스크",
    "pours": ["아드벡 10년 15ml"],
    "blurb": "가게 대표 한 잔", "note": "추가 안내"
  },
  "ru": { "name": "Новый напиток", "lines": ["Одно-два предложения."] }
}
```

Any field missing inside a language block falls back to the English one, so a new item can start
with just `name` and `lines` and be completed later. Sections (`title`, `subtitle`, `note`), tab
names (`labels`), info cards (`info`), the Best collection (`best`) and the interface wording
(`ui`) follow the same pattern.

`grapes` has an optional `grapes_ko` (`"Shiraz"` → `"쉬라즈"`); grape names otherwise stay in
Latin. Anything language-specific goes inside that language's block.

To add a photo, drop a JPEG in `assets/img/` and point `image` at it. Nothing else changes.

A limited-time tab ("Event") can be removed later by deleting its section, its items
and its entry in `tabs` / the `all` tab list.

## Whisky tasting card popup (63 x 88 mm)

Every whisky (the six whisky sections plus the two Japanese event pours that share a bottle)
carries a `"watercolor": "assets/img/watercolors/w-<id>.webp"` field. Tapping the
`🃏 카드 보기` button — or the row itself — opens a Pokémon-card-size (63 x 88 mm) tasting
card built from the same `data/menu.json` fields, in the language picked in the menu:
badge and origin style, Korean and English names, ABV medallion, watercolour bottle,
price and pour, flavour chips, one-line description, `★` ribbon for `rec: true`, and the
card number `NN/59`. Tap the card or the flip button for the 3D back (woodenTAMPER
wordmark, full-menu QR, hours, address, `@bar_wdtp`); ← / → (or swipe) walk through the
59 cards. The one-line description is the item's own `note` when it has one, otherwise a
sentence assembled only from that item's flavour words from the original tasting line.
There is no automatic recommendation.

To add a whisky, drop its 600 x 800 WebP in `assets/img/watercolors/` and set `watercolor`.
The 59 bottle images are the owner-approved watercolours (sources in
`documents/bar-menu-whisky-watercolors/`); the card wording lives in `CARD_UI` in `app.js`.

## Printing the full menu (A4)

`print.html` is the 20-page A4 Korean menu (cover + 19 pages) built from `data/menu.json`.
The Guide tab and the footer link to it with a `🖨️ 전체 메뉴판 인쇄` button. After editing
`data/menu.json`, regenerate the page and the PDF with:

```bash
python3 tools/build_full_menu_print.py
```

It rewrites `print.html`, `assets/woodenTAMPER_Full_Menu_A4_Auto.pdf` and
`assets/qr_bar_menu.svg`, prints 26 QA checks (page count, all menu names in the PDF,
photos, QR) and exits 2 if any fails. Previews and `qa_report.json` go to `.print-preview/`
(git-ignored). Needs Python 3.12 with playwright (Chromium), pymupdf, Pillow, segno and
opencv-python.

## Publishing a change

```bash
git add -A && git commit -m "menu: add autumn signature" && git push
```

GitHub Pages redeploys within a minute; the QR code keeps pointing at the same address.

Before pushing, the build task folder carries `validate_data.py`, which checks that every item,
section, tab label and info card exists in all nine languages:

```bash
python3 validate_data.py     # exits 1 on any gap
```
