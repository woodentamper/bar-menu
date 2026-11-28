/* woodenTAMPER — bar menu
   Renders data/menu.json · English / 한국어. No dependencies. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const menuEl = $("#menu");
  const tabsEl = $("#tabs");
  const qEl = $("#q");
  const clearEl = $("#qclear");
  const themeBtn = $("#theme");

  const state = {
    tab: "all", q: "", data: null, lang: "en",
    itemsBySection: {}, itemsById: {}, sectionsById: {},
  };

  const SPIRIT_SECTIONS = new Set(["blended", "single_malt", "single_malt_other", "bourbon",
    "rye", "limited", "cognac", "rum", "tequila", "vodka", "traditional"]);

  /* ------------------------------------------------------------ helpers */
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const money = (n) => (isKo()
    ? Number(n).toLocaleString("en-US") + `<span class="cur">원</span>`
    : `<span class="cur">₩</span>` + Number(n).toLocaleString("en-US"));

  const norm = (s) => String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2010-\u2015\u2212]/g, " ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();

  const ui = (k) => {
    const d = state.data && state.data.ui;
    const table = (d && d[state.lang]) || (d && d.en) || {};
    return table[k] != null ? table[k] : k;
  };

  const L = () => state.lang;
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
  function initLang() {
    let saved = null;
    try { saved = localStorage.getItem("wdtp-lang"); } catch (e) { /* ignore */ }
    if (saved === "ko" || saved === "en") state.lang = saved;
    else if ((navigator.language || "").toLowerCase().startsWith("ko")) state.lang = "ko";

    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.addEventListener("click", () => setLang(b.dataset.lang));
    });
  }

  function setLang(lang) {
    state.lang = lang;
    const ko = lang === "ko";
    try { localStorage.setItem("wdtp-lang", lang); } catch (e) { /* ignore */ }
    document.documentElement.lang = lang;
    document.title = ko ? "woodenTAMPER — 바 메뉴" : "woodenTAMPER — Bar Menu";
    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
    });
    const langGroup = $(".lang");
    if (langGroup) langGroup.setAttribute("aria-label", ko ? "언어" : "Language");
    tabsEl.setAttribute("aria-label", ko ? "메뉴 분류" : "Menu sections");
    const lbClose = $("#lbclose");
    if (lbClose) lbClose.setAttribute("aria-label", ko ? "사진 닫기" : "Close picture");
    qEl.placeholder = ui("search");
    qEl.setAttribute("aria-label", ui("search"));
    clearEl.setAttribute("aria-label", ui("clear"));
    const loadingEl = $("#loading");
    if (loadingEl) loadingEl.textContent = ui("loading");
    $("#brandsub").textContent = ko ? "BAR & Coffee · 메뉴" : "BAR & Coffee · Menu";
    $("#foot-hours").textContent = ui("footer_hours");
    $("#foot-note").textContent = ui("footer_note");
    $("#foot-updated").textContent = ui("updated") + " " + (state.data ? state.data.meta.updated : "");
    // the address reads Korean-first in Korean, English-first in English
    const addrEn = "11 Gangseo-ro 29-gil, Gangseo-gu, Seoul";
    const addrKo = "서울특별시 강서구 강서로29길 11, 1층 101호";
    $("#foot-addr").textContent = ko ? addrKo : addrEn;
    $("#foot-addr2").textContent = ko ? addrEn : addrKo;
    $("#foot-addr2").setAttribute("lang", ko ? "en" : "ko");
    themeBtn.setAttribute("title", ko ? "라이트 / 다크" : "Light / dark");
    if (state.data) { renderTabs(); render(); }
  }

  /* --------------------------------------------------------------- data */
  async function load() {
    const res = await fetch("data/menu.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    data.sections.forEach((s) => { state.sectionsById[s.id] = s; });
    data.items.forEach((it) => {
      it._search = norm([
        it.name, it.korean_name, it.description, it.note, it.blurb, it.origin,
        it.grapes, it.style, it.abv, it.price_label,
        (it.tags || []).join(" "),
        it.ko ? it.ko.name + " " + (it.ko.lines || []).join(" ") : "",
        state.sectionsById[it.section] ? state.sectionsById[it.section].title : "",
        state.sectionsById[it.section] && state.sectionsById[it.section].ko
          ? state.sectionsById[it.section].ko.title : "",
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
    return isKo() && t.label_ko ? t.label_ko : t.label;
  }

  function renderTabs() {
    tabsEl.innerHTML = state.data.tabs.map((t) => `
      <button class="tab" role="tab" type="button" data-tab="${t.id}"
              aria-selected="${t.id === state.tab}">${esc(tabLabel(t))}</button>`).join("");
    // keep the active tab in view after a language switch
    revealActiveTab(false);
  }

  /* scroll the strip just enough to show the active chip, never the page */
  function revealActiveTab(smooth) {
    const active = tabsEl.querySelector('.tab[aria-selected="true"]');
    if (!active) return;
    const pad = 16;
    const left = active.offsetLeft - pad;
    const right = active.offsetLeft + active.offsetWidth + pad;
    const viewLeft = tabsEl.scrollLeft;
    const viewRight = viewLeft + tabsEl.clientWidth;
    if (left < viewLeft) {
      tabsEl.scrollTo({ left: Math.max(0, left - pad), behavior: smooth ? "smooth" : "auto" });
    } else if (right > viewRight) {
      tabsEl.scrollTo({ left: right - tabsEl.clientWidth + pad, behavior: smooth ? "smooth" : "auto" });
    }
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
  function glassLabel(g) {
    return isKo() ? ({ Short: "숏", Long: "롱", Hot: "핫" }[g] || g) : g;
  }

  function styleLabel(s) {
    if (!isKo()) return s;
    return {
      "Blended whisky": "블렌디드 위스키", "Blended malt whisky": "블렌디드 몰트 위스키",
      "Single malt whisky": "싱글몰트 위스키", "Bourbon whisky": "버번 위스키",
      "Rye whisky": "라이 위스키", "Red wine": "레드 와인", "White wine": "화이트 와인",
      "Stout": "흑맥주", "Lager": "라거", Cognac: "꼬냑", "Dark rum": "다크럼",
      "White rum": "화이트럼", Tequila: "데킬라", Vodka: "보드카",
      "Korean traditional spirit": "전통주", "Craft gin": "크래프트 진",
    }[s] || s;
  }

  function priceLabel(label) {
    if (!label || !isKo()) return label;
    let m;
    if ((m = label.match(/^(\d+) ml can$/))) return m[1] + "ml 캔";
    if ((m = label.match(/^can (\d+) ml$/))) return m[1] + "ml 캔";
    if ((m = label.match(/^bottle (\d+) ml$/))) return "병 " + m[1] + "ml";
    if ((m = label.match(/^(\d+) ml$/))) return m[1] + "ml";
    if ((m = label.match(/^(\d+) drams$/))) return m[1] + "잔";
    if (label === "bottle") return "병";
    return label;
  }

  const itemName = (it) => (isKo() && it.ko && it.ko.name ? it.ko.name : it.name);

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
    const out = [];
    if (it.glass) {
      const s = [glassLabel(it.glass), it.strength].filter(Boolean).join(" ");
      out.push(`<span class="chip">${esc(s)}</span>`);
    } else if (it.style && !SPIRIT_SECTIONS.has(it.section)) {
      out.push(`<span class="chip">${esc(styleLabel(it.style))}</span>`);
    }
    if (it.abv) out.push(`<span class="chip abv">${esc(it.abv)}</span>`);
    if (!it.glass && it.strength) out.push(`<span class="chip">${esc(it.strength)}</span>`);
    if (it.grapes) out.push(`<span class="chip">${esc(isKo() && it.grapes_ko ? it.grapes_ko : it.grapes)}</span>`);
    if (it.price_30) out.push(`<span class="chip price-chip">${isKo() ? "30ml" : "30 ml"} ${money(it.price_30)}</span>`);
    if (it.second_price) out.push(`<span class="chip price-chip">${esc(priceLabel(it.second_price_label))} ${money(it.second_price)}</span>`);
    if (it.flag === "Warning") out.push(`<span class="chip warn">⚠ ${isKo() ? "주의" : "Warning"}</span>`);
    if (it.badge) out.push(`<span class="chip new">${esc(isKo() && it.badge_ko ? it.badge_ko : it.badge)}</span>`);
    return out.length ? `<div class="chips">${out.join("")}</div>` : "";
  }

  function bodyHTML(it, opts) {
    const koPours = isKo() && it.ko && Array.isArray(it.ko.pours) ? it.ko.pours : null;
    const poursHTML = Array.isArray(it.pours) && it.pours.length
      ? `<ul class="pours">${(koPours || it.pours).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
    if (isKo() && it.ko && it.ko.lines && it.ko.lines.length) {
      const ko = it.ko;
      const lines = ko.lines.map((l) => `<p class="desc">${esc(l)}</p>`).join("");
      const note = ko.note ? `<p class="note">${esc(ko.note)}</p>` : "";
      const koOrigin = ko.origin && !opts.noOrigin ? `<p class="origin">${esc(ko.origin)}</p>` : "";
      return koOrigin + lines + poursHTML + note;
    }
    const blurb = opts.blurb || it.blurb;
    const blurbHTML = blurb ? `<p class="blurb">${esc(blurb)}</p>` : "";
    const origin = it.origin && !opts.noOrigin ? `<p class="origin">${esc(it.origin)}</p>` : "";
    const desc = it.description ? `<p class="desc">${esc(it.description)}</p>` : "";
    const pours = Array.isArray(it.pours) && it.pours.length
      ? `<ul class="pours">${it.pours.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
    const note = it.note ? `<p class="note">${esc(it.note)}</p>` : "";
    const rating = it.rating
      ? `<p class="rating">${it.rating.split(/\s{2,}/).map((seg) =>
        `<span class="r">${esc(seg).replace(/ ([★])/g, "\u00a0$1")}</span>`).join("")}</p>`
      : "";
    return origin + blurbHTML + desc + pours + note + rating;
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
      ? ` <span class="rec" aria-label="${isKo() ? "추천" : "recommended"}">★</span>` : "";

    return `
      <article class="item" id="i-${esc(it.id)}">
        ${thumb}
        <div class="body">
          <div class="line1">
            <h3 class="name">${rank}${esc(itemName(it))}${kr}${rec}</h3>
            <div class="price">${priceHTML(it)}</div>
          </div>
          ${chipsHTML(it)}
          ${bodyHTML(it, opts)}
        </div>
      </article>`;
  }

  function itemsHTML(items, opts) {
    let out = "", group = null;
    for (const it of items) {
      if (it.group && it.group !== group) {
        group = it.group;
        const gname = isKo() && it.ko && it.ko.group ? it.ko.group : it.group;
        const gmeta = isKo() && it.ko && it.ko.group_meta ? it.ko.group_meta : it.group_meta;
        const gnote = isKo() && it.ko && it.ko.group_note ? it.ko.group_note : it.group_note;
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
    const sk = isKo() && sec.ko ? sec.ko : sec;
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
      const k = isKo() && c.ko ? c.ko : c;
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
    const bk = isKo() && best.ko ? best.ko : best;
    const groups = best.groups.map((g, i) => {
      // best.ko.groups holds plain strings; best.groups holds objects with .title
      const koTitle = isKo() && bk.groups && typeof bk.groups[i] === "string" ? bk.groups[i] : null;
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
      const secTitle = (isKo() && sec.ko ? sec.ko : sec).title;
      const hideTitle = single && secTitle === tabLabel(tab);
      const block = sectionHTML(sec, state.itemsBySection[sid] || [], { hideTitle });
      return sid === "tasting_set" ? block + infoHTML(["whisky-start"]) : block;
    }).join("");

    if (tab.info) html += infoHTML();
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
      const th = e.target.closest(".thumb");
      if (th) openLightbox(th.dataset.img, th.dataset.cap);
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
