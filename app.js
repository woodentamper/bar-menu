/* woodenTAMPER — English bar menu
   Renders data/menu.json. No dependencies. */
(() => {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const menuEl = $("#menu");
  const tabsEl = $("#tabs");
  const qEl = $("#q");
  const clearEl = $("#qclear");
  const themeBtn = $("#theme");

  const state = { tab: "all", q: "", data: null, sectionsById: {}, itemsBySection: {}, itemsById: {} };

  /* ------------------------------------------------------------ helpers */
  const esc = (s) => String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const money = (n) => `<span class="cur">₩</span>` + Number(n).toLocaleString("en-US");

  const norm = (s) => String(s || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")   // café -> cafe
    .replace(/[\u2010-\u2015\u2212]/g, " ")
    .replace(/[^\p{L}\p{N}%]+/gu, " ")
    .trim();

  /* -------------------------------------------------------------- theme */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#14110F" : "#F6F0E6");
    themeBtn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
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

  /* --------------------------------------------------------------- data */
  async function load() {
    const res = await fetch("data/menu.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();

    data.items.forEach((it) => {
      it._sec = data.sections.find((s) => s.id === it.section);
      it._search = norm([
        it.name, it.korean_name, it.description, it.note, it.blurb, it.origin,
        it.grapes, it.style, it.abv, it.price_label,
        (it.tags || []).join(" "), it._sec ? it._sec.title : "",
      ].join(" "));
      state.itemsById[it.id] = it;
      (state.itemsBySection[it.section] = state.itemsBySection[it.section] || []).push(it);
    });
    data.sections.forEach((s) => { state.sectionsById[s.id] = s; });
    state.data = data;
    return data;
  }

  /* --------------------------------------------------------------- tabs */
  function renderTabs() {
    tabsEl.innerHTML = state.data.tabs.map((t) => `
      <button class="tab" role="tab" type="button" data-tab="${t.id}"
              aria-selected="${t.id === state.tab}">${esc(t.label)}</button>`).join("");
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
  }

  function setTab(id, opts = {}) {
    state.tab = id;
    if (opts.clearSearch) {
      qEl.value = "";
      state.q = "";
      clearEl.hidden = true;
    }
    tabsEl.querySelectorAll(".tab").forEach((b) => {
      b.setAttribute("aria-selected", b.dataset.tab === id);
    });
    const active = tabsEl.querySelector('.tab[aria-selected="true"]');    if (active && active.scrollIntoView) {
      active.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    }
    if (history.replaceState) history.replaceState(null, "", state.q ? "#" : "#" + id);
    render();
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }

  /* -------------------------------------------------------------- items */
  const SPIRIT_SECTIONS = new Set(["blended", "single_malt", "single_malt_other", "bourbon",
    "rye", "limited", "cognac", "rum", "tequila", "vodka", "traditional"]);

  function priceHTML(it) {
    if (it.price == null) return "";
    if (it.section === "coffee") {
      const tw = it.price_takeaway ? "takeaway " + money(it.price_takeaway) : "dine-in only";
      return `${money(it.price)}<small>${tw}</small>`;
    }
    if (it.price_30) {
      return `${money(it.price)}<small>15 ml · 30 ml ${money(it.price_30)}</small>`;
    }
    if (it.price_label && !SPIRIT_SECTIONS.has(it.section)) {
      return `${money(it.price)}<small>${esc(it.price_label)}</small>`;
    }
    if (it.price_label && /drams/.test(it.price_label)) {
      return `${money(it.price)}<small>${esc(it.price_label)}</small>`;
    }
    return money(it.price);
  }

  function chipsHTML(it) {
    const out = [];
    if (it.glass) {
      const s = [it.glass, it.strength].filter(Boolean).join(" ");
      out.push(`<span class="chip">${esc(s)}</span>`);
    } else if (it.style && !SPIRIT_SECTIONS.has(it.section)) {
      out.push(`<span class="chip">${esc(it.style)}</span>`);
    }
    if (it.abv) out.push(`<span class="chip abv">${esc(it.abv)}</span>`);
    if (!it.glass && it.strength) out.push(`<span class="chip">${esc(it.strength)}</span>`);
    if (it.grapes) out.push(`<span class="chip">${esc(it.grapes)}</span>`);
    if (it.trophy) out.push(`<span class="chip">🏆 No.1 Seller</span>`);
    if (it.flag === "Warning") out.push(`<span class="chip warn">⚠ Warning</span>`);
    if (it.badge) out.push(`<span class="chip new">${esc(it.badge)}</span>`);
    return out.length ? `<div class="chips">${out.join("")}</div>` : "";
  }

  function itemHTML(it, opts = {}) {
    const thumbCls = it.section === "wine" ? "wine" : it.section === "beer" ? "beer" : "";
    const thumb = it.image
      ? `<button class="thumb ${thumbCls}" type="button" data-img="${esc(it.image)}"
                 data-cap="${esc(it.name)}" aria-label="View picture of ${esc(it.name)}">
           <img src="${esc(it.image)}" alt="" loading="lazy" decoding="async">
         </button>`
      : "";
    const rank = opts.rank ? `<span class="rank">${esc(opts.rank)}</span>` : "";
    const kr = it.korean_name ? ` <span class="kr">${esc(it.korean_name)}</span>` : "";
    const rec = it.rec && !opts.noRec ? ` <span class="rec" aria-label="recommended">★</span>` : "";
    const blurb = opts.blurb || it.blurb;
    const blurbHTML = blurb ? `<p class="blurb">${esc(blurb)}</p>` : "";
    const origin = it.origin && !opts.noOrigin ? `<p class="origin">${esc(it.origin)}</p>` : "";
    const desc = it.description ? `<p class="desc">${esc(it.description)}</p>` : "";
    const pours = Array.isArray(it.pours) && it.pours.length
      ? `<ul class="pours">${it.pours.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>` : "";
    const note = it.note ? `<p class="note">${esc(it.note)}</p>` : "";
    const rating = it.rating ? `<p class="rating">${esc(it.rating)}</p>` : "";

    return `
      <article class="item" id="i-${esc(it.id)}">
        ${thumb}
        <div class="body">
          <div class="line1">
            <h3 class="name">${rank}${esc(it.name)}${kr}${rec}</h3>
            <div class="price">${priceHTML(it)}</div>
          </div>
          ${chipsHTML(it)}
          ${origin}
          ${blurbHTML}
          ${desc}
          ${pours}
          ${note}
          ${rating}
        </div>
      </article>`;
  }

  /* ------------------------------------------------------------ sections */
  function sectionHTML(sec, items, opts = {}) {
    if (!items.length) return "";
    if (opts.compact) {
      return `<h2 class="sec-head-sm">${esc(sec.title)}<span class="count">${items.length}</span></h2>
        <div class="items">${items.map((it) => itemHTML(it, opts)).join("")}</div>`;
    }
    const sub = sec.subtitle ? `<p class="sec-sub">${esc(sec.subtitle)}</p>` : "";
    const note = sec.note ? `<p class="sec-note">${esc(sec.note)}</p>` : "";
    return `
      <section class="sec" id="sec-${esc(sec.id)}" aria-label="${esc(sec.title)}">
        <header class="sec-head">
          <h2>${esc(sec.title)}</h2>
          ${sub}${note}
        </header>
        <div class="items">${items.map((it) => itemHTML(it, opts)).join("")}</div>
      </section>`;
  }

  function infoHTML(only = null) {
    const cards = (state.data.info || []).filter((c) => !only || only.includes(c.id));
    if (!cards.length) return "";
    return `
      <section class="sec" id="sec-info" aria-label="Good to know">
        <header class="sec-head">
          <h2>Good to Know</h2>
          <p class="sec-sub">Hours, house rules, stamps and how to order a whisky.</p>
        </header>
        <div class="info">
          ${cards.map((c) => {
            const lines = (c.lines || []).map((l) => `<p>${esc(l)}</p>`).join("");
            const steps = (c.steps || []).map((s) => `
              <div class="step">
                <span class="step-n">${esc(s.n)}</span>
                <div class="step-body">
                  <h4>${esc(s.title)}</h4>
                  ${(s.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}
                </div>
              </div>`).join("");
            const note = c.note ? `<p class="note">${esc(c.note)}</p>` : "";
            return `<div class="info-card"><h3>${esc(c.title)}</h3>${lines}${steps}${note}</div>`;
          }).join("")}
        </div>
      </section>`;
  }

  function bestHTML() {
    const best = state.data.best;
    const groups = best.groups.map((g) => {
      const items = g.items.map((ref) => {
        const it = state.itemsById[ref.id];
        if (!it) return "";
        return itemHTML(it, { rank: ref.rank, blurb: ref.blurb, noOrigin: !ref.blurb });
      }).join("");
      return `
        <section class="group" aria-label="${esc(g.title)}">
          <h2 class="group-head">${esc(g.title)}</h2>
          <div class="items">${items}</div>
        </section>`;
    }).join("");
    return `
      <header class="sec-head" style="padding-top:20px">
        <h2>${esc(best.title)}</h2>
        <p class="sec-sub">${esc(best.subtitle)}</p>
      </header>${groups}`;
  }

  /* -------------------------------------------------------------- search */
  function searchResults(q) {
    const tokens = norm(q).split(" ").filter(Boolean);
    if (!tokens.length) return null;
    const hits = state.data.items.filter((it) => tokens.every((t) => it._search.includes(t)));
    return tokens.length ? hits : null;
  }

  /* -------------------------------------------------------------- render */
  function render() {
    if (!state.data) return;
    const q = state.q.trim();

    if (q) {
      syncTabs(null);
      const hits = searchResults(q) || [];
      const head = `<p class="results-head"><b>${hits.length}</b> ${hits.length === 1 ? "item" : "items"} for “${esc(q)}”${hits.length ? "" : " — try a flavour (peat, sweet), a spirit (gin, rum) or a name"}</p>`;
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
    let html = tab.sections.map((sid) => {
      const sec = state.sectionsById[sid];
      return sec ? sectionHTML(sec, state.itemsBySection[sid] || []) : "";
    }).join("");

    if (tab.info) html += infoHTML();
    if (!html) html = `<p class="results-head">Nothing here yet.</p>`;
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
        qEl.value = "";
        state.q = "";
        clearEl.hidden = true;
        render();
      }
    });
    clearEl.addEventListener("click", () => {
      qEl.value = "";
      state.q = "";
      clearEl.hidden = true;
      render();
      qEl.focus();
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
    bind();
    try {
      await load();
      const hash = (location.hash || "").replace("#", "");
      if (hash && state.data.tabs.some((t) => t.id === hash)) state.tab = hash;
      renderTabs();
      render();
      updateTabFade();
      menuEl.setAttribute("aria-busy", "false");
      const up = $("#updated");
      if (up && state.data.meta.updated) up.textContent = state.data.meta.updated;
    } catch (err) {
      menuEl.innerHTML = `<div class="loading">Sorry — the menu could not be loaded.<br>
        <span style="font-size:13px">Please ask the bar, or refresh the page.</span></div>`;
      menuEl.setAttribute("aria-busy", "false");
      console.error(err);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
