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
app.js                         tabs, search, language picker, pick tabs, picture viewer
data/menu.json                 every menu item, section, info card, tabs, picks and UI wording  ← edit this
assets/img/                    food and bottle photos used by the menu
assets/woodenTAMPER_Menu_KO.pdf  the printed 27-page Korean menu (linked from Guide and the footer)
assets/woodenTAMPER_Menu_EN.pdf  the printed 27-page English menu (linked from Guide and the footer)
assets/fonts/                  Cormorant Garamond (SIL Open Font License)
```

Only menu material lives in this repository. Costs, sales figures, guest data and
working files stay outside it.

## Tabs (top strip, in order)

`guide` (default landing page) · `cocktail_pick` · `whisky_pick` · `best` · `all` · `signatures` ·
`highball` · `mocktail` · `long` · `short` · `beer` · `wine` · `whisky` · `tasting` · `coffee` ·
`food` · `event`

- **Guide** holds the house rules (hours, food, stamps, reviews, coffee, how to read the menu,
  how to order whisky, address), the two PDF menu buttons (Korean / English) and four quick links
  to the picks, Best and All.
- **Cocktail Pick / Whisky Pick** are interactive: three chip questions each, scored against the
  menu items. Their questions, chips and wording live in `picks` in `data/menu.json`.
  - Cocktail Pick draws only from the verified lists — Long Drinks, Short Drinks, Highballs and
    Non-Alcoholic. House **signatures are never offered**.
  - A chosen taste is a filter, not a hint, and there are five of them — **달콤·과일 / 상큼·시트러스 /
    쌉쌀 / 드라이 / 깔끔·탄산** (`sweet` · `citrus` · `bitter` · `dry` · `fizz`, the tag set Bar
    Assistant uses). Each cocktail carries its own `taste` list in `data/menu.json`, so a sweet
    drink can never come back for 쌉쌀. **dry is not bitter**: an unsweetened spirit-and-soda
    highball, a martini, a Godfather, an Old Fashioned or a Manhattan is dry; only Campari /
    Aperol / bitters / roasted-stout drinks are bitter. A gimlet, a gin & tonic and a gin rickey
    are citrus and neither.
  - Strength bands cover every pour with no hole: **0 % · 2–9 % · 10–20 % · 21 % +**. A drink whose
    ABV is not printed carries its band in `pick_band` (`long-jack-and-coke`,
    `long-irish-car-bomb`); the app never invents a percentage. If a combination really holds no
    pour, the screen says so (`empty`) instead of quietly widening the filter.
  - Ties are shuffled (`rankShuffled`), so the same answer twice does not always give the same
    order, while the taste and strength filters stay hard.
  - Whisky Pick matches on each bottle's `notes` (peat / sherry / vanilla / japanese), written
    from the cask and origin — never from stray words in the tasting prose. The aroma question
    asks six things and each one is a **hard filter**, so tapping 셰리 can never return a smoky
    dram:
    - **피트·스모키** (`peat`) — every peated bottle, and the clean bourbon/refill-cask peat
      stands ahead of the peat & sherry ones (a tier, not a hint: no sherry-finished smoke bomb
      jumps in front of a clean Islay peat).
    - **셰리** (`sherry`) — sherry / port / sweet-wine cask and **no peat at all**.
    - **피트 & 셰리** (`peat_sherry`) — only the bottles that carry both at once (Highland Park
      12, Lagavulin 16, Benromach, Kilchoman Sanaig, Johnnie Walker Blue, MacNair's Lum Reek and
      the 피트&셰리 tasting set), and never a set or a dram from one side only.
    - **바닐라·꿀** (`vanilla`) — bourbon-cask character, never a peated dram.
    - **일본 위스키** (`japanese`) and **상관없음** (`any`).
    The reason line under each pour uses the chosen family's own word (`traitWords.peat_sherry`),
    so a peat & sherry bottle reads "피트·셰리", not the same thing twice. A combination that
    truly holds nothing shows the `empty` message instead of quietly widening the filter.
    Where a bottle has a published distillery profile, the score inside that filter comes from the
    NESSIE 12-axis
    tasting vectors (body, sweetness, smoky, medicinal, tobacco, honey, spicy, winey, nutty,
    malty, fruity, floral — 0…4) taken from `cuducos/whiskyton` (MIT; University of Strathclyde /
    WhiskyClassified data). Those numbers stay inside `WHISKY_VECTORS` in `app.js` and are never
    printed — the guest only sees the friendly words.
  - Whisky Pick also has a **"find a lookalike"** mode (`sim`): pick a bottle you liked and the
    same 12-axis vectors are compared with Pearson's r, the nearest ten pours ranked, each with
    its family (피트·스모키 / 셰리·과일 / 바닐라·꿀). It lists the 35 bottles that have a distillery
    profile, grouped by family.
  - Results are de-duplicated (and event duplicates marked `dupOf` never enter the pool) and
    capped at ten (`PICK_LIMIT` in `app.js`); a narrow answer shows only the pours that really
    match — fewer than ten honest results beat a padded list.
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
  "taste": ["bitter", "citrus"],   // cocktail only: sweet / citrus / bitter / fizz, from the recipe
  "notes": ["peat", "sherry"],     // whisky only: peat / sherry / vanilla / japanese, from cask & origin
  "dupOf": "w-other-entry",        // optional: same bottle already listed elsewhere, kept out of the pick
  "image": "assets/img/name.jpg",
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

## Publishing a change

```bash
git add -A && git commit -m "menu: add autumn signature" && git push
```

GitHub Pages redeploys within a minute; the QR code keeps pointing at the same address.

Before pushing, the build task folder carries `validate_data.py`, which checks that every item,
section, tab label, info card and pick question exists in all nine languages:

```bash
python3 validate_data.py     # exits 1 on any gap
```
