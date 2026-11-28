/* woodenTAMPER — bar menu
   Renders data/menu.json · 한국어 / English / Deutsch / 日本語 / 简体中文 / 繁體中文 / Монгол / Русский / Español.
   Includes the 🍸 Cocktail Pick and 🥃 Whisky Pick tabs. No dependencies. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const menuEl = $("#menu");
  const tabsEl = $("#tabs");
  const qEl = $("#q");
  const clearEl = $("#qclear");
  const themeBtn = $("#theme");

  /* ------------------------------------------------------------- languages */
  // order = the order shown in the picker
  const LANGS = [
    { id: "ko", native: "한국어", code: "KO" },
    { id: "en", native: "English", code: "EN" },
    { id: "de", native: "Deutsch", code: "DE" },
    { id: "ja", native: "日本語", code: "JA" },
    { id: "zh-CN", native: "简体中文", code: "简" },
    { id: "zh-TW", native: "繁體中文", code: "繁" },
    { id: "mn", native: "Монгол", code: "MN" },
    { id: "ru", native: "Русский", code: "RU" },
    { id: "es", native: "Español", code: "ES" },
  ];
  const LANG_IDS = LANGS.map((l) => l.id);
  const PICK_TABS = new Set(["cocktail_pick", "whisky_pick"]);
  /* how many pours a pick may return at most. A narrow answer stays short: the filters are
     honest, so fewer than ten matching pours are shown as they are, never padded. */
  const PICK_LIMIT = 10;

  const state = {
    tab: "guide", q: "", data: null, lang: "en",
    itemsBySection: {}, itemsById: {}, sectionsById: {},
    picks: { cocktail: {}, whisky: {} },
    /* whisky pick: "cond" = the three questions, "sim" = start from a bottle you liked */
    wmode: "cond", wseed: null,
  };

  const SPIRIT_SECTIONS = new Set(["blended", "single_malt", "single_malt_other", "bourbon",
    "rye", "limited", "cognac", "rum", "tequila", "vodka", "traditional"]);
  /* the picker only offers drinks we can stand behind: the classics on the long, short,
     highball and non-alcoholic lists. House signatures are left out on purpose. */
  const COCKTAIL_PICK_SECTIONS = new Set(["long", "short", "highball", "mocktail"]);
  const WHISKY_PICK_SECTIONS = new Set(["blended", "single_malt", "single_malt_other", "bourbon",
    "rye", "limited", "tasting_set"]);

  /* ------------------------------------------------------------ helpers */
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const money = (n) => (state.lang === "ko"
    ? Number(n).toLocaleString("en-US") + `<span class="cur">원</span>`
    : `<span class="cur">₩</span>` + Number(n).toLocaleString("en-US"));

  const norm = (s) => String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2010-\u2015\u2212]/g, " ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();

  /* the localised block of any object — items, sections, info cards, best.
     English lives in the base fields, so there is no `en` block. */
  const blk = (o) => (o && state.lang !== "en" && o[state.lang]) ? o[state.lang] : null;

  const uiTable = () => (state.data && state.data.ui) || {};
  const ui = (k) => {
    const t = uiTable();
    const cur = t[state.lang] || {};
    const en = t.en || {};
    return cur[k] != null ? cur[k] : (en[k] != null ? en[k] : k);
  };

  /* a string that exists in all eight languages: {en: "…", ko: "…", …} */
  const t8 = (o) => {
    if (!o) return "";
    if (typeof o === "string") return o;
    return o[state.lang] != null ? o[state.lang] : (o.en || "");
  };

  const isKo = () => state.lang === "ko";
  const abvNum = (it) => {
    const m = String(it.abv == null ? "" : it.abv).match(/(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : null;
  };

  /* -------------------------------------------------------------- theme */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#14110F" : "#F6F0E6");
    themeBtn.setAttribute("aria-label", ui(theme === "dark" ? "theme_light" : "theme_dark"));
    $("#theme-icon").setAttribute("d", theme === "dark"
      ? "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"
      : "M12 4.5v-2M12 21.5v-2M4.5 12h-2M21.5 12h-2M6.7 6.7 5.3 5.3M18.7 18.7l-1.4-1.4M17.3 6.7l1.4-1.4M5.3 18.7l1.4-1.4M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z");
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem("wdtp-theme"); } catch (e) { /* private mode */ }
    applyTheme(saved === "light" ? "light" : "dark");
    themeBtn.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem("wdtp-theme", next); } catch (e) { /* ignore */ }
    });
  }

  /* ----------------------------------------------------------- language */
  function detectLang() {
    const tags = [];
    if (navigator.languages && navigator.languages.length) tags.push(...navigator.languages);
    if (navigator.language) tags.push(navigator.language);
    for (const raw of tags) {
      const t = String(raw).toLowerCase();
      const base = t.split("-")[0];
      if (base === "ko") return "ko";
      if (base === "en") return "en";
      if (base === "de") return "de";
      if (base === "ja") return "ja";
      if (base === "mn") return "mn";
      if (base === "ru") return "ru";
      if (base === "es") return "es";
      if (base === "zh") {
        if (/hant|tw|hk|mo/.test(t)) return "zh-TW";
        return "zh-CN";
      }
    }
    return "en";
  }

  function buildLangMenu() {
    const menu = $("#langmenu");
    menu.innerHTML = LANGS.map((l) => `
      <button class="langopt" role="option" type="button" data-lang="${esc(l.id)}"
              lang="${esc(l.id)}" aria-selected="false">
        <span class="langopt-name">${esc(l.native)}</span>
        <span class="langopt-code">${esc(l.code)}</span>
      </button>`).join("");
  }

  function closeLangMenu(focusTrigger) {
    const menu = $("#langmenu");
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    $("#langbtn").setAttribute("aria-expanded", "false");
    $("#langpick").classList.remove("open");
    if (focusTrigger) $("#langbtn").focus();
  }

  function openLangMenu() {
    const menu = $("#langmenu");
    menu.hidden = false;
    $("#langbtn").setAttribute("aria-expanded", "true");
    $("#langpick").classList.add("open");
    const cur = menu.querySelector(`.langopt[data-lang="${state.lang}"]`);
    if (cur) {
      cur.scrollIntoView({ block: "nearest" });
      cur.focus({ preventScroll: true });
    }
  }

  function initLang() {
    let saved = null;
    try { saved = localStorage.getItem("wdtp-lang"); } catch (e) { /* ignore */ }
    state.lang = LANG_IDS.includes(saved) ? saved : detectLang();

    buildLangMenu();
    const btn = $("#langbtn");
    const menu = $("#langmenu");
    btn.addEventListener("click", () => {
      if (menu.hidden) openLangMenu(); else closeLangMenu(true);
    });
    menu.addEventListener("click", (e) => {
      const b = e.target.closest(".langopt");
      if (!b) return;
      closeLangMenu(false);
      setLang(b.dataset.lang);
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest("#langpick")) closeLangMenu(false);
    });
    document.addEventListener("keydown", (e) => {
      if (menu.hidden) return;
      if (e.key === "Escape") { e.preventDefault(); closeLangMenu(true); return; }
      const opts = [...menu.querySelectorAll(".langopt")];
      const i = opts.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = e.key === "ArrowDown" ? Math.min(opts.length - 1, i + 1) : Math.max(0, i - 1);
        opts[next].focus();
      }
    });
  }

  function setLang(lang) {
    if (!LANG_IDS.includes(lang)) lang = "en";
    state.lang = lang;
    try { localStorage.setItem("wdtp-lang", lang); } catch (e) { /* ignore */ }
    const L = LANGS.find((l) => l.id === lang);
    document.documentElement.lang = lang;
    document.title = ui("title");
    const desc = $('meta[name="description"]');
    if (desc && ui("metadesc") !== "metadesc") desc.setAttribute("content", ui("metadesc"));

    $("#langbtn-label").textContent = L ? L.native : "English";
    $("#langbtn").setAttribute("aria-label", ui("language"));
    $("#langmenu").setAttribute("aria-label", ui("language"));
    $("#langmenu").querySelectorAll(".langopt").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.lang === lang));
    });
    tabsEl.setAttribute("aria-label", ui("menu_sections"));
    const lbClose = $("#lbclose");
    if (lbClose) lbClose.setAttribute("aria-label", ui("close_picture"));
    qEl.placeholder = ui("search");
    qEl.setAttribute("aria-label", ui("search"));
    clearEl.setAttribute("aria-label", ui("clear"));
    const loadingEl = $("#loading");
    if (loadingEl) loadingEl.textContent = ui("loading");
    $("#brandsub").textContent = ui("brandsub");
    ["ko", "en"].forEach((l) => {
      const a = $("#foot-pdf-" + l);
      if (a) a.textContent = ui("pdf_menu_" + l);
    });
    $("#foot-hours").textContent = ui("footer_hours");
    $("#foot-note").textContent = ui("footer_note");
    $("#foot-updated").textContent = ui("updated") + " " + (state.data ? state.data.meta.updated : "");
    const addrEn = "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul";
    const addrKo = "서울특별시 강서구 강서로29길 11, 1층 101호";
    $("#foot-addr").textContent = isKo() ? addrKo : addrEn;
    $("#foot-addr2").textContent = isKo() ? addrEn : addrKo;
    $("#foot-addr2").setAttribute("lang", isKo() ? "en" : "ko");
    themeBtn.setAttribute("title", ui("light_dark"));
    if (state.data) { renderTabs(); render(); updateTabFade(); }
  }

  /* --------------------------------------------------------------- data */
  async function load() {
    const res = await fetch("data/menu.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    data.sections.forEach((s) => { state.sectionsById[s.id] = s; });
    const langText = (o) => LANG_IDS.map((l) => {
      const b = o[l];
      if (!b) return "";
      return [b.name, b.blurb, b.origin, b.note, b.grapes, b.group, b.group_meta,
        (b.lines || []).join(" "), (b.pours || []).join(" ")].filter(Boolean).join(" ");
    }).join(" ");

    data.items.forEach((it) => {
      it._search = norm([
        it.name, it.korean_name, it.description, it.note, it.blurb, it.origin,
        it.grapes, it.style, it.abv, it.price_label,
        (it.tags || []).join(" "),
        langText(it),
        state.sectionsById[it.section] ? state.sectionsById[it.section].title : "",
        state.sectionsById[it.section] ? langText(state.sectionsById[it.section]) : "",
      ].join(" "));
      state.itemsById[it.id] = it;
      (state.itemsBySection[it.section] = state.itemsBySection[it.section] || []).push(it);
    });
    // an item can also appear on another tab (e.g. the Japanese tasting set on the Event page)
    data.items.forEach((it) => {
      (it.also_in || []).forEach((sid) => {
        (state.itemsBySection[sid] = state.itemsBySection[sid] || []).push(it);
      });
    });
    state.data = data;
    return data;
  }

  /* --------------------------------------------------------------- tabs */
  function tabLabel(t) {
    if (t.labels) return t8(t.labels);
    return isKo() && t.label_ko ? t.label_ko : t.label;
  }

  function renderTabs() {
    tabsEl.innerHTML = state.data.tabs.map((t) => `
      <button class="tab" role="tab" type="button" data-tab="${esc(t.id)}"
              aria-selected="${t.id === state.tab}">${esc(tabLabel(t))}</button>`).join("");
    // keep the active tab in view after a language switch
    revealActiveTab(false);
  }

  /* bring the active chip to the left edge of the strip (a scroll-snap point) */
  function revealActiveTab(smooth) {
    const active = tabsEl.querySelector('.tab[aria-selected="true"]');
    if (!active) return;
    const pad = 16;
    const max = tabsEl.scrollWidth - tabsEl.clientWidth;
    const target = Math.max(0, Math.min(max, active.offsetLeft - pad));
    if (Math.abs(target - tabsEl.scrollLeft) < 2) return;
    tabsEl.scrollTo({ left: target, behavior: smooth ? "smooth" : "auto" });
  }

  function syncTabs(activeId) {
    tabsEl.querySelectorAll(".tab").forEach((b) => {
      b.setAttribute("aria-selected", String(b.dataset.tab === activeId));
    });
  }

  function updateTabFade() {
    const wrap = $("#tabswrap");
    if (!wrap) return;
    const atEnd = tabsEl.scrollLeft + tabsEl.clientWidth >= tabsEl.scrollWidth - 2;
    wrap.classList.toggle("at-end", atEnd || tabsEl.scrollWidth <= tabsEl.clientWidth);
    wrap.classList.toggle("at-start", tabsEl.scrollLeft <= 2);
  }

  function setTab(id, opts = {}) {
    state.tab = id;
    if (opts.clearSearch) {
      qEl.value = "";
      state.q = "";
      clearEl.hidden = true;
    }
    syncTabs(id);
    revealActiveTab(true);
    if (history.replaceState) history.replaceState(null, "", state.q ? "#" : "#" + id);
    render();
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
    updateTabFade();
  }

  /* ------------------------------------------------------------- labels */
  const STYLE_KEYS = {
    "Blended whisky": "style_blended",
    "Blended malt whisky": "style_blended_malt",
    "Single malt whisky": "style_single_malt",
    "Bourbon whisky": "style_bourbon",
    "Rye whisky": "style_rye",
    "Red wine": "style_red_wine",
    "White wine": "style_white_wine",
    "Stout": "style_stout",
    "Lager": "style_lager",
    "Cognac": "style_cognac",
    "Dark rum": "style_dark_rum",
    "White rum": "style_white_rum",
    "Tequila": "style_tequila",
    "Vodka": "style_vodka",
    "Korean traditional spirit": "style_traditional",
    "Craft gin": "style_gin",
  };

  const GLASS_KEYS = { Short: "glass_short", Long: "glass_long", Hot: "glass_hot" };

  /* ABV badge: 2도 in Korean, ABV 2% everywhere else */
  function abvLabel(raw) {
    const s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    if (isKo()) {
      const approx = /^[≈~∼]/.test(s);
      const num = s.replace(/^[≈~∼]\s*/, "").replace(/%\s*$/, "").trim();
      return (approx ? "약 " : "") + num + "도";
    }
    return "ABV " + s.replace(/^abv\s*/i, "");
  }

  function glassLabel(g) {
    const k = GLASS_KEYS[g];
    return k ? ui(k) : g;
  }

  function styleLabel(s) {
    const k = STYLE_KEYS[s];
    return k ? ui(k) : s;
  }

  function priceLabel(label) {
    if (!label) return label;
    let m;
    if ((m = label.match(/^bottle(?:\s+(\d+)\s*ml)?$/))) {
      return ui("w_bottle") + (m[1] ? " " + m[1] + " ml" : "");
    }
    if ((m = label.match(/^(?:(\d+)\s*ml\s*can|can\s*(\d+)\s*ml)$/))) {
      return ui("w_can").replace("{n}", m[1] || m[2]);
    }
    if ((m = label.match(/^(\d+)\s*drams$/))) {
      return ui("w_dram").replace("{n}", m[1]);
    }
    return label;
  }

  const itemName = (it) => {
    const b = blk(it);
    return b && b.name ? b.name : it.name;
  };

  /* -------------------------------------------------------------- items */
  function priceHTML(it) {
    if (it.price == null) return "";
    if (it.section === "coffee") {
      const tw = it.price_takeaway
        ? ui("dinein") + " " + money(it.price_takeaway)
        : ui("dinein_only");
      return `${money(it.price)}<small>${tw}</small>`;
    }
    if (it.price_30 || it.second_price) {
      return `${money(it.price)}${it.price_label ? `<small>${esc(priceLabel(it.price_label))}</small>` : ""}`;
    }
    if (it.price_label && (!SPIRIT_SECTIONS.has(it.section) || !/^15 ml$/.test(it.price_label))) {
      return `${money(it.price)}<small>${esc(priceLabel(it.price_label))}</small>`;
    }
    if (it.price_label && /drams/.test(it.price_label)) {
      return `${money(it.price)}<small>${esc(priceLabel(it.price_label))}</small>`;
    }
    return money(it.price);
  }

  function chipsHTML(it) {
    const b = blk(it);
    const out = [];
    if (it.glass) {
      const s = [glassLabel(it.glass), it.strength].filter(Boolean).join(" ");
      out.push(`<span class="chip">${esc(s)}</span>`);
    } else if (it.style && !SPIRIT_SECTIONS.has(it.section)) {
      out.push(`<span class="chip">${esc(styleLabel(it.style))}</span>`);
    }
    if (it.abv) out.push(`<span class="chip abv">${esc(abvLabel(it.abv))}</span>`);
    if (!it.glass && it.strength) out.push(`<span class="chip">${esc(it.strength)}</span>`);
    const grapes = (b && b.grapes) || (isKo() && it.grapes_ko) || it.grapes;
    if (grapes) out.push(`<span class="chip">${esc(grapes)}</span>`);
    if (it.price_30) out.push(`<span class="chip price-chip">${isKo() ? "30ml" : "30 ml"} ${money(it.price_30)}</span>`);
    if (it.second_price) out.push(`<span class="chip price-chip">${esc(priceLabel(it.second_price_label))} ${money(it.second_price)}</span>`);
    if (it.flag === "Warning") out.push(`<span class="chip warn">⚠ ${esc(ui("warn"))}</span>`);
    const badge = (b && b.badge) || (isKo() && it.badge_ko) || it.badge;
    if (badge) out.push(`<span class="chip new">${esc(badge)}</span>`);
    return out.length ? `<div class="chips">${out.join("")}</div>` : "";
  }

  function bodyHTML(it, opts = {}) {
    const b = blk(it);
    const pours = (b && Array.isArray(b.pours) && b.pours.length) ? b.pours
      : (Array.isArray(it.pours) ? it.pours : null);
    const poursHTML = pours && pours.length
      ? `<ul class="pours">${pours.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";

    const origin = !opts.noOrigin ? ((b && b.origin) || it.origin) : null;
    const originHTML = origin ? `<p class="origin">${esc(origin)}</p>` : "";

    // in a translated language the block owns the blurb; the English one is never mixed in
    const blurb = b ? b.blurb : (opts.blurb || it.blurb);
    const blurbHTML = blurb ? `<p class="blurb">${esc(blurb)}</p>` : "";

    let descHTML = "";
    if (b && Array.isArray(b.lines) && b.lines.length) {
      descHTML = b.lines.map((l) => `<p class="desc">${esc(l)}</p>`).join("");
    } else if (it.description) {
      descHTML = `<p class="desc">${esc(it.description)}</p>`;
    }

    const note = b ? b.note : it.note;
    const noteHTML = note ? `<p class="note">${esc(note)}</p>` : "";
    const rating = b ? null : it.rating;
    const ratingHTML = rating
      ? `<p class="rating">${rating.split(/\s{2,}/).map((seg) =>
        `<span class="r">${esc(seg).replace(/ ([★])/g, "\u00a0$1")}</span>`).join("")}</p>`
      : "";
    return originHTML + blurbHTML + descHTML + poursHTML + noteHTML + ratingHTML;
  }

  function itemHTML(it, opts = {}) {
    const thumbCls = it.thumb === "tall" ? "tall"
      : it.section === "wine" ? "wine"
      : it.section === "beer" ? "beer" : "";
    const thumb = it.image
      ? `<button class="thumb ${thumbCls}" type="button" data-img="${esc(it.image)}"
                 data-cap="${esc(itemName(it))}" aria-label="${esc(itemName(it))}">
           <img src="${esc(it.image)}" alt="" loading="lazy" decoding="async">
         </button>`
      : "";
    const rank = opts.rank ? `<span class="rank">${esc(opts.rank)}</span>` : "";
    const kr = it.korean_name && !isKo() ? ` <span class="kr">${esc(it.korean_name)}</span>` : "";
    const rec = it.rec && !opts.noRec
      ? ` <span class="rec" aria-label="${esc(ui("rec"))}">★</span>` : "";

    return `
      <article class="item" id="i-${esc(it.id)}">
        ${thumb}
        <div class="body">
          <div class="line1">
            <h3 class="name">${rank}${esc(itemName(it))}${kr}${rec}</h3>
            <div class="price">${priceHTML(it)}</div>
          </div>
          ${chipsHTML(it)}
          ${opts.reason ? `<p class="pick-why">${esc(opts.reason)}</p>` : ""}
          ${bodyHTML(it, opts)}
        </div>
      </article>`;
  }

  function itemsHTML(items, opts) {
    let out = "", group = null;
    for (const it of items) {
      if (it.group && it.group !== group) {
        group = it.group;
        const b = blk(it);
        const gname = (b && b.group) || it.group;
        const gmeta = (b && b.group_meta) || it.group_meta;
        const gnote = (b && b.group_note) || it.group_note;
        const meta = gmeta ? `<span class="grp-meta">${esc(gmeta)}</span>` : "";
        const note = gnote ? `<p class="grp-note">${esc(gnote)}</p>` : "";
        out += `<div class="grp-head"><h3 class="grp">${esc(gname)}${meta}</h3>${note}</div>`;
      } else if (!it.group) {
        group = null;
      }
      out += itemHTML(it, opts);
    }
    return out;
  }

  /* ------------------------------------------------------------ sections */
  function sectionHTML(sec, items, opts = {}) {
    if (!items.length) return "";
    const sk = blk(sec) || sec;
    const title = sk.title;
    if (opts.compact) {
      return `<h2 class="sec-head-sm">${esc(title)}<span class="count">${items.length}</span></h2>
        <div class="items">${itemsHTML(items, opts)}</div>`;
    }
    const sub = sk.subtitle ? `<p class="sec-sub">${esc(sk.subtitle)}</p>` : "";
    const note = sk.note ? `<p class="sec-note">${esc(sk.note)}</p>` : "";
    const heading = opts.hideTitle ? "" : `<h2>${esc(title)}</h2>`;
    return `
      <section class="sec" id="sec-${esc(sec.id)}" aria-label="${esc(title)}">
        <header class="sec-head${opts.hideTitle ? " sec-head-plain" : ""}">
          ${heading}
          ${sub}${note}
        </header>
        <div class="items">${itemsHTML(items, opts)}</div>
      </section>`;
  }

  function infoHTML(only = null) {
    const cards = (state.data.info || []).filter((c) =>
      only ? only.includes(c.id) : c.id !== "whisky-start");
    if (!cards.length) return "";
    const body = cards.map((c) => {
      const k = blk(c) || c;
      const lines = (k.lines || []).map((l) => `<p>${esc(l)}</p>`).join("");
      const steps = (k.steps || []).map((s) => `
              <div class="step">
                <span class="step-n">${esc(s.n)}</span>
                <div class="step-body">
                  <h4>${esc(s.title)}</h4>
                  ${(s.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}
                </div>
              </div>`).join("");
      const note = k.note ? `<p class="note">${esc(k.note)}</p>` : "";
      return `<div class="info-card"><h3>${esc(k.title)}</h3>${lines}${steps}${note}</div>`;
    }).join("");
    if (only) return `<div class="info info-inline">${body}</div>`;
    return `
      <section class="sec" id="sec-info" aria-label="${esc(ui("goodtoknow"))}">
        <header class="sec-head">
          <h2>${esc(ui("goodtoknow"))}</h2>
          <p class="sec-sub">${esc(ui("goodtoknow_sub"))}</p>
        </header>
        <div class="info">${body}</div>
      </section>`;
  }

  function bestHTML() {
    const best = state.data.best;
    const bk = blk(best) || best;
    const groups = best.groups.map((g, i) => {
      // a translated best block carries plain strings for the group titles
      const koTitle = bk.groups && typeof bk.groups[i] === "string" ? bk.groups[i] : null;
      const title = koTitle || g.title;
      const items = g.items.map((ref) => {
        const it = state.itemsById[ref.id];
        if (!it) return "";
        return itemHTML(it, { rank: ref.rank, blurb: ref.blurb, noOrigin: !!ref.blurb });
      }).join("");
      return `
        <section class="group" aria-label="${esc(title)}">
          <h2 class="group-head">${esc(title)}</h2>
          <div class="items">${items}</div>
        </section>`;
    }).join("");
    return `
      <header class="sec-head" style="padding-top:20px">
        <h2>${esc(bk.title)}</h2>
        <p class="sec-sub">${esc(bk.subtitle)}</p>
      </header>${groups}`;
  }

  /* --------------------------------------------------------------- guide */
  function guideHTML() {
    const tab = state.data.tabs.find((t) => t.id === "guide");
    const title = tab ? tabLabel(tab) : "";
    const links = [
      { id: "cocktail_pick", emoji: "🍸" },
      { id: "whisky_pick", emoji: "🥃" },
      { id: "best", emoji: "⭐" },
      { id: "all", emoji: "📖" },
    ].map((l) => {
      const t = state.data.tabs.find((x) => x.id === l.id);
      return `<button class="guide-link" type="button" data-goto="${esc(l.id)}">
        <span class="guide-emoji" aria-hidden="true">${l.emoji}</span>
        <span class="guide-label">${esc(t ? tabLabel(t) : l.id)}</span>
      </button>`;
    }).join("");
    const cards = (state.data.info || []).filter((c) => c.id !== "whisky-start");
    const body = cards.map((c) => {
      const k = blk(c) || c;
      const lines = (k.lines || []).map((l) => `<p>${esc(l)}</p>`).join("");
      const steps = (k.steps || []).map((s) => `
              <div class="step">
                <span class="step-n">${esc(s.n)}</span>
                <div class="step-body">
                  <h4>${esc(s.title)}</h4>
                  ${(s.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}
                </div>
              </div>`).join("");
      const note = k.note ? `<p class="note">${esc(k.note)}</p>` : "";
      return `<div class="info-card"><h3>${esc(k.title)}</h3>${lines}${steps}${note}</div>`;
    }).join("");
    return `
      <section class="guide">
        <header class="sec-head" style="padding-top:20px">
          <h2>${esc(title)}</h2>
          <p class="sec-sub">${esc(ui("guide_sub"))}</p>
        </header>
        <div class="guide-links">${links}</div>
        ${pdfStrip()}
        <div class="info">${body}</div>
      </section>`;
  }

  /* --------------------------------------------------------------- picks */
  const pickCfg = (kind) => {
    const all = state.data.picks || {};
    const cur = all[state.lang] || all.en || {};
    return cur[kind] || (all.en || {})[kind] || null;
  };
  const pickSel = (kind) => state.picks[kind];

  /* Strength bands with no hole: 0 % · 2–9 % · 10–20 % · 21 % +. Every pour on the
     cocktail lists lands in exactly one of them, so no answer is unreachable. A drink
     whose ABV is not printed on the menu carries its band in `pick_band` — the band is
     ours, the number is never invented. */
  const BAND_ORDER = ["none", "light", "mid", "heavy"];
  const bandOf = (abv) => (abv == null ? null
    : abv <= 0 ? "none" : abv <= 9 ? "light" : abv <= 20 ? "mid" : "heavy");

  /* Every cocktail carries its own taste list, written from the recipe, in the five
     words Bar Assistant's tag set uses: sweet · citrus · bitter · dry · fizz.
     dry is not bitter — an unsweetened spirit-and-soda highball, a martini, a Godfather,
     an Old Fashioned or a Manhattan is dry, while only Campari / Aperol / bitters /
     roasted-stout drinks are bitter. A gimlet, a gin & tonic or a gin rickey is neither:
     it is citrus, and 지훈 님 asked for exactly that. */
  const TASTE_KEYS = ["sweet", "citrus", "bitter", "dry", "fizz"];

  function cockProfile(it) {
    if (it._cp) return it._cp;
    const list = Array.isArray(it.taste) ? it.taste : [];
    const flavours = {};
    for (const k of TASTE_KEYS) flavours[k] = list.includes(k) ? 1 : 0;
    const abv = abvNum(it);
    const p = {
      abv,
      band: bandOf(abv) || (BAND_ORDER.includes(it.pick_band) ? it.pick_band : "light"),
      style: it.section === "highball" ? "highball"
        : (it.section === "short" || it.glass === "Short") ? "short" : "long",
      flavours,
    };
    it._cp = p;
    return p;
  }

  /* NESSIE 12-axis distillery profiles — body, sweetness, smoky, medicinal, tobacco,
     honey, spicy, winey, nutty, malty, fruity, floral, each 0…4. Source: the public
     University of Strathclyde / WhiskyClassified dataset (Wishart) as distributed with
     cuducos/whiskyton (MIT). Internal arithmetic only: no score or axis value is ever
     printed on the page, only the friendly family words. */
  const WHISKY_VECTORS = {
    "w-glenfiddich-15": [1, 3, 1, 0, 0, 0, 0, 0, 0, 2, 2, 2],
    "w-glenfiddich-18": [1, 3, 1, 0, 0, 0, 0, 0, 0, 2, 2, 2],
    "w-macallan-12-double-cask": [4, 3, 1, 0, 0, 2, 1, 4, 2, 2, 3, 1],
    "w-balvenie-12-doublewood": [3, 2, 1, 0, 0, 3, 2, 1, 0, 2, 2, 2],
    "w-glenallachie-12": [1, 3, 1, 0, 0, 1, 1, 0, 1, 2, 2, 2],
    "w-glenallachie-15": [1, 3, 1, 0, 0, 1, 1, 0, 1, 2, 2, 2],
    "w-glen-grant-15": [1, 2, 0, 0, 0, 1, 0, 1, 2, 1, 2, 1],
    "w-benriach-12": [2, 2, 1, 0, 0, 2, 2, 0, 0, 2, 3, 2],
    "w-aberlour-12": [3, 3, 1, 0, 0, 4, 3, 2, 2, 3, 3, 2],
    "w-aberlour-abunadh": [3, 3, 1, 0, 0, 4, 3, 2, 2, 3, 3, 2],
    "w-benromach-10": [2, 2, 2, 0, 0, 2, 2, 1, 2, 2, 2, 2],
    "w-benromach-2014-cs": [2, 2, 2, 0, 0, 2, 2, 1, 2, 2, 2, 2],
    "w-dalmore-12": [3, 2, 2, 1, 0, 1, 2, 2, 1, 2, 3, 1],
    "w-dalmore-15": [3, 2, 2, 1, 0, 1, 2, 2, 1, 2, 3, 1],
    "w-glenmorangie-12-original": [2, 2, 1, 1, 0, 1, 2, 0, 2, 1, 2, 2],
    "w-glenmorangie-15-lasanta": [2, 2, 1, 1, 0, 1, 2, 0, 2, 1, 2, 2],
    "w-glenmorangie-14-quinta-ruban": [2, 2, 1, 1, 0, 1, 2, 0, 2, 1, 2, 2],
    "w-glenmorangie-16-nectar": [2, 2, 1, 1, 0, 1, 2, 0, 2, 1, 2, 2],
    "w-glendronach-12": [4, 2, 2, 0, 0, 2, 1, 4, 2, 2, 2, 0],
    "w-royal-brackla-12": [2, 3, 2, 1, 1, 1, 2, 1, 0, 2, 3, 2],
    "w-glenfarclas-105": [2, 4, 1, 0, 0, 1, 2, 3, 2, 3, 2, 2],
    "w-glenfarclas-12": [2, 4, 1, 0, 0, 1, 2, 3, 2, 3, 2, 2],
    "w-glenfarclas-heritage": [2, 4, 1, 0, 0, 1, 2, 3, 2, 3, 2, 2],
    "w-glenfarclas-12-cs-b5": [2, 4, 1, 0, 0, 1, 2, 3, 2, 3, 2, 2],
    "w-aberfeldy-16": [2, 2, 2, 0, 0, 2, 1, 2, 2, 2, 2, 2],
    "w-highland-park-12": [2, 2, 3, 1, 0, 2, 1, 1, 1, 2, 1, 1],
    "w-oban-14": [2, 2, 2, 2, 0, 0, 2, 0, 2, 2, 2, 0],
    "w-arran-sherry-cask": [2, 3, 1, 1, 0, 1, 1, 1, 0, 1, 1, 2],
    "w-arran-port-cask": [2, 3, 1, 1, 0, 1, 1, 1, 0, 1, 1, 2],
    "w-ardbeg-10": [4, 1, 4, 4, 0, 0, 2, 0, 1, 2, 1, 0],
    "w-ardbeg-corryvreckan": [4, 1, 4, 4, 0, 0, 2, 0, 1, 2, 1, 0],
    "w-laphroaig-quarter-cask": [4, 2, 4, 4, 1, 0, 0, 1, 1, 1, 0, 0],
    "w-lagavulin-16": [4, 1, 4, 4, 1, 0, 1, 2, 1, 1, 1, 0],
    "w-octomore-15-1": [1, 1, 2, 2, 0, 2, 2, 1, 2, 2, 2, 2],
    "w-aberlour-abunadh-b77": [3, 3, 1, 0, 0, 4, 3, 2, 2, 3, 3, 2],
  };

  /* whisky traits, checked against the cask and origin printed on the menu and the two
     axes of the Diageo / Dave Broom single malt flavour map (light↔rich, delicate↔smoky):
     sherry = sherry, port or sweet-wine cask (the rich side); vanilla = bourbon cask and
     the honey/caramel language (the light side); peat = peated malt or Islay smoke /
     "smoky"; japanese = japan. A peated whisky is never offered as the vanilla answer.
     Whisky notes are authored per bottle in data/menu.json, from the cask and origin
     printed on the menu; nothing is inferred from stray words in the tasting prose. */
  const TRAIT_KEYS = ["peat", "sherry", "vanilla", "japanese"];

  /* the aroma answers and the traits each one promises. `셰리` and `피트 & 셰리` are two
     different questions: a guest who taps 셰리 must never get a smoky dram back, and one
     who taps 피트 & 셰리 wants only the bottles that carry both at once. */
  const STYLE_TRAITS = {
    peat: ["peat"],
    sherry: ["sherry"],
    peat_sherry: ["peat", "sherry"],
    vanilla: ["vanilla"],
    japanese: ["japanese"],
  };
  /* a clean bourbon/refill-cask peat stands ahead of a sherry-finished smoke bomb when
     피트·스모키 is asked for; the tier sits far above any taste score, so it always wins */
  const PEAT_TIER = 1000;

  function whiskyProfile(it) {
    if (it._wp) return it._wp;
    const list = Array.isArray(it.notes) ? it.notes : [];
    const traits = {};
    for (const k of TRAIT_KEYS) traits[k] = list.includes(k) ? 1 : 0;
    const abv = abvNum(it);
    const p = {
      abv,
      traits,
      vec: WHISKY_VECTORS[it.id] || null,
      body: abv != null && abv > 44 ? "bold" : "soft",
      form: it.section === "tasting_set" ? "set" : "single",
    };
    it._wp = p;
    return p;
  }

  /* the three families a guest can name, used for the seed list and the reason line */
  function whiskyFamily(it) {
    const notes = Array.isArray(it.notes) ? it.notes : [];
    if (notes.includes("peat")) return "peat";
    if (notes.includes("sherry")) return "sherry";
    return "honey";
  }

  function cocktailCandidates() {
    return state.data.items.filter((it) => COCKTAIL_PICK_SECTIONS.has(it.section));
  }

  function whiskyCandidates() {
    const out = [];
    for (const it of state.data.items) {
      if (WHISKY_PICK_SECTIONS.has(it.section)) { out.push(it); continue; }
      if (it.section === "event" && (it.tags || []).includes("whisky") && !it.dupOf) out.push(it);
    }
    return out;
  }

  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  /* sort by score, then shuffle inside each tie — the same answer twice never gives the
     same order twice, while the hard filters above stay untouched */
  function rankShuffled(scored, limit) {
    const byScore = new Map();
    for (const { it, s } of scored) {
      if (!byScore.has(s)) byScore.set(s, []);
      byScore.get(s).push(it);
    }
    const out = [];
    const seen = new Set();
    for (const s of [...byScore.keys()].sort((a, b) => b - a)) {
      for (const it of shuffle(byScore.get(s))) {
        const key = norm(itemName(it));
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(it);
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  function scoreCocktail(it) {
    let s = 0;
    if ((it.tags || []).includes("classic")) s += 1;
    if (it.rec) s += 0.6;
    return s;
  }

  /* the NESSIE axes that answer each aroma question, for the bottles we have a
     distillery profile for; the other bottles fall back to the authored notes */
  const STYLE_AXIS = {
    peat: (v) => v[2] * 2 + v[3] * 1.4,
    sherry: (v) => v[7] * 1.8 + v[1] * 0.9 + v[10] * 0.6,
    vanilla: (v) => v[5] * 1.4 + v[9] * 0.7 + v[8] * 0.5 + v[1] * 0.5 - v[2] * 1.6,
  };

  function scoreWhisky(it, sel) {
    const p = whiskyProfile(it);
    let s = 0;
    const tr = sel.style;
    if (tr && tr !== "any") {
      if (tr === "peat") {
        // the clean peat first, the peat & sherry bottles after them
        s += (p.traits.sherry ? 0 : PEAT_TIER) + (p.vec ? STYLE_AXIS.peat(p.vec) : 4);
      } else if (tr === "peat_sherry") {
        s += PEAT_TIER + (p.vec ? STYLE_AXIS.peat(p.vec) : 4);
      } else if (tr === "japanese") {
        s += p.traits.japanese ? 8 : -3;
      } else if (p.vec) {
        s += STYLE_AXIS[tr](p.vec);
      } else {
        const n = p.traits[tr] || 0;
        s += n > 0 ? 4 + Math.min(4, n) : -3;
      }
    }
    // heavy peat covers the gentle notes: a smoke bomb is no answer to "vanilla & honey"
    if (tr === "vanilla" && p.traits.peat > 0) s -= 5;
    const body = sel.body;
    if (body && body !== "any") {
      if (p.vec) {
        const target = body === "bold" ? 3.4 : 1.4;
        s += Math.max(0, 3 - Math.abs(p.vec[0] - target)) * 2.2;
      } else {
        s += body === p.body ? 5 : -2;
      }
      if (body === "bold" && p.abv && p.abv > 44) s += 0.8;
      if (body === "soft" && p.abv && p.abv <= 43) s += 0.4;
    }
    const form = sel.form;
    if (form && form !== "any") s += form === p.form ? 6 : -4;
    if (it.rec) s += 0.5;
    return s;
  }

  /* the answer to the style/form question is a filter, not a preference:
     "a tasting set" should never come back with single drams and vice versa */
  function pickResults(kind, sel, cfg) {
    const limit = (cfg && cfg.limit) || PICK_LIMIT;

    if (kind === "cocktail") {
      const band = sel.strength && sel.strength !== "any" ? sel.strength : null;
      const taste = sel.taste && sel.taste !== "any" ? sel.taste : null;
      const style = sel.style && sel.style !== "any" ? sel.style : null;
      let pool = cocktailCandidates();
      // taste and strength are promises: nothing outside them is ever returned
      if (taste) pool = pool.filter((it) => cockProfile(it).flavours[taste] > 0);
      if (band) pool = pool.filter((it) => cockProfile(it).band === band);
      // style is a preference: if the taste and the strength leave no highball, a long
      // drink is better than an empty screen
      if (style) {
        const styled = pool.filter((it) => cockProfile(it).style === style);
        if (styled.length) pool = styled;
      }
      if (!pool.length) return { items: [], empty: true };
      return { items: rankShuffled(pool.map((it) => ({ it, s: scoreCocktail(it) })), limit), empty: false };
    }

    let pool = whiskyCandidates();
    const form = sel.form;
    if (form && form !== "any") pool = pool.filter((it) => whiskyProfile(it).form === form);
    /* the aroma answer is a hard filter, never a hint:
       · sherry → sherry/wine-cask whisky with NO peat, so nothing smoky slips in
       · peat → every peated bottle, the clean peat ahead of the peat & sherry ones
       · peat_sherry → only the bottles that carry both at once
       · vanilla → bourbon-cask character, never a peated dram
       · japanese → Japan only
       A combination that truly holds nothing says so instead of silently widening. */
    const style = sel.style && sel.style !== "any" ? sel.style : null;
    if (style === "japanese") {
      pool = pool.filter((it) => whiskyProfile(it).traits.japanese > 0);
    } else if (style === "sherry") {
      pool = pool.filter((it) => {
        const tr = whiskyProfile(it).traits;
        return tr.sherry > 0 && tr.peat === 0;
      });
    } else if (style === "peat_sherry") {
      pool = pool.filter((it) => {
        const tr = whiskyProfile(it).traits;
        return tr.peat > 0 && tr.sherry > 0;
      });
    } else if (style === "peat") {
      pool = pool.filter((it) => whiskyProfile(it).traits.peat > 0);
    } else if (style === "vanilla") {
      pool = pool.filter((it) => {
        const tr = whiskyProfile(it).traits;
        return tr.vanilla > 0 && tr.peat === 0;
      });
    }
    if (sel.body && sel.body !== "any") {
      const band = pool.filter((it) => whiskyProfile(it).body === sel.body);
      const other = pool.filter((it) => whiskyProfile(it).body !== sel.body);
      if (band.length >= 3) pool = band;
      else if (band.length) pool = band.concat(other);
    }
    if (!pool.length) return { items: [], empty: true };
    return { items: rankShuffled(pool.map((it) => ({ it, s: scoreWhisky(it, sel) })), limit), empty: false };
  }

  /* ---- "a whisky I liked, only similar" --------------------------------- */
  function pearson(x, y) {
    const n = x.length;
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) {
      sx += x[i]; sy += y[i];
      sxx += x[i] * x[i]; syy += y[i] * y[i];
      sxy += x[i] * y[i];
    }
    const num = sxy - (sx * sy) / n;
    const den = Math.sqrt((sxx - (sx * sx) / n) * (syy - (sy * sy) / n));
    return den ? num / den : 0;
  }

  /* seeds: the bottles that have a published distillery profile — one tap is enough,
     no questionnaire. Grouped by family so a guest can find their bottle quickly. */
  function seedGroups() {
    const fam = { peat: [], sherry: [], honey: [] };
    for (const it of whiskyCandidates()) {
      if (!WHISKY_VECTORS[it.id]) continue;
      fam[whiskyFamily(it)].push(it);
    }
    const collate = new Intl.Collator(state.lang);
    return ["peat", "sherry", "honey"]
      .map((k) => ({ key: k, items: fam[k].sort((a, b) => collate.compare(itemName(a), itemName(b))) }))
      .filter((g) => g.items.length);
  }

  function similarWhisky(seedId, limit) {
    const seedVec = WHISKY_VECTORS[seedId];
    if (!seedVec) return [];
    const scored = whiskyCandidates()
      .filter((it) => it.id !== seedId && WHISKY_VECTORS[it.id])
      .map((it) => ({ it, r: Math.round(pearson(seedVec, WHISKY_VECTORS[it.id]) * 1000) / 1000 }));
    return rankShuffled(scored.map((x) => ({ it: x.it, s: x.r })), limit);
  }

  function reasonCocktail(it, sel, cfg) {
    const p = cockProfile(it);
    const out = [];
    const abvText = abvLabel(it.abv);
    out.push((abvText ? abvText + " " : "") + t8(cfg.abvWords[p.band]));
    const order = [];
    if (sel.taste && sel.taste !== "any" && p.flavours[sel.taste] > 0) order.push(sel.taste);
    TASTE_KEYS.forEach((k) => { if (p.flavours[k] > 0 && !order.includes(k)) order.push(k); });
    order.slice(0, 2).forEach((k) => out.push(t8(cfg.flavourWords[k])));
    out.push(t8(cfg.styleWords[p.style]));
    return out.filter(Boolean).join(" · ");
  }

  function reasonWhisky(it, sel, cfg) {
    const p = whiskyProfile(it);
    const out = [];
    const order = [];
    const style = sel.style && sel.style !== "any" ? sel.style : null;
    const covered = style ? (STYLE_TRAITS[style] || [style]) : [];
    // the chosen smell leads the line as its own family word ("peat & sherry", never
    // "peat & smoke · sherry & dried fruit" saying the same thing twice)
    if (style && covered.every((k) => p.traits[k] > 0)) order.push(style);
    Object.entries(p.traits).sort((a, b) => b[1] - a[1])
      .forEach(([k, v]) => {
        if (v > 0 && !order.includes(k) && !covered.includes(k)) order.push(k);
      });
    order.slice(0, 2).forEach((k) => out.push(t8(cfg.traitWords[k])));
    const abvText = abvLabel(it.abv);
    if (abvText) out.push(abvText);
    out.push(t8(cfg.bodyWords[p.body]));
    out.push(t8(cfg.formWords[p.form]));
    return out.filter(Boolean).join(" · ");
  }

  function reasonSimilar(it, cfg) {
    const words = t8(cfg.familyWords[whiskyFamily(it)]);
    return t8(cfg.sim.why).replace("{words}", words);
  }

  function pickChipsHTML(kind, cfg, sel) {
    return cfg.questions.map((q, qi) => `
      <div class="pick-q">
        <p class="pick-qlabel"><span class="pick-qn">${qi + 1}</span>${esc(t8(q.label))}</p>
        <div class="pick-chips" role="group" aria-label="${esc(t8(q.label))}">
          ${q.chips.map((c) => `
            <button class="pchip" type="button" data-pick="${esc(kind)}" data-q="${esc(q.id)}"
                    data-v="${esc(c.id)}" aria-pressed="${sel[q.id] === c.id}">
              ${c.emoji ? `<span class="pchip-emoji" aria-hidden="true">${esc(c.emoji)}</span>` : ""}${esc(t8(c.label))}
            </button>`).join("")}
        </div>
      </div>`).join("");
  }

  function seedSelectHTML(cfg) {
    const groups = seedGroups();
    return `
      <div class="pick-q seed-q">
        <label class="pick-qlabel" for="seedsel">${esc(t8(cfg.sim.label))}</label>
        <select id="seedsel" class="seedsel" aria-label="${esc(t8(cfg.sim.label))}">
          <option value="">${esc(t8(cfg.sim.placeholder))}</option>
          ${groups.map((g) => `<optgroup label="${esc(t8(cfg.familyWords[g.key]))}">
            ${g.items.map((it) => `<option value="${esc(it.id)}"${state.wseed === it.id ? " selected" : ""}>${esc(itemName(it))}</option>`).join("")}
          </optgroup>`).join("")}
        </select>
      </div>`;
  }

  function pickHTML(kind) {
    const cfg = pickCfg(kind);
    if (!cfg) return "";
    const sel = pickSel(kind);
    const answered = cfg.questions.some((q) => sel[q.id] && sel[q.id] !== "any");

    let tools = "";
    let body = "";
    if (kind === "whisky") {
      const mode = state.wmode;
      const modes = `<div class="pick-modes" role="group" aria-label="${esc(t8(cfg.title))}">
        <button class="wmode" type="button" data-wmode="cond" aria-pressed="${mode === "cond"}">${esc(t8(cfg.modes.cond))}</button>
        <button class="wmode" type="button" data-wmode="sim" aria-pressed="${mode === "sim"}">${esc(t8(cfg.modes.sim))}</button>
      </div>`;
      if (mode === "sim") {
        const seed = state.wseed && state.itemsById[state.wseed];
        tools = modes + seedSelectHTML(cfg);
        if (!seed || !WHISKY_VECTORS[seed.id]) {
          body = `<p class="pick-hint">${esc(t8(cfg.sim.hint))}</p>`;
        } else {
          const top = similarWhisky(seed.id, PICK_LIMIT);
          body = `<p class="pick-count">${esc(t8(cfg.sim.count)
            .replace("{seed}", itemName(seed)).replace("{n}", top.length))}</p>
            <p class="pick-note">${esc(t8(cfg.sim.note))}</p>
            <div class="items pick-items">${top.map((it) => itemHTML(it, {
              reason: reasonSimilar(it, cfg), noRec: false,
            })).join("")}</div>`;
        }
        return `
      <section class="pick" id="pick-${esc(kind)}">
        <header class="pick-head">
          <h2 class="pick-title"><span class="pick-emoji" aria-hidden="true">${esc(cfg.emoji)}</span>${esc(t8(cfg.title))}</h2>
          <p class="pick-sub">${esc(t8(cfg.subtitle))}</p>
        </header>
        <div class="pick-tools">${tools}</div>
        <div class="pick-out" aria-live="polite">${body}</div>
      </section>`;
      }
      tools = modes + pickChipsHTML(kind, cfg, sel);
    } else {
      tools = pickChipsHTML(kind, cfg, sel);
    }

    if (!answered) {
      body = `<p class="pick-hint">${esc(t8(cfg.hint))}</p>`;
    } else {
      const res = pickResults(kind, sel, cfg);
      if (res.empty) {
        body = `<p class="pick-empty">${esc(t8(cfg.empty))}</p>`;
      } else {
        body = `<p class="pick-count">${esc(t8(cfg.count).replace("{n}", res.items.length))}</p>
        <div class="items pick-items">${res.items.map((it) => itemHTML(it, {
          reason: kind === "cocktail" ? reasonCocktail(it, sel, cfg) : reasonWhisky(it, sel, cfg),
          noRec: false,
        })).join("")}</div>`;
      }
    }

    const resetLabel = kind === "whisky" && state.wmode === "sim" ? null : cfg.reset;
    return `
      <section class="pick" id="pick-${esc(kind)}">
        <header class="pick-head">
          <h2 class="pick-title"><span class="pick-emoji" aria-hidden="true">${esc(cfg.emoji)}</span>${esc(t8(cfg.title))}</h2>
          <p class="pick-sub">${esc(t8(cfg.subtitle))}</p>
        </header>
        <div class="pick-tools">
          ${tools}
          ${resetLabel ? `<button class="pick-reset" type="button" data-reset="${esc(kind)}" ${answered ? "" : "hidden"}>
            ${esc(t8(cfg.reset))}
          </button>` : ""}
        </div>
        <div class="pick-out" aria-live="polite">${body}</div>
      </section>`;
  }

  function pdfStrip() {
    return `<div class="pdf-strip">
      <a class="pdf-btn" href="assets/woodenTAMPER_Menu_KO.pdf" target="_blank" rel="noopener">
        ${esc(ui("pdf_menu_ko"))}
      </a>
      <a class="pdf-btn" href="assets/woodenTAMPER_Menu_EN.pdf" target="_blank" rel="noopener">
        ${esc(ui("pdf_menu_en"))}
      </a>
    </div>`;
  }

  /* -------------------------------------------------------------- search */
  function searchResults(q) {
    const tokens = norm(q).split(" ").filter(Boolean);
    if (!tokens.length) return null;
    return state.data.items.filter((it) => tokens.every((t) => it._search.includes(t)));
  }

  /* -------------------------------------------------------------- render */
  function render() {
    if (!state.data) return;
    const q = state.q.trim();

    if (q) {
      syncTabs(null);
      const hits = searchResults(q) || [];
      const head = hits.length
        ? `<p class="results-head">${esc(ui("results").replace("{n}", hits.length).replace("{q}", q))}</p>`
        : `<p class="results-head">${esc(ui("noresult").replace("{q}", q))}</p>`;
      if (!hits.length) {
        menuEl.innerHTML = head;
        return;
      }
      const order = state.data.tabs.find((t) => t.id === "all").sections;
      const bySection = {};
      hits.forEach((it) => { (bySection[it.section] = bySection[it.section] || []).push(it); });
      menuEl.innerHTML = head + order.map((sid) => {
        const sec = state.sectionsById[sid];
        const items = bySection[sid];
        if (!sec || !items) return "";
        return sectionHTML(sec, items, { compact: true });
      }).join("");
      return;
    }

    syncTabs(state.tab);

    if (state.tab === "guide") {
      menuEl.innerHTML = guideHTML();
      return;
    }

    if (PICK_TABS.has(state.tab)) {
      const kind = state.tab === "cocktail_pick" ? "cocktail" : "whisky";
      menuEl.innerHTML = pickHTML(kind);
      return;
    }

    if (state.tab === "best") {
      menuEl.innerHTML = bestHTML();
      return;
    }

    const tab = state.data.tabs.find((t) => t.id === state.tab) || state.data.tabs[0];
    const single = tab.sections.length === 1;
    let html = tab.sections.map((sid) => {
      const sec = state.sectionsById[sid];
      if (!sec) return "";
      // a tab that is exactly one section already carries that name on the tab chip
      const secTitle = (blk(sec) || sec).title;
      const hideTitle = single && secTitle === tabLabel(tab);
      const block = sectionHTML(sec, state.itemsBySection[sid] || [], { hideTitle });
      return sid === "tasting_set" ? block + infoHTML(["whisky-start"]) : block;
    }).join("");

    if (tab.info) html = pdfStrip() + html + infoHTML();
    if (!html) html = `<p class="results-head">—</p>`;
    menuEl.innerHTML = html;
  }

  function updatePick(kind, qid, val) {
    const sel = pickSel(kind);
    sel[qid] = sel[qid] === val ? null : val;   // tap the chosen chip again to clear it
    const out = menuEl.querySelector(".pick-out");
    const tmp = document.createElement("div");
    tmp.innerHTML = pickHTML(kind);
    const fresh = tmp.querySelector(".pick-out");
    if (out && fresh) out.innerHTML = fresh.innerHTML;
    menuEl.querySelectorAll(`.pchip[data-pick="${kind}"]`).forEach((b) => {
      b.setAttribute("aria-pressed", String(sel[b.dataset.q] === b.dataset.v));
    });
    const reset = menuEl.querySelector(`.pick-reset[data-reset="${kind}"]`);
    if (reset) reset.hidden = !kind || !Object.values(sel).some((v) => v && v !== "any");
  }

  function setWhiskyMode(mode) {
    state.wmode = mode === "sim" ? "sim" : "cond";
    render();
  }

  function resetPick(kind) {
    state.picks[kind] = {};
    if (kind === "whisky") state.wseed = null;
    render();
  }

  /* ------------------------------------------------------------ lightbox */
  function openLightbox(src, caption) {
    const lb = $("#lb");
    $("#lbimg").src = src;
    $("#lbimg").alt = caption || "";
    $("#lbcap").textContent = caption || "";
    lb.hidden = false;
    document.body.style.overflow = "hidden";
    $("#lbclose").focus();
  }

  function closeLightbox() {
    $("#lb").hidden = true;
    $("#lbimg").removeAttribute("src");
    document.body.style.overflow = "";
  }

  /* ---------------------------------------------------------------- init */
  function bind() {
    tabsEl.addEventListener("click", (e) => {
      const b = e.target.closest(".tab");
      if (!b) return;
      setTab(b.dataset.tab, { clearSearch: true });
    });
    tabsEl.addEventListener("scroll", updateTabFade, { passive: true });
    window.addEventListener("resize", updateTabFade);

    let t = 0;
    qEl.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        state.q = qEl.value;
        clearEl.hidden = !state.q;
        render();
      }, 110);
    });
    qEl.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        qEl.value = ""; state.q = ""; clearEl.hidden = true; render();
      }
    });
    clearEl.addEventListener("click", () => {
      qEl.value = ""; state.q = ""; clearEl.hidden = true; render(); qEl.focus();
    });

    menuEl.addEventListener("click", (e) => {
      const go = e.target.closest(".guide-link");
      if (go) { setTab(go.dataset.goto, { clearSearch: true }); return; }
      const wm = e.target.closest(".wmode");
      if (wm) { setWhiskyMode(wm.dataset.wmode); return; }
      const chip = e.target.closest(".pchip");
      if (chip) { updatePick(chip.dataset.pick, chip.dataset.q, chip.dataset.v); return; }
      const reset = e.target.closest(".pick-reset");
      if (reset) { resetPick(reset.dataset.reset); return; }
      const th = e.target.closest(".thumb");
      if (th) openLightbox(th.dataset.img, th.dataset.cap);
    });
    menuEl.addEventListener("change", (e) => {
      if (e.target.id !== "seedsel") return;
      state.wseed = e.target.value || null;
      const sec = menuEl.querySelector("#pick-whisky");
      if (!sec) return;
      const tmp = document.createElement("div");
      tmp.innerHTML = pickHTML("whisky");
      const fresh = tmp.querySelector("#pick-whisky .pick-out");
      const out = sec.querySelector(".pick-out");
      if (fresh && out) out.innerHTML = fresh.innerHTML;
    });
    $("#lb").addEventListener("click", (e) => {
      if (e.target.id === "lb" || e.target.closest(".lb-close")) closeLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !$("#lb").hidden) closeLightbox();
    });
  }

  async function init() {
    initTheme();
    initLang();
    bind();
    try {
      await load();
      const hash = (location.hash || "").replace("#", "");
      if (hash && state.data.tabs.some((t) => t.id === hash)) state.tab = hash;
      setLang(state.lang);
      updateTabFade();
      menuEl.setAttribute("aria-busy", "false");
    } catch (err) {
      document.documentElement.lang = state.lang;
      menuEl.innerHTML = `<div class="loading">${esc(ui("error"))}</div>`;
      menuEl.setAttribute("aria-busy", "false");
      console.error(err);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
