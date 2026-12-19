/* woodenTAMPER — bar menu
   Renders data/menu.json · 한국어 / English / Deutsch / 日本語 / 简体中文 / 繁體中文 / Монгол / Русский / Español.
   Tabs, search, language picker, guide, best collection, picture viewer. No dependencies. */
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
  /* tabs that used to exist and must never open on a stale link: they land on the guide */
  const RETIRED_TABS = { cocktail_pick: "guide", "cocktail-pick": "guide",
    whisky_pick: "guide", "whisky-pick": "guide" };

  const state = {
    tab: "guide", q: "", data: null, lang: "en",
    itemsBySection: {}, itemsById: {}, sectionsById: {},
    cards: [], cardIndex: {}, cardOpen: false, cardPos: 0, cardFlipped: false,
  };

  const SPIRIT_SECTIONS = new Set(["blended", "single_malt", "single_malt_other", "bourbon",
    "rye", "limited", "cognac", "rum", "tequila", "vodka", "traditional"]);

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
    const footPrint = $("#foot-print");
    if (footPrint) footPrint.textContent = ui("print_full");
    $("#foot-hours").textContent = ui("footer_hours");
    $("#foot-note").textContent = ui("footer_note");
    $("#foot-updated").textContent = ui("updated") + " " + (state.data ? state.data.meta.updated : "");
    const addrEn = "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul";
    const addrKo = "서울특별시 강서구 강서로29길 11, 1층 101호";
    $("#foot-addr").textContent = isKo() ? addrKo : addrEn;
    $("#foot-addr2").textContent = isKo() ? addrEn : addrKo;
    $("#foot-addr2").setAttribute("lang", isKo() ? "en" : "ko");
    themeBtn.setAttribute("title", ui("light_dark"));
    if (state.data) { renderTabs(); render(); updateTabFade(); if (state.cardOpen) renderCard(); }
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

    // 위스키 수채화 테이스팅 카드: 59종(blended..limited)을 메뉴 순서대로, 이벤트 항목은 같은 병 카드로 연결
    state.cards = data.items.filter((it) => it.watercolor && CARD_SECTIONS.has(it.section));
    state.cardIndex = {};
    state.cards.forEach((it, i) => { state.cardIndex[it.id] = i; });
    data.items.forEach((it) => {
      if (it.watercolor && state.cardIndex[it.id] == null) {
        const twin = state.cards.find((c) => c.watercolor === it.watercolor);
        if (twin) state.cardIndex[it.id] = state.cardIndex[twin.id];
      }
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

  /* ====================================================== whisky card (63 x 88) */
  const CARD_SECTIONS = new Set(["blended", "single_malt", "single_malt_other", "bourbon", "rye", "limited"]);

  const joinAnd = (arr, word) => arr.length < 2 ? arr.join("")
    : arr.slice(0, -1).join(", ") + " " + word + " " + arr[arr.length - 1];

  /* card UI strings: the card and its controls follow the language picked in the menu */
  const CARD_UI = {
    ko: { view: "카드 보기", flip: "뒷면 보기", front: "앞면 보기", prev: "이전 위스키", next: "다음 위스키",
      close: "닫기", qr: "뒷면 QR", menu: "전체 메뉴판", hours: "매일 19:30 – 03:00",
      addr: "서울특별시 강서구 강서로29길 11, 1층 101호", rec: "추천", flavorJoin: (a) => a.join(", ") + "의 향미가 어우러집니다." },
    en: { view: "Tasting card", flip: "See back", front: "See front", prev: "Previous whisky", next: "Next whisky",
      close: "Close", qr: "QR back", menu: "Full menu", hours: "Daily 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "recommended", flavorJoin: (a) => "Flavours of " + joinAnd(a, "and") + "." },
    de: { view: "Karte", flip: "Rückseite", front: "Vorderseite", prev: "Vorheriger Whisky", next: "Nächster Whisky",
      close: "Schließen", qr: "QR hinten", menu: "Gesamte Karte", hours: "Täglich 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "Empfehlung", flavorJoin: (a) => "Aromen: " + a.join(", ") + "." },
    ja: { view: "カード", flip: "裏面を見る", front: "表面を見る", prev: "前のウイスキー", next: "次のウイスキー",
      close: "閉じる", qr: "裏面 QR", menu: "全体メニュー", hours: "毎日 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "おすすめ", flavorJoin: (a) => a.join("、") + "の香りと味わい。" },
    "zh-CN": { view: "卡片", flip: "看背面", front: "看正面", prev: "上一款威士忌", next: "下一款威士忌",
      close: "关闭", qr: "背面 QR", menu: "完整菜单", hours: "每天 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "推荐", flavorJoin: (a) => a.join("、") + "的风味。" },
    "zh-TW": { view: "卡片", flip: "看背面", front: "看正面", prev: "上一款威士忌", next: "下一款威士忌",
      close: "關閉", qr: "背面 QR", menu: "完整菜單", hours: "每天 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "推薦", flavorJoin: (a) => a.join("、") + "的風味。" },
    mn: { view: "Карт", flip: "Ард талыг харах", front: "Нүүр талыг харах", prev: "Өмнөх виски", next: "Дараагийн виски",
      close: "Хаах", qr: "Ард тал QR", menu: "Бүрэн цэс", hours: "Өдөр бүр 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "зөвлөмж", flavorJoin: (a) => "Амт, үнэр: " + a.join(", ") + "." },
    es: { view: "Ficha", flip: "Ver dorso", front: "Ver frente", prev: "Whisky anterior", next: "Whisky siguiente",
      close: "Cerrar", qr: "QR al dorso", menu: "Carta completa", hours: "Todos los días 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "recomendado", flavorJoin: (a) => "Aromas de " + joinAnd(a, "y") + "." },
    ru: { view: "Карточка", flip: "Оборот", front: "Лицевая сторона", prev: "Предыдущий виски", next: "Следующий виски",
      close: "Закрыть", qr: "QR сзади", menu: "Полное меню", hours: "Ежедневно 19:30 – 03:00",
      addr: "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul", rec: "рекомендуем", flavorJoin: (a) => "Аромат и вкус: " + a.join(", ") + "." },
  };
  const cardUi = () => CARD_UI[state.lang] || CARD_UI.en;
  const pad2 = (n) => (n < 10 ? "0" : "") + n;

  const FLAVOR_PREFIX = {
    ko: "향 또는 맛", en: "Nose & palate", de: "Nase & Gaumen", ja: "香りと味わい",
    "zh-CN": "香气与口感", "zh-TW": "香氣與口感", mn: "Үнэр ба амт", es: "Nariz y paladar", ru: "Аромат и вкус",
  };

  /* 원문 향미 줄: 현재 언어의 lines 에서 그 언어의 향미 머리말이 있는 줄을 찾는다.
     (데이터에 번역 줄이 없는 항목만 원문 영문 description 으로 폴백) */
  function flavorLine(it) {
    const l = state.lang;
    if (l === "en") return it.description || "";
    const b = blk(it);
    const lines = (b && Array.isArray(b.lines)) ? b.lines : [];
    const pre = FLAVOR_PREFIX[l] || FLAVOR_PREFIX.en;
    const hit = lines.find((s) => typeof s === "string" && s.indexOf(pre) !== -1);
    return hit || it.description || "";
  }

  /* '향 또는 맛: a, b, c (스펙, 스펙)' -> { notes: [a,b,c], specs: [스펙, 스펙] } */
  function parseFlavor(line) {
    let body = String(line || "");
    const ci = Math.max(body.lastIndexOf(":"), body.lastIndexOf("："));
    if (ci >= 0) body = body.slice(ci + 1);
    const specs = [];
    body = body.replace(/[（(]([^()（）]*)[)）]/g, (m, g) => {
      g.split(/[,、]/).forEach((s) => {
        s = s.trim().replace(/[.。\s]+$/, "");
        if (s) specs.push(s);
      });
      return " ";
    });
    const notes = body.split(/[,、/]/)
      .map((s) => s.trim().replace(/^[\s:：]+/, "").replace(/[.。\s]+$/, ""))
      .filter((s) => s && s.length <= 48);
    return { notes, specs };
  }

  /* 카드 상단 배지 (원산지/스타일, 영문 대문자 표기) */
  function cardBadge(it) {
    const o = it.origin || "";
    const tests = [
      [/\bIslay\b/i, "ISLAY"], [/\bSpeyside\b/i, "SPEYSIDE"], [/\bHighland\b/i, "HIGHLAND"],
      [/\bOrkney\b/i, "ORKNEY"], [/\bArran\b/i, "ARRAN"], [/\bJapan\b/i, "JAPAN"],
      [/\bTaiwan\b/i, "TAIWAN"], [/\bAustralia\b/i, "AUSTRALIA"], [/\bIndia\b/i, "INDIA"],
      [/\bTennessee\b/i, "TENNESSEE"],
    ];
    for (const [re, badge] of tests) if (re.test(o)) return badge;
    if (/Jack Daniel/i.test(it.name || "")) return "TENNESSEE";
    if (it.style === "Blended malt whisky") return "BLENDED MALT";
    return { blended: "BLENDED", single_malt: "SCOTCH", single_malt_other: "WORLD",
      bourbon: "BOURBON", rye: "RYE", limited: "LIMITED" }[it.section] || "WHISKY";
  }

  /* 헤더의 작은 스타일 문구: origin 의 둘째 조각(예: 'Islay / peat & sherry' -> '피트 & 셰리') */
  function cardProfile(it, origin) {
    const parts = String(origin || "").split("/").map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2) return "";
    const rest = parts.slice(1).map((p) => p.split("—")[0].trim()).filter(Boolean);
    if (!rest.length) return "";
    const style = styleLabel(it.style) || "";
    const limit = ["ko", "ja", "zh-CN", "zh-TW"].includes(state.lang) ? 18 : 30;
    let prof = rest.join(" / ");
    if (prof.length > limit) prof = rest[rest.length - 1];
    if (prof.length > limit) {
      const bits = prof.split(",").map((s) => s.trim()).filter(Boolean);
      if (bits.length > 1) {
        prof = bits[0];
        if (prof.length < 5 && bits[1]) prof = bits[0] + ", " + bits[1];
      }
    }
    if (prof.length > limit) {
      const amp = prof.split("&").map((s) => s.trim()).filter(Boolean);
      if (amp.length > 1) prof = amp[0];
    }
    if (!prof || prof.length > limit) return "";
    if (prof.toLowerCase() === style.toLowerCase()) return "";
    return prof;
  }

  function cardModel(it, pos, total) {
    const l = state.lang;
    const b = blk(it);
    const loc = (k) => (b && b[k]) || it[k] || "";
    const localName = (b && b.name) || it.name || "";
    const koName = (it.ko && it.ko.name) || it.name || "";
    let nameMain, nameSub;
    if (l === "ko") { nameMain = koName; nameSub = it.name || ""; }
    else { nameMain = localName; nameSub = localName !== koName ? koName : ""; }

    const raw = String(it.abv || "").trim();
    const approx = /^[≈~∼]/.test(raw);
    const num = raw.replace(/^[≈~∼]\s*/, "").replace(/%\s*$/, "").trim();
    const abvNum = (approx ? (l === "ko" ? "약 " : "≈") : "") + num;
    const abvUnit = l === "ko" ? "도" : "%";
    const abvLong = (abvNum + abvUnit).length >= 4;

    const origin = loc("origin");
    const style = styleLabel(it.style) || it.style || "";
    const fl = parseFlavor(flavorLine(it));
    const clean = (x) => String(x || "").replace(/\s*[·•]\s*/g, ", ");
    fl.notes = fl.notes.map(clean);
    fl.specs = fl.specs.map(clean);

    /* 한 줄 설명: 번역된 note 가 있으면 그대로, 없으면 원문 향미 단어만으로 만든 한 줄 요약 */
    let desc = loc("note");
    if (!desc && fl.notes.length) {
      const pick = fl.notes.length > 4
        ? [fl.notes[0], fl.notes[1], fl.notes[2], fl.notes[fl.notes.length - 1]]
        : fl.notes;
      desc = cardUi().flavorJoin(pick);
    }
    /* 카드 안에서는 가운데 온점을 쓰지 않는다 (원문 note 에 있는 것만 쉼표로 바꿈) */
    desc = String(desc || "").replace(/\s*[·•]\s*/g, ", ");

    let ribbon = "";
    if (it.rec) {
      let txt = String(loc("blurb") || "").replace(/^★\s*/, "").trim();
      if (!txt || txt.length > 20) txt = cardUi().rec;
      ribbon = `<span class="ribbon"><span class="star" aria-hidden="true">★</span>${esc(txt)}</span>`;
    }

    const priceNum = Number(it.price).toLocaleString("en-US");
    const price = l === "ko" ? priceNum + "원" : "₩" + priceNum;
    const wonStr = (n) => {
      const s = Number(n).toLocaleString("en-US");
      return l === "ko" ? s + "원" : "₩" + s;
    };
    const price30 = it.price_30 != null ? wonStr(it.price_30) : "";
    return {
      nameMain, nameSub, badge: cardBadge(it), cat: cardProfile(it, origin),
      abvNum, abvUnit, abvLong, ribbon, price, vol: it.price_label || "",
      dual: !!price30, price30,
      vol15Txt: l === "ko" ? "15ml" : "15 ml", vol30Txt: l === "ko" ? "30ml" : "30 ml",
      style, notes: fl.notes, specs: fl.specs, desc,
      idx: pad2((pos || 0) + 1), total: pad2(total || 0),
    };
  }

  function goldFrame(id) {
    return `<svg class="fr-gold-svg" viewBox="0 0 63 88" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="63" y2="88" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8c6a33"/><stop offset="0.16" stop-color="#ecd392"/><stop offset="0.34" stop-color="#b88b43"/><stop offset="0.50" stop-color="#f9eab8"/><stop offset="0.66" stop-color="#c49a4e"/><stop offset="0.82" stop-color="#e3c582"/><stop offset="1" stop-color="#86622d"/></linearGradient></defs><rect x="1.84" y="1.84" width="59.32" height="84.32" rx="1.76" fill="none" stroke="url(#${id})" stroke-width="0.44"/></svg>`;
  }

  function cardFrontHTML(it, pos, total) {
    const m = cardModel(it, pos, total);
    const c = cardUi();
    const chips = m.notes.map((s) => `<span class="chip">${esc(s)}</span>`).join("")
      + m.specs.map((s) => `<span class="chip spec">${esc(s)}</span>`).join("");
    return `
      <i class="fr-esp"></i>${goldFrame("wcardGoldF")}<i class="fr-hair"></i>
      <i class="corn tl"></i><i class="corn tr"></i><i class="corn bl"></i><i class="corn br"></i>
      <div class="topline"><span class="badge">${esc(m.badge)}</span><span class="rule"></span>${m.cat ? `<span class="cat">${esc(m.cat)}</span>` : ""}</div>
      <div class="wc-name-wrap"><h2 class="wc-name" id="wcard-title">${esc(m.nameMain)}</h2></div>
      <div class="wc-sub-wrap"><div class="wc-sub">${esc(m.nameSub)}</div></div>
      <div class="abv${m.abvLong ? " long" : ""}"><div class="abv-in"><span class="abv-txt"><span class="abv-num">${esc(m.abvNum)}</span><span class="abv-unit">${esc(m.abvUnit)}</span></span></div></div>
      <div class="art"><img src="${esc(it.watercolor)}" alt="${esc(m.nameMain)}" decoding="async">${m.ribbon}</div>
      <div class="minibar"><div class="price${m.dual ? " dual" : ""}">${m.dual
        ? `<span class="pv"><i class="vol">${esc(m.vol15Txt)}</i> <b>${esc(m.price)}</b></span><span class="slash" aria-hidden="true">/</span><span class="pv"><i class="vol">${esc(m.vol30Txt)}</i> <b>${esc(m.price30)}</b></span>`
        : `<b>${esc(m.price)}</b> <span>/ ${esc(m.vol)}</span>`}</div><div class="origin">${esc(m.style)}</div></div>
      <section class="notes"><div class="notes-in">
        <div class="notes-head"><span class="k">TASTING NOTES</span><span class="rule"></span></div>
        <div class="chips">${chips}</div>
        <p class="desc">${esc(m.desc)}</p>
      </div></section>
      <div class="foot-rule"></div>
      <footer class="foot">
        <span class="brand">woodenTAMPER</span>
        <span class="backhint"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.6" y="6.4" width="13.2" height="15" rx="2.6" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M8.4 3.4h10.2A2.8 2.8 0 0 1 21.4 6.2v11.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>${esc(c.qr)}</span>
        <span class="idx"><b>${esc(m.idx)}</b>/${esc(m.total)}</span>
      </footer>`;
  }

  function cardBackHTML() {
    const c = cardUi();
    return `
      <i class="fr-esp"></i>${goldFrame("wcardGoldB")}<i class="fr-hair"></i>
      <i class="corn tl"></i><i class="corn tr"></i><i class="corn bl"></i><i class="corn br"></i>
      <div class="bk-top">WHISKY TASTING CARD</div>
      <div class="bk-word">woodenTAMPER</div>
      <div class="bk-sub">BAR &amp; Coffee</div>
      <div class="bk-div d1"></div>
      <div class="qr-tile"><img src="assets/qr_bar_menu.svg" alt="woodentamper.github.io/bar-menu QR"></div>
      <div class="bk-menu">${esc(c.menu)}</div>
      <div class="bk-url">woodentamper.github.io/bar-menu</div>
      <div class="bk-div d2"></div>
      <div class="bk-hours">${esc(c.hours)}</div>
      <div class="bk-addr">${esc(c.addr)}</div>
      <div class="bk-ig">@bar_wdtp</div>
      <div class="bk-flourish">◆</div>`;
  }

  /* 카드 안 글자가 상자를 넘지 않도록: 이름 한 줄 맞춤, 노트 영역 자동 축소 */
  function fitCard() {
    const front = $("#wcard-front");
    const d3 = $("#wcard-3d");
    if (!front || !d3) return;
    const base = parseFloat(getComputedStyle(d3).fontSize) || 6;
    const shrink = (el, minEm) => {
      if (!el) return;
      el.style.fontSize = "";
      const cw = el.clientWidth;
      if (cw > 0 && el.scrollWidth > cw + 0.5) {
        const cur = parseFloat(getComputedStyle(el).fontSize) / base;
        const next = Math.max(minEm, cur * cw / el.scrollWidth * 0.985);
        el.style.fontSize = next.toFixed(2) + "em";
      }
    };
    shrink(front.querySelector(".wc-name"), 1.85);
    shrink(front.querySelector(".wc-sub"), 1.5);
    shrink(front.querySelector(".topline .cat"), 1.1);

    /* 15ml/30ml 병행 위스키: 미니 바에 두 용량 가격을 나란히, 넘치면 글자 크기 자동 축소 */
    const dual = front.querySelector(".minibar .price.dual");
    if (dual) {
      dual.style.fontSize = "";
      const bar = dual.closest(".minibar");
      const org = bar ? bar.querySelector(".origin") : null;
      const cs = bar ? getComputedStyle(bar) : null;
      if (bar && cs) {
        const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
        const gap = parseFloat(cs.columnGap || cs.gap) || 0;
        const orgW = org ? org.getBoundingClientRect().width : 0;
        const avail = bar.clientWidth - pad - gap - orgW;
        const w = dual.getBoundingClientRect().width;
        if (avail > 0 && w > avail) {
          const base = parseFloat(getComputedStyle(dual).fontSize) || 10;
          dual.style.fontSize = Math.max(base * 0.62, base * avail / w * 0.97) + "px";
        }
      }
    }

    const notes = front.querySelector(".notes");
    const notesIn = front.querySelector(".notes-in");
    const rule = front.querySelector(".foot-rule");
    if (notes && notesIn && rule) {
      notesIn.style.removeProperty("--ns");
      const maxBottom = rule.getBoundingClientRect().top;
      let fs = 1, guard = 0;
      while (notes.getBoundingClientRect().bottom > maxBottom - 0.5 && fs > 0.7 && guard < 24) {
        fs -= 0.035;
        notesIn.style.setProperty("--ns", fs.toFixed(3));
        guard++;
      }
    }
  }

  function renderCard() {
    if (!state.cardOpen) return;
    const it = state.cards[state.cardPos];
    if (!it) return;
    const total = state.cards.length;
    $("#wcard-front").innerHTML = cardFrontHTML(it, state.cardPos, total);
    $("#wcard-back").innerHTML = cardBackHTML();
    const c = cardUi();
    $("#wcard-flip").textContent = state.cardFlipped ? c.front : c.flip;
    $("#wcard-prev").setAttribute("aria-label", c.prev);
    $("#wcard-next").setAttribute("aria-label", c.next);
    $("#wcard-close").setAttribute("aria-label", c.close);
    $("#wcard-3d").classList.toggle("flipped", state.cardFlipped);
    const n = state.cards.length;
    [1, -1].forEach((d) => {
      const nb = state.cards[(state.cardPos + d + n) % n];
      if (nb) { const im = new Image(); im.src = nb.watercolor; }
    });
    requestAnimationFrame(fitCard);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { if (state.cardOpen) fitCard(); });
    }
  }

  function openCard(id) {
    const pos = state.cardIndex[id];
    if (pos == null) return;
    state.cardOpen = true;
    state.cardPos = pos;
    state.cardFlipped = false;
    const modal = $("#wcard");
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    if (!$("#lb").hidden) closeLightbox();
    renderCard();
    $("#wcard-close").focus({ preventScroll: true });
  }

  function closeCard() {
    if (!state.cardOpen) return;
    state.cardOpen = false;
    $("#wcard").hidden = true;
    $("#wcard-3d").classList.remove("flipped");
    document.body.style.overflow = "";
  }

  function stepCard(delta) {
    if (!state.cards.length) return;
    const n = state.cards.length;
    state.cardPos = (state.cardPos + delta + n) % n;
    state.cardFlipped = false;
    renderCard();
  }

  function flipCard() {
    state.cardFlipped = !state.cardFlipped;
    $("#wcard-3d").classList.toggle("flipped", state.cardFlipped);
    $("#wcard-flip").textContent = state.cardFlipped ? cardUi().front : cardUi().flip;
  }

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
    const rec = it.rec
      ? ` <span class="rec" aria-label="${esc(ui("rec"))}">★</span>` : "";
    const hasCard = state.cardIndex[it.id] != null;
    const cardBtn = hasCard
      ? `<div class="card-cta"><button class="wcard-btn" type="button" data-wcard="${esc(it.id)}"><span class="wcard-ico" aria-hidden="true">🃏</span>${esc(cardUi().view)}</button></div>`
      : "";

    return `
      <article class="item${hasCard ? " has-card" : ""}" id="i-${esc(it.id)}"${hasCard ? ` data-wcard="${esc(it.id)}"` : ""}>
        ${thumb}
        <div class="body">
          <div class="line1">
            <h3 class="name">${rank}${esc(itemName(it))}${kr}${rec}</h3>
            <div class="price">${priceHTML(it)}</div>
          </div>
          ${chipsHTML(it)}
          ${bodyHTML(it, opts)}
          ${cardBtn}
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

  function pdfStrip() {
    return `<div class="pdf-strip">
      <a class="pdf-btn" href="assets/woodenTAMPER_Menu_KO.pdf" target="_blank" rel="noopener">
        ${esc(ui("pdf_menu_ko"))}
      </a>
      <a class="pdf-btn" href="assets/woodenTAMPER_Menu_EN.pdf" target="_blank" rel="noopener">
        ${esc(ui("pdf_menu_en"))}
      </a>
      <a class="pdf-btn print" href="print.html" target="_blank" rel="noopener">
        ${esc(ui("print_full"))}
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
      const th = e.target.closest(".thumb");
      if (th) { openLightbox(th.dataset.img, th.dataset.cap); return; }
      const cbtn = e.target.closest(".wcard-btn");
      if (cbtn) { openCard(cbtn.dataset.wcard); return; }
      const citem = e.target.closest(".item.has-card");
      if (citem && !e.target.closest("a, button")) openCard(citem.dataset.wcard);
    });
    $("#lb").addEventListener("click", (e) => {
      if (e.target.id === "lb" || e.target.closest(".lb-close")) closeLightbox();
    });

    /* whisky card popup */
    $("#wcard-close").addEventListener("click", closeCard);
    $("#wcard").addEventListener("click", (e) => { if (e.target.id === "wcard") closeCard(); });
    $("#wcard-prev").addEventListener("click", () => stepCard(-1));
    $("#wcard-next").addEventListener("click", () => stepCard(1));
    $("#wcard-flip").addEventListener("click", flipCard);
    let swiped = false, sx = 0, sy = 0;
    const scene = $("#wcard-scene");
    scene.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; swiped = false;
    }, { passive: true });
    scene.addEventListener("touchend", (e) => {
      const t = (e.changedTouches && e.changedTouches[0]);
      if (!t) return;
      const dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        swiped = true;
        stepCard(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
    $("#wcard-3d").addEventListener("click", () => { if (!swiped) flipCard(); });
    document.addEventListener("keydown", (e) => {
      if (!$("#wcard").hidden) {
        if (e.key === "Escape") { e.preventDefault(); closeCard(); return; }
        if (e.key === "ArrowLeft") { e.preventDefault(); stepCard(-1); return; }
        if (e.key === "ArrowRight") { e.preventDefault(); stepCard(1); return; }
        if (e.key === " " && e.target.closest && e.target.closest("#wcard-3d")) { e.preventDefault(); flipCard(); return; }
      }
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
      if (hash && state.data.tabs.some((t) => t.id === hash)) {
        state.tab = hash;
      } else if (hash && RETIRED_TABS[hash]) {
        // a QR sheet or an old bookmark may still point at a retired tab (a pick):
        // open the guide instead of an empty screen, and tidy the address bar
        state.tab = RETIRED_TABS[hash];
        if (history.replaceState) history.replaceState(null, "", "#" + state.tab);
      }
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
