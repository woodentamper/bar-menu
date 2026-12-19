#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""woodenTAMPER — 전체 메뉴판 A4 인쇄 자동 생성 (bar-menu 저장소용)

입력: 이 저장소의 data/menu.json (2026-12-19 정리 후 고유 199종, 22개 섹션)

    python3 tools/build_full_menu_print.py
    # 다른 menu.json 으로 뽑을 때
    #   python3 tools/build_full_menu_print.py --menu /경로/data/menu.json

menu.json 만 바꾸고 이 스크립트를 다시 돌리면 인쇄 페이지와 PDF가 함께 갱신된다.

만드는 것 (저장소 기준 상대 경로)
  print.html                              A4 210 x 297 mm 페이지 덱 + 페이지 나눔 스크립트 (표지 + 본문 19쪽)
  assets/woodenTAMPER_Full_Menu_A4_Auto.pdf   Chromium 인쇄 PDF (20쪽, 직접 다운로드용)
  assets/qr_bar_menu.svg                  라이브 9개국어 웹 메뉴판 QR (segno)
  .print-preview/                         미리보기 PNG·접촉 시트·qa_report.json (git 추적 제외)

필요한 것: Python 3.12, playwright(Chromium), pymupdf, PIL, segno, opencv-python
폰트·사진은 저장소의 assets/fonts/, assets/img/ 에 들어 있다.
"""
from __future__ import annotations

import argparse
import base64
import html
import json
import re
import subprocess
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

TOOL_DIR = Path(__file__).resolve().parent         # <repo>/tools
HERE = TOOL_DIR.parent                             # <repo> 루트 (print.html, data/, assets/)
DEFAULT_MENU = HERE / "data" / "menu.json"
SOURCE_REPO = HERE
SITE_URL = "https://woodentamper.github.io/bar-menu/"
PDF_NAME = "assets/woodenTAMPER_Full_Menu_A4_Auto.pdf"
HTML_NAME = "print.html"
PREVIEW_DIR = HERE / ".print-preview"            # 미리보기·QA 기록 (git 추적 제외)

# --------------------------------------------------------------------------- data order
# 인쇄본 목차 순서는 bar-menu 탭 순서(안내 → 베스트 → 시그니처 → ... → 이벤트)를 따른다.
# 여기 없는 섹션이 menu.json 에 생기면 끝에 자동으로 붙고 QA 에 경고가 남는다.
#
# 쪽 나눔 규칙(2026-12-19 지훈 님 확정 7가지):
#  1) 꼬냑부터(꼬냑·럼·데킬라·보드카·전통주)는 위스키 장에서 떼어 새 대분류 장 `스피릿 & 전통주` 로,
#     새 쪽에서 시작한다. 목차에서도 위스키 하위가 아니라 독립 대분류다.
#  2) 시그니처·논알콜 칵테일은 두 단 높이를 맞추지 않고 왼쪽 단을 끝까지 채운 뒤 오른쪽 단에 남는 것만 둔다.
#  3) 위스키 장 안에서는 소분류가 바뀔 때마다 새 단(column) 맨 위에서 시작한다.
#     (2026-12-19 2차 수정: 스피릿 & 전통주는 단 강제 전환을 풀어 9종을 한 쪽에 모은다)
#  4) 위스키 테이스팅 세트 = 1단 풀폭 한 장.
#  5) 커피 = 1단 풀폭 한 장.
#  6) 사이드 메뉴 = 실물 사진 포함 한 장 — 2차 수정으로 3단 x 2행 갤러리(사진 무크롭, object-fit:contain).
#  7) 일본 스피릿 셀렉션 = EVENT / 이벤트 명시 + 실물 사진 포함 한 장(사진 무크롭, 왼쪽 사진 열 46mm).
# 그 밖에 대분류 카테고리가 바뀔 때마다 반드시 새 쪽에서 시작한다.
#   표지/목차/QR → 베스트 → 시그니처 → 하이볼 → 논알콜 → 롱 → 숏 → 맥주 → 와인
#   → 위스키(표지 + 하위 6개 소분류) → 스피릿 & 전통주(표지 + 하위 5개 소분류)
#   → 테이스팅 세트 → 커피 → 사이드 메뉴 → 일본 스피릿 셀렉션(EVENT 면)
# 항목이 적어 쪽이 휑해 보이는 대분류도 임의로 합치지 않는다.
FLOW = [
    {"kind": "best", "newpage": True},             # 베스트 컬렉션 (1단 전용 면)
    {"kind": "section", "id": "signature", "newpage": True},
    {"kind": "section", "id": "highball", "newpage": True},
    {"kind": "section", "id": "mocktail", "newpage": True},
    {"kind": "section", "id": "long", "newpage": True},
    {"kind": "section", "id": "short", "newpage": True},
    {"kind": "section", "id": "beer", "newpage": True},
    {"kind": "section", "id": "wine", "newpage": True},
    {"kind": "group", "id": "whisky", "newpage": True,
     "sections": ["blended", "single_malt", "single_malt_other", "bourbon", "rye", "limited"]},
    {"kind": "group", "id": "spirits", "newpage": True,
     "sections": ["cognac", "rum", "tequila", "vodka", "traditional"]},
    {"kind": "section", "id": "tasting_set", "newpage": True, "single": True},
    {"kind": "section", "id": "coffee", "newpage": True, "single": True},
    {"kind": "section", "id": "food", "newpage": True, "single": True},
    {"kind": "section", "id": "event", "newpage": True, "single": True},
]

# 대분류 장 머리글 (menu.json 의 tab 이 없는 새 장은 여기서 이름을 준다)
GROUP_HEAD = {
    "whisky": {"ko": "위스키", "en": "Whisky & Spirits"},
    "spirits": {"ko": "스피릿 & 전통주", "en": "Spirits & Traditional"},
}
# 소분류마다 새 단으로 시작하는 장 — 위스키 장만.
# 2026-12-19 수정: 스피릿 & 전통주(꼬냑·럼·데킬라·보드카·전통주 9종)는 단 강제 전환(data-newcol)을 풀어
# 한 페이지에 자연 흐름(왼쪽 단부터 채움)으로 모은다. 소분류가 바뀌는 자리에는 위쪽 여백만 더 준다.
NEWCOL_GROUPS = {"whisky"}
# 단독 쪽(한 장짜리 대분류)과 그 쪽 class. food 는 3단 x 2행 사진 갤러리(rowGrid: 왼쪽 위부터 행 우선, 머리글은 쪽 전체 폭)
SINGLE_PAGES = [
    {"id": "tasting_set", "cols": 1, "page": "wide-page"},
    {"id": "coffee", "cols": 1, "page": "wide-page"},
    {"id": "food", "cols": 3, "page": "food-page", "rowGrid": True, "headSpan": True},
    {"id": "event", "cols": 1, "page": "event-page"},
]

SPIRIT_SECTIONS = {"blended", "single_malt", "single_malt_other", "bourbon", "rye", "limited",
                   "cognac", "rum", "tequila", "vodka", "traditional"}
COCKTAIL_SECTIONS = {"signature", "long", "short", "highball", "mocktail"}

# 실물 사진이 붙는 장. 사진 파일은 assets/img/ 에 두고, 없으면 읽기 전용 저장소에서 복사한다.
PHOTO_SECTIONS = {"food", "event"}
IMG_DIR = HERE / "assets" / "img"
# menu.json 에 image 필드가 없지만 기존 국문 인쇄 메뉴판 26쪽(사이드 메뉴)에 실물 사진이 있는 항목
# (tmp/bar-menu-readonly-20261219/assets/woodenTAMPER_Menu_KO.pdf 26쪽에서 그대로 추출, 위쪽 흰 테두리만 잘라 냄)
EXTRA_IMAGES = {
    "food-vanilla-ice-cream": {"file": "vanilla-ice-cream.jpg",
                               "origin": "원본 인쇄 메뉴판 woodenTAMPER_Menu_KO.pdf 26쪽 사진 추출"},
}

# 2026-12-19 지훈 님 지시: EVENT 일본 스피릿 4종은 웹 메뉴판의 상단이 잘린 실물 사진(event-*.jpg, 백업 보존) 대신
# 공식 병 이미지(뚜껑부터 바닥까지 온전)를 스튜디오 배경 + 접촉 그림자로 가공한 새 파일을 쓴다.
# 원본 소스: documents/woodentamper-japan-event/img/ (ki-no-tea.jpg, hbc_a.jpg, bs_c.jpg, h12_a.png)
# 3차 수정 (IMG_1850): 어둡다는 지적으로 배경을 #FCFAF5~#FEFDFC 하이키로 톤업하고 병에도 리프트(+0.8~1.1 스톱)를 넣은
# 하이키 가공본으로 교체했다 (tools-event-studio/studio.py).
EVENT_STUDIO_IMAGES = {
    "ev-kinotea-neat": "event-kinotea-studio.png",
    "ev-hibiki-bc": "event-hibiki-studio.png",
    "ev-hakushu-bittersweet": "event-hakushu-bittersweet-studio.png",
    "ev-hakushu-12": "event-hakushu-12-studio.png",
}

# 2026-12-19 지훈 님 확정 — 전체 메뉴 리스트 아웃 2종.
# 2026-12-19 배포 때 data/menu.json 에서 이미 삭제했다(201 → 199종).
# 이 목록은 다시 들어오지 않았는지 QA 로 확인하려고 남겨 둔다.
#   w-starward-fortis = 스타워드 포티스 (single_malt_other)
#   w-kavalan-port    = 카발란 솔리스트 포트 캐스크 CS (single_malt_other, 한정판 목록에도 있었음)
# → 고유 수록 메뉴는 199종.
EXCLUDE_ITEM_IDS = {
    "w-starward-fortis": "스타워드 포티스",
    "w-kavalan-port": "카발란 솔리스트 포트 캐스크 CS",
}

# 2026-12-19 지훈 님 확정: "원래 CS들은 전부 한정판이야" —
# 한정판 위스키(limited) 장은 기존 1종(w-aberlour-abunadh-b77) + 다른 위스키 분류에 이미 있는
# CS·캐스크스트렝스·배럴스트렝스·한정판을 중복 수록한다(원래 분류에서도 그대로 남긴다).
# 3차 수정(IMG_1846 빨간 형광펜): 한정판 장에서만 7종을 빼고, 남는 6종은 원본 woodenTAMPER_Menu_KO.pdf 24쪽과 같다.
LIMITED_REMOVED_EXTRA_IDS = [
    "w-macnairs-lum-reek-10",         # blended         맥네어스 럼릭 10 피티드 CS (55.4%)
    "w-glen-grant-15",                # single_malt      글렌그란트 15 배치 스트렝스 1st 에디션 (50%)
    "w-aberlour-abunadh",              # single_malt      아벨라워 CS 아부나흐 (61.2%)
    "w-glenfarclas-105",               # single_malt      글렌파클라스 105 CS 캐스크 스트랭스 (60%)
    "w-arran-sherry-cask",             # single_malt      아란 셰리캐스크 CS (55.8%)
    "w-amrut-cs",                      # single_malt_other 암룻 인디안 CS 캐스크스트랭스 (61.8%)
    "w-jack-daniels-single-barrel",    # bourbon          잭 다니엘 싱글배럴 배럴스트렝스 (62.5%)
]
LIMITED_EXTRA_IDS = [
    "w-benromach-2014-cs",             # single_malt      벤로막 빈티지 2014 CS 배치 03 (60.6%)
    "w-glenfarclas-12-cs-b5",          # single_malt      글렌파클라스 12 CS 배치 5번 (59.6%)
    "w-octomore-15-1",                 # single_malt      옥토모어 15.1 (59.1%)
    "w-kavalan-oloroso",               # single_malt_other 카발란 솔리스트 올로로쏘 셰리 CS (56.3%)
    "w-barrell-seagrass",              # rye              배럴 씨그라스 seagrass (약 60%)
]
LIMITED_NOTE = "원래 분류에도 함께 수록된 한정판 위스키 6종"
LIMITED_SECTION_IDS = ["w-aberlour-abunadh-b77"] + LIMITED_EXTRA_IDS   # 한정판 장에 실리는 6종(순서)

# app.js 의 번역 키 표(STYLE_KEYS / GLASS_KEYS)와 같은 이름. 메뉴 데이터가 아니라 UI 키다.
STYLE_KEYS = {
    "Blended whisky": "style_blended", "Blended malt whisky": "style_blended_malt",
    "Single malt whisky": "style_single_malt", "Bourbon whisky": "style_bourbon",
    "Rye whisky": "style_rye", "Red wine": "style_red_wine", "White wine": "style_white_wine",
    "Stout": "style_stout", "Lager": "style_lager", "Cognac": "style_cognac",
    "Dark rum": "style_dark_rum", "White rum": "style_white_rum", "Tequila": "style_tequila",
    "Vodka": "style_vodka", "Korean traditional spirit": "style_traditional", "Craft gin": "style_gin",
}
GLASS_KEYS = {"Short": "glass_short", "Long": "glass_long", "Hot": "glass_hot"}

# 인쇄 화면에서만 줄을 거르는 안전망. 값은 ko.lines 문장의 앞부분이다.
# 2026-12-19 배포 때 data/menu.json 자체를 정리했으므로(sp-goslings 데킬라 조각, cf-tea 티 종류 3줄·note)
# 지금은 비어 있다. 나중에 같은 오염이 생기면 여기에 넣는다.
DISPLAY_SUPPRESS_LINE_PREFIX = {}
DISPLAY_SUPPRESS_NOTE = set()

NOTE_SIM_THRESHOLD = 0.42   # note 가 lines 와 이만큼 겹치면 인쇄에서 note 를 생략

# --------------------------------------------------------------------------- text utils
SPACED_DOT = re.compile(r"\s+[·•]\s+")


def clean(s) -> str:
    """표시용 정리: 앞뒤 공백 제거, 띄어 쓴 가운데 온점만 ' / ' 로 바꾼다.
    낱말 안의 온점(카카오·다크 등)은 원문 그대로 둔다."""
    if s is None:
        return ""
    return SPACED_DOT.sub(" / ", str(s)).strip()


def esc(s) -> str:
    return html.escape(clean(s), quote=True)


def money(n) -> str:
    return f'<span class="num">{int(n):,}</span><span class="won">원</span>'


def abv_ko(raw) -> str:
    """한국어 도수 표기. '26%' -> '26도', '≈2%' -> '약 2도', '0%' -> '논알콜'."""
    s = str(raw or "").strip()
    if not s:
        return ""
    approx = s[0] in "≈~∼"
    num = re.sub(r"^[≈~∼]\s*", "", s).strip()
    num = re.sub(r"\s*%\s*$", "", num).strip()
    if num in ("0", "0.0"):
        return "논알콜"
    return ("약 " if approx else "") + num + "도"


def pct_to_do(s: str) -> str:
    return re.sub(r"(\d+(?:\.\d+)?)\s*%", r"\1도", s)


def label_ko(label, ui) -> str:
    """price_label 을 한국어로 (app.js 의 priceLabel 과 같은 규칙)."""
    if not label:
        return ""
    m = re.fullmatch(r"bottle(?:\s+(\d+)\s*ml)?", label)
    if m:
        return "병" + (f" {m.group(1)} ml" if m.group(1) else "")
    m = re.fullmatch(r"(?:(\d+)\s*ml\s*can|can\s*(\d+)\s*ml)", label)
    if m:
        return f"{m.group(1) or m.group(2)}ml 캔"
    m = re.fullmatch(r"(\d+)\s*drams", label)
    if m:
        return f"{m.group(1)}잔"
    return label


def norm_txt(s: str) -> str:
    return re.sub(r"[^0-9a-z가-힣]", "", s.lower())


def _ngrams(s: str, n: int = 2):
    return [s[i:i + n] for i in range(len(s) - n + 1)]


def sim(a: str, b: str) -> float:
    """a 의 문자 bigram 이 b 안에 얼마나 들어 있는가 (0~1)."""
    A, B = norm_txt(a), norm_txt(b)
    if not A:
        return 0.0
    if A in B:
        return 1.0
    ga = _ngrams(A)
    if not ga:
        return 0.0
    cb = Counter(_ngrams(B))
    ca = Counter(ga)
    hit = sum(min(v, cb[k]) for k, v in ca.items())
    return hit / len(ga)


# --------------------------------------------------------------------------- model
def load_menu(path: Path):
    data = json.loads(path.read_text(encoding="utf-8"))
    items = data["items"]
    ids = [it["id"] for it in items]
    dup = [i for i, n in Counter(ids).items() if n > 1]
    if dup:
        raise SystemExit(f"menu.json 에 중복 id: {dup}")
    return data


def build_ctx(data):
    ui = data["ui"]["ko"]
    sec_by_id = {s["id"]: s for s in data["sections"]}
    # 3차 수정: 전체 제외 2종은 어느 섹션에도 넣지 않는다 (menu.json 원본은 그대로).
    items = [it for it in data["items"] if it["id"] not in EXCLUDE_ITEM_IDS]
    by_id = {it["id"]: it for it in items}
    names_by_section = {}
    for it in items:
        names_by_section.setdefault(it["section"], []).append(clean((it.get("ko") or {}).get("name") or it["name"]))
    items_by_section = {sid: [it for it in items if it["section"] == sid] for sid in sec_by_id}
    # 한정판 위스키(limited) 장 중복 수록 — 원본 항목은 그대로 두고, 같은 id 의 사본에 section 만 "limited" 로 바꿔 넣는다.
    lim = items_by_section.setdefault("limited", [])
    have = {it["id"] for it in lim}
    for iid in LIMITED_EXTRA_IDS:
        if iid in have:
            continue
        src_it = by_id.get(iid)
        if src_it is None:
            continue
        cp = dict(src_it)
        cp["section"] = "limited"
        cp["_dup_of"] = src_it["section"]
        lim.append(cp)
        have.add(iid)
    return {
        "ui": ui, "sec_by_id": sec_by_id, "by_id": by_id,
        "names_by_section": names_by_section,
        "items_by_section": items_by_section,
        "qa": {"lines_truncated": [], "lines_suppressed": [], "lines_meta_skipped": [],
               "notes_skipped": [], "notes_suppressed": [], "excluded_items": sorted(EXCLUDE_ITEM_IDS), "warnings": []},
        "photos": [],
    }


def filter_lines(it, ctx):
    """인쇄 표시용 라인 정리. (menu.json 데이터는 그대로)"""
    ko = it.get("ko") or {}
    raw = [clean(x) for x in (ko.get("lines") or []) if clean(x)]
    sec = it["section"]
    names = set(ctx["names_by_section"].get(sec, []))
    mine = clean(ko.get("name") or it.get("name"))
    out = []
    for l in raw:
        compact = l.replace(" ", "")
        suppressed = False
        for pref in DISPLAY_SUPPRESS_LINE_PREFIX.get(it["id"], []):
            if compact.startswith(pref.replace(" ", "")):
                ctx["qa"]["lines_suppressed"].append({"id": it["id"], "text": l})
                suppressed = True
                break
        if suppressed:
            continue
        if l in names and l != mine:
            # 다른 메뉴 이름이 이 항목 설명에 섞여 들어온 경우: 그 줄부터 뒤는 다음 메뉴의 설명이다
            ctx["qa"]["lines_truncated"].append({"id": it["id"], "at": l})
            break
        out.append(l)
    if sec == "wine":
        keep = []
        for l in out:
            if l.startswith("품종"):
                ctx["qa"]["lines_meta_skipped"].append({"id": it["id"], "text": l})
                continue
            keep.append(l)
        out = keep
    if sec == "beer":
        keep = []
        for l in out:
            if l.startswith("(") and "ml" in l:
                ctx["qa"]["lines_meta_skipped"].append({"id": it["id"], "text": l})
                continue
            keep.append(l)
        out = keep
    return out


def item_parts(it, ctx):
    ko = it.get("ko") or {}
    ui = ctx["ui"]
    sec = it["section"]
    name = clean(ko.get("name") or it.get("name"))
    lines = filter_lines(it, ctx)
    blurb = clean(ko.get("blurb") or "")
    origin = clean(ko.get("origin") or it.get("origin") or "")
    note = clean(ko.get("note") or "")
    pours = [clean(p) for p in (ko.get("pours") or []) if clean(p)]

    chips = []
    ab = abv_ko(it.get("abv"))
    if ab:
        chips.append(("abv", ab))
    if it.get("strength"):
        chips.append(("str", it["strength"]))
    if it.get("glass") and sec in COCKTAIL_SECTIONS:
        chips.append(("glass", ui.get(GLASS_KEYS.get(it["glass"], ""), it["glass"])))
    if sec in ("beer", "wine", "event") and it.get("style"):
        chips.append(("style", ui.get(STYLE_KEYS.get(it["style"], ""), it["style"])))
    if origin and not (sec == "blended" and any("증류소" in l for l in lines)):
        chips.append(("origin", origin))
    if sec == "wine":
        g = it.get("grapes_ko") or it.get("grapes")
        if g:
            chips.append(("grapes", "품종 " + g))
    if blurb:
        chips.append(("blurb", blurb))
    badge = ko.get("badge") or it.get("badge_ko") or it.get("badge")
    if badge:
        chips.append(("badge", badge))
    if it.get("flag") == "Warning":
        chips.append(("warn", "주의"))

    price_subs = []   # list of (text, alt_class)
    if sec == "coffee":
        if it.get("price_takeaway"):
            price_subs.append((f'테이크아웃 {int(it["price_takeaway"]):,}원', False))
        else:
            price_subs.append(("매장 전용", False))
    else:
        pl = label_ko(it.get("price_label"), ui)
        if pl:
            price_subs.append((pl, False))
        if it.get("price_30"):
            price_subs.append((f'30 ml {int(it["price_30"]):,}원', True))
        if it.get("second_price"):
            price_subs.append((f'{label_ko(it.get("second_price_label"), ui)} {int(it["second_price"]):,}원', True))

    body_for_sim = " ".join(lines) + " " + origin + " " + blurb + " " + " ".join(pours)
    if note and it["id"] in DISPLAY_SUPPRESS_NOTE:
        ctx["qa"]["notes_suppressed"].append({"id": it["id"], "text": note})
        note = ""
    if note and (norm_txt(note) in norm_txt(body_for_sim) or sim(note, body_for_sim) >= NOTE_SIM_THRESHOLD):
        ctx["qa"]["notes_skipped"].append({"id": it["id"], "sim": round(sim(note, body_for_sim), 2)})
        note = ""
    return {
        "id": it["id"], "sec": sec, "name": name, "lines": lines, "pours": pours,
        "note": note, "chips": chips, "rec": bool(it.get("rec")),
        "price_main": money(it["price"]), "price_subs": price_subs,
    }


def chips_html(chips):
    if not chips:
        return ""
    out = []
    for cls, txt in chips:
        out.append(f'<span class="m {cls}">{esc(txt)}</span>')
    return '<div class="it-meta">' + "".join(out) + "</div>"


def note_html(note):
    return f'<p class="it-note">{esc(note)}</p>' if note else ""


def pours_html(pours):
    if not pours:
        return ""
    return '<ul class="it-pours">' + "".join(f"<li>{esc(p)}</li>" for p in pours) + "</ul>"


def item_html(p):
    """본문 2단 목록의 개별 메뉴 블록 (쪽 경계에서 잘리지 않게 통째로 배치된다)."""
    rec = '<span class="rec" aria-label="추천">★</span>' if p["rec"] else ""
    subs = "".join(
        f'<span class="p-sub{" p-alt" if alt else ""}">{esc(t)}</span>' for t, alt in p["price_subs"]
    )
    desc = "".join(f'<p class="it-desc">{esc(l)}</p>' for l in p["lines"])
    return (
        f'<div class="blk item" data-item-id="{esc(p["id"])}" data-sec="{esc(p["sec"])}">'
        f'<div class="it-top">'
        f'<h3 class="it-name">{esc(p["name"])}{rec}</h3>'
        f'<span class="it-leader"></span>'
        f'<div class="it-price"><span class="p-main">{p["price_main"]}</span>{subs}</div>'
        f'</div>'
        f'{chips_html(p["chips"])}{desc}{pours_html(p["pours"])}{note_html(p["note"])}'
        f'</div>'
    )


def item_plain_parts(p):
    """베스트 쪽 전용: 값싼 태그 없이 재료만."""
    return p


# --------------------------------------------------------------------------- photos
def item_image_src(it, ctx=None):
    """항목의 실물 사진 (assets/img/... 상대 경로) 또는 None.

    menu.json 의 image 필드 → 이 폴더 assets/img/ 에 복사해 두고 → 없으면 읽기 전용 저장소에서 복사한다.
    EXTRA_IMAGES 에 등록한 항목(원본 인쇄 메뉴판 PDF 에서 뽑은 사진)은 여기서 찾는다.
    """
    fn, origin = None, None
    if it["id"] in EVENT_STUDIO_IMAGES:
        fn = EVENT_STUDIO_IMAGES[it["id"]]
        origin = "공식 병 이미지 하이키 스튜디오 가공 (#FCFAF5~#FEFDFC 배경 + 병 리프트 + 접촉 그림자)"
    elif it.get("image"):
        fn = Path(it["image"]).name
        origin = "menu.json image / 웹 메뉴판 assets/img 실물 사진"
    elif it["id"] in EXTRA_IMAGES:
        fn = EXTRA_IMAGES[it["id"]]["file"]
        origin = EXTRA_IMAGES[it["id"]]["origin"]
    if not fn:
        return None
    local = IMG_DIR / fn
    if not local.exists() and it.get("image"):
        src = SOURCE_REPO / it["image"]
        if src.exists():
            IMG_DIR.mkdir(parents=True, exist_ok=True)
            local.write_bytes(src.read_bytes())
    if not local.exists():
        return None
    if ctx is not None:
        ctx["photos"].append({"id": it["id"], "sec": it["section"],
                              "src": f"assets/img/{fn}", "origin": origin})
    return f"assets/img/{fn}"


def _item_top_html(p):
    rec = '<span class="rec" aria-label="추천">★</span>' if p["rec"] else ""
    subs = "".join(
        f'<span class="p-sub{" p-alt" if alt else ""}">{esc(t)}</span>' for t, alt in p["price_subs"]
    )
    return (
        f'<div class="it-top">'
        f'<h3 class="it-name">{esc(p["name"])}{rec}</h3>'
        f'<span class="it-leader"></span>'
        f'<div class="it-price"><span class="p-main">{p["price_main"]}</span>{subs}</div>'
        f'</div>'
    )


def item_photo_html(p, src, cls):
    """사진이 있는 항목 (이벤트 장): 왼쪽에 실물 사진, 오른쪽에 이름·가격·설명."""
    desc = "".join(f'<p class="it-desc">{esc(l)}</p>' for l in p["lines"])
    return (
        f'<div class="blk item {cls}" data-item-id="{esc(p["id"])}" data-sec="{esc(p["sec"])}">'
        f'<div class="ip-media"><img class="menu-photo" src="{esc(src)}" alt="{esc(p["name"])}"></div>'
        f'<div class="ip-body">{_item_top_html(p)}'
        f'{chips_html(p["chips"])}{desc}{pours_html(p["pours"])}{note_html(p["note"])}'
        f'</div></div>'
    )


def food_card_html(p, src):
    """사이드 메뉴 사진 카드 (2단 3행): 위에 실물 사진, 아래에 이름·가격·설명."""
    desc = "".join(f'<p class="it-desc">{esc(l)}</p>' for l in p["lines"])
    return (
        f'<div class="blk item food-card" data-item-id="{esc(p["id"])}" data-sec="{esc(p["sec"])}">'
        f'<div class="fc-media"><img class="menu-photo" src="{esc(src)}" alt="{esc(p["name"])}"></div>'
        f'<div class="fc-body">{_item_top_html(p)}'
        f'{chips_html(p["chips"])}{desc}{pours_html(p["pours"])}{note_html(p["note"])}'
        f'</div></div>'
    )


def event_group_html(items, ctx):
    """이벤트 장의 묶음 (KI NO TEA): 대표 실물 사진 + 묶음 머리 + 그 묶음의 메뉴들."""
    first = items[0]
    ko = first.get("ko") or {}
    name = clean(ko.get("group") or first.get("group") or "")
    meta = pct_to_do(clean(ko.get("group_meta") or first.get("group_meta") or ""))
    note = clean(ko.get("group_note") or first.get("group_note") or "")
    src = item_image_src(first, ctx)
    media = (f'<div class="eg-media"><img class="menu-photo" src="{esc(src)}" alt="{esc(name)}"></div>'
             if src else "")
    subs = "".join(item_html(item_parts(it, ctx)) for it in items)
    return (
        f'<div class="blk ev-group{" has-photo" if src else ""}" data-sec="event" data-keep="1">'
        f'{media}'
        f'<div class="eg-body">'
        f'<div class="sg-top"><span class="sg-name">{esc(name)}</span>'
        + (f'<span class="sg-meta">{esc(meta)}</span>' if meta else "")
        + '</div>'
        + (f'<p class="sg-note">{esc(note)}</p>' if note else "")
        + f'<div class="eg-items">{subs}</div>'
        f'</div></div>'
    )


def best_item_html(p, rank):
    rec = '<span class="rec" aria-label="추천">★</span>' if p["rec"] else ""
    chips = "".join(f'<span class="m {cls}">{esc(txt)}</span>' for cls, txt in p["chips"])
    desc = "".join(f'<p class="it-desc">{esc(l)}</p>' for l in p["lines"])
    return (
        f'<div class="blk best-item" data-best-id="{esc(p["id"])}" data-sec="best">'
        f'<div class="bi-rank">{esc(rank)}</div>'
        f'<div class="bi-body">'
        f'<div class="bi-top"><span class="bi-name">{esc(p["name"])}{rec}</span>'
        f'<span class="bi-meta">{chips}</span>'
        f'<span class="bi-price">{p["price_main"]}</span></div>'
        f'{desc}{pours_html(p["pours"])}{note_html(p["note"])}'
        f'</div></div>'
    )


# --------------------------------------------------------------------------- blocks
def sec_head_html(sec_id, sec, no, keep_n, newpage, newcol=False):
    ko = sec.get("ko") or {}
    title_ko = clean(ko.get("title") or sec.get("title"))
    title_en = clean(sec.get("title") or "")
    sub = clean(ko.get("subtitle") or "")
    note = clean(ko.get("note") or "")
    if sec_id == "limited" and not note:
        # 2026-12-19: 한정판 장에 원래 분류의 CS·한정판 13종을 중복 수록한다는 안내
        note = LIMITED_NOTE
    attrs = ""
    if newpage:
        attrs += ' data-newpage="before"'
    if newcol:
        attrs += ' data-newcol="before"'
    cls = "blk sec-head"
    if sec_id == "event":
        cls += " ev-head"
        eyebrow = (
            '<div class="sec-eyebrow">'
            '<span class="ev-badge"><span class="ev-en">EVENT</span>'
            '<span class="ev-ko">이벤트</span></span>'
            f'<span class="sec-no">{no:02d}</span></div>'
            f'<div class="sec-en ev-en-name">{esc(title_en)}</div>'
        )
    else:
        eyebrow = (
            f'<div class="sec-eyebrow"><span class="sec-en">{esc(title_en)}</span>'
            f'<span class="sec-no">{no:02d}</span></div>'
        )
    parts = [
        f'<div class="{cls}" data-sec="{esc(sec_id)}" data-keep="{keep_n}"{attrs}>',
        eyebrow,
        f'<h2 class="sec-ko">{esc(title_ko)}</h2>',
    ]
    if sub:
        parts.append(f'<p class="sec-sub">{esc(sub)}</p>')
    if note:
        parts.append(f'<p class="sec-note">{esc(note)}</p>')
    parts.append("</div>")
    return "".join(parts)


def group_head_html(gid, sections, ctx, newpage):
    gl = GROUP_HEAD.get(gid, {"ko": gid, "en": ""})
    gko = clean(gl.get("ko") or gid)
    gen = clean(gl.get("en") or "")
    # 한정판 장 중복 수록분은 빼고 고유 id 로 센다 (위스키 61종 그대로)
    count = len({it["id"] for s in sections for it in ctx["items_by_section"].get(s, [])})
    n_sec = len(sections)
    np = ' data-newpage="before"' if newpage else ""
    return (
        f'<div class="blk grp-head" data-tocgroup="{esc(gid)}" data-keep="1"{np}>'
        f'<div class="grp-en">{esc(gen)}</div>'
        f'<h1 class="grp-ko">{esc(gko)}</h1>'
        f'<div class="grp-rule"></div>'
        f'<p class="grp-meta">{n_sec}가지 갈래, 모두 {count}종</p>'
        f'</div>'
    )


def best_head_html(best):
    ko = best.get("ko") or {}
    return (
        '<div class="blk best-head" data-sec="best">'
        f'<div class="best-en">{esc(best.get("title") or "")}</div>'
        f'<h1 class="best-ko">{esc(ko.get("title") or best.get("title") or "")}</h1>'
        f'<p class="best-sub">{esc(ko.get("subtitle") or best.get("subtitle") or "")}</p>'
        '</div>'
    )


def best_group_html(title):
    return f'<div class="blk best-group" data-sec="best" data-keep="1"><h3>{esc(title)}</h3></div>'


def subgrp_html(it, ctx):
    ko = it.get("ko") or {}
    name = clean(ko.get("group") or it.get("group") or "")
    meta = clean(ko.get("group_meta") or it.get("group_meta") or "")
    meta = pct_to_do(meta) if meta else ""
    note = clean(ko.get("group_note") or it.get("group_note") or "")
    return (
        '<div class="blk subgrp" data-sec="event" data-keep="1">'
        f'<div class="sg-top"><span class="sg-name">{esc(name)}</span>'
        + (f'<span class="sg-meta">{esc(meta)}</span>' if meta else "")
        + '</div>'
        + (f'<p class="sg-note">{esc(note)}</p>' if note else "")
        + '</div>'
    )


def build_blocks(data, ctx):
    ui = ctx["ui"]
    qa = ctx["qa"]
    sec_by_id = ctx["sec_by_id"]
    by_id = ctx["by_id"]
    items_by_section = ctx["items_by_section"]

    blocks_best = []
    blocks_main = []
    blocks_single = {}          # 단독 쪽(1단 풀폭 / 사진 카드) 장: sid -> blocks
    toc_entries = []
    sec_no = 0
    seen_sections = set()

    def add_section(sid, newpage=False, target=None, newcol=False):
        nonlocal sec_no
        if sid in seen_sections:
            qa["warnings"].append(f"섹션이 두 번 나옴: {sid}")
        seen_sections.add(sid)
        if sid not in sec_by_id:
            qa["warnings"].append(f"menu.json 에 없는 섹션: {sid}")
            return
        sec = sec_by_id[sid]
        items = items_by_section.get(sid, [])
        sec_no += 1
        keep_n = max(1, min(2, len(items))) if items else 0
        tgt = target if target is not None else blocks_main
        tgt.append(sec_head_html(sid, sec, sec_no, keep_n, newpage, newcol))
        title = clean((sec.get("ko") or {}).get("title") or sec.get("title") or sid)
        toc_entries.append({"key": sid, "title": title, "level": 1})

        if sid == "event":
            # 일본 스피릿 셀렉션(이벤트): group 이 같은 항목은 대표 사진이 붙은 묶음 블록 하나로,
            # 나머지(히비키·하쿠슈)는 각자의 실물 사진을 붙인 항목 블록으로 넣는다.
            i = 0
            while i < len(items):
                it = items[i]
                g = it.get("group")
                if g:
                    grp = []
                    while i < len(items) and items[i].get("group") == g:
                        grp.append(items[i])
                        i += 1
                    tgt.append(event_group_html(grp, ctx))
                    continue
                p = item_parts(it, ctx)
                src = item_image_src(it, ctx)
                tgt.append(item_photo_html(p, src, "ev-photo") if src else item_html(p))
                i += 1
            return

        for it in items:
            if sid == "food":
                p = item_parts(it, ctx)
                src = item_image_src(it, ctx)
                if src:
                    tgt.append(food_card_html(p, src))
                else:
                    qa["warnings"].append(f"사진 없는 사이드 메뉴: {it['id']}")
                    tgt.append(item_html(p))
                continue
            if sid == "event" and it.get("group"):
                continue
            p = item_parts(it, ctx)
            tgt.append(item_html(p))

    best = data.get("best") or {}
    for step in FLOW:
        kind = step["kind"]
        if kind == "best":
            blocks_best.append(best_head_html(best))
            bko_groups = (best.get("ko") or {}).get("groups") or []
            for gi, g in enumerate(best.get("groups") or []):
                gtitle = clean(bko_groups[gi] if gi < len(bko_groups) else g.get("title") or "")
                blocks_best.append(best_group_html(gtitle))
                for ri, ref in enumerate(g.get("items") or [], start=1):
                    it = by_id.get(ref["id"])
                    if not it:
                        qa["warnings"].append(f"best 참조 id 없음: {ref.get('id')}")
                        continue
                    rank = ref.get("rank") or str(ri)
                    blocks_best.append(best_item_html(item_parts(it, ctx), rank))
            toc_entries.append({"key": "best", "title": clean((best.get("ko") or {}).get("title") or "베스트 컬렉션"),
                                "level": 1})
        elif kind == "section":
            sid = step["id"]
            if step.get("single"):
                add_section(sid, True, blocks_single.setdefault(sid, []))
            else:
                add_section(sid, bool(step.get("newpage")))
        elif kind == "group":
            gid = step["id"]
            secs = step["sections"]
            blocks_main.append(group_head_html(gid, secs, ctx, bool(step.get("newpage"))))
            gl = GROUP_HEAD.get(gid, {"ko": gid})
            gtitle = clean(gl.get("ko") or gid)
            toc_entries.append({"key": f"group:{gid}", "title": gtitle, "level": 1,
                                "children": list(secs)})
            for si, s in enumerate(secs):
                # 3) 소분류가 바뀔 때마다 새 단 맨 위에서 시작 (첫 소분류는 장 머리 그 아래 같은 단)
                add_section(s, False, newcol=(si > 0 and gid in NEWCOL_GROUPS))
                toc_entries[-1]["level"] = 2

    # menu.json 에서 아직 안 다룬 섹션 (앞으로 생길 섹션) — 누락 방지용으로 끝에 붙임
    for s in data["sections"]:
        if s["id"] not in seen_sections:
            qa["warnings"].append(f"FLOW 에 없던 섹션을 끝에 추가: {s['id']}")
            add_section(s["id"], True)
    # 아이템이 정의된 섹션인데 blocks 에 안 들어간 경우
    for sid, its in items_by_section.items():
        if its and sid not in seen_sections:
            qa["warnings"].append(f"아이템이 있는데 빠진 섹션: {sid}")

    # 목차 두 단: 높이 가중치(1단 1.25, 2단 1.0)로 반반 나눔
    total_w = sum(1.25 if e["level"] == 1 else 1.0 for e in toc_entries)
    acc, col = 0.0, 1
    for e in toc_entries:
        w = 1.25 if e["level"] == 1 else 1.0
        if col == 1 and acc >= total_w / 2:
            col = 2
        e["col"] = col
        acc += w

    # 런닝 헤더용 짧은 제목
    sec_titles = {"best": clean((best.get("ko") or {}).get("title") or "베스트 컬렉션")}
    for s in data["sections"]:
        sec_titles[s["id"]] = clean((s.get("ko") or {}).get("title") or s.get("title") or s["id"])
    # 7) 이벤트 장: 머리글에도 EVENT 를 박는다
    sec_titles["event"] = "EVENT  " + sec_titles.get("event", "일본 스피릿 셀렉션")
    # 대분류 장 이름(런닝 헤더·접촉 시트 라벨용): group:whisky / group:spirits
    for gid, gl in GROUP_HEAD.items():
        sec_titles["group:" + gid] = clean(gl.get("ko") or gid)
    return blocks_best, blocks_main, blocks_single, toc_entries, sec_titles


# --------------------------------------------------------------------------- cover
def cover_html(data, toc_entries, qr_data_uri):
    meta = data["meta"]
    hours = clean(meta.get("hours") or "19:30 – 03:00")
    addr = clean(meta.get("address_ko") or meta.get("address") or "")
    phone = clean(meta.get("phone") or "")
    insta = clean(meta.get("instagram") or "")

    def toc_col(col):
        rows = []
        for e in toc_entries:
            if e["col"] != col:
                continue
            badge = '<span class="toc-ev">EVENT</span>' if e["key"] == "event" else ""
            rows.append(
                f'<div class="toc-item lvl{e["level"]}" data-toc-key="{esc(e["key"])}">'
                f'<span class="t-name">{badge}{esc(e["title"])}</span>'
                f'<span class="toc-leader"></span><span class="toc-page">–</span></div>'
            )
        return "".join(rows)

    toc1, toc2 = toc_col(1), toc_col(2)
    return f'''<section class="page cover" id="cover">
  <div class="cover-hero">
    <div class="hero-frame"></div>
    <div class="cover-top">BAR &amp; COFFEE</div>
    <h1 class="wordmark">woodenTAMPER</h1>
    <div class="cover-cotitle"><span class="rule"></span><span class="t">전체 메뉴판</span><span class="rule"></span></div>
    <div class="cover-fullmenu">Full Menu</div>
    <div class="cover-hours">
      <div class="ch-lab">영업시간</div>
      <div class="ch-time">매일 {esc(hours)}</div>
    </div>
    <div class="cover-contact">
      <div class="row1">{esc(addr)}</div>
      <div class="row2"><span>{esc(phone)}</span><span class="vbar"></span><span>{esc(insta)}</span></div>
    </div>
    <div class="cover-qr-zone">
      <div class="cover-qr">
        <div class="qr-box"><img class="qr-img" alt="woodenTAMPER 웹 메뉴판 QR" src="{qr_data_uri}"></div>
        <div class="qr-txt">
          <b>9개국어 웹 메뉴판</b>
          <span>woodentamper.github.io/bar-menu</span>
          <em>휴대폰 카메라로 QR을 찍으면 최신 메뉴가 열립니다</em>
        </div>
      </div>
    </div>
  </div>
  <div class="cover-toc">
    <div class="toc-head"><span class="t">목차</span><span class="e">Contents</span></div>
    <div class="toc-cols">
      <div class="toc-col">{toc1}</div>
      <div class="toc-col">{toc2}</div>
    </div>
    <div class="cover-legend">
      <span><b>★</b> 추천 메뉴 &nbsp;&nbsp;&nbsp; <b>◆</b> 소주 1잔과 같은 강도</span>
    </div>
  </div>
</section>'''


# --------------------------------------------------------------------------- CSS
CSS = r"""
@font-face{font-family:"Cormorant Garamond";src:url("assets/fonts/cormorant-garamond.woff2") format("woff2");font-weight:300 700;font-style:normal;font-display:block;}
@font-face{font-family:"Gowun Batang";src:url("assets/fonts/GowunBatang-Regular.ttf") format("truetype");font-weight:400;font-display:block;}
@font-face{font-family:"Pretendard";src:url("assets/fonts/Pretendard-Light.woff2") format("woff2");font-weight:300;font-display:block;}
@font-face{font-family:"Pretendard";src:url("assets/fonts/Pretendard-Regular.woff2") format("woff2");font-weight:400;font-display:block;}
@font-face{font-family:"Pretendard";src:url("assets/fonts/Pretendard-Medium.woff2") format("woff2");font-weight:500;font-display:block;}
@font-face{font-family:"Pretendard";src:url("assets/fonts/Pretendard-SemiBold.woff2") format("woff2");font-weight:600;font-display:block;}
@font-face{font-family:"Pretendard";src:url("assets/fonts/Pretendard-Bold.woff2") format("woff2");font-weight:700;font-display:block;}

:root{
  --esp:#241C16; --esp2:#3A2D23; --muted:#5C4F42; --desc:#473B31;
  --ivory:#FAF7F2; --gold:#8E6226; --gold2:#B08D57;
  --line-gold:rgba(142,98,38,.45); --line:rgba(36,28,22,.16); --line-soft:rgba(36,28,22,.08);
}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;}
body{background:#cdc7be;color:var(--esp);
  font-family:"Pretendard","Apple SD Gothic Neo","Noto Sans KR",sans-serif;
  font-size:8.5pt;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
@page{size:A4;margin:0;}

.screenbar{display:flex;align-items:center;justify-content:space-between;gap:16px;
  background:#1c1510;color:#FAF7F2;padding:10px 22px;font-size:13px;letter-spacing:.02em;}
.screenbar-btns{display:flex;align-items:center;gap:10px;flex:none;}
.screenbar button{font:inherit;background:#B08D57;color:#1c1510;border:0;border-radius:6px;
  padding:7px 16px;font-weight:600;cursor:pointer;}
.screenbar .pdf-link{font:inherit;color:#FAF7F2;text-decoration:underline;text-underline-offset:3px;white-space:nowrap;}
@media print{.screenbar{display:none;}}

.deck{display:flex;flex-direction:column;align-items:center;gap:10mm;padding:10mm 0 14mm;}
.source{display:none;}
.page{position:relative;width:210mm;height:297mm;background:var(--ivory);overflow:hidden;
  break-after:page;page-break-after:always;box-shadow:0 2mm 6mm rgba(0,0,0,.18);}
.page:last-child{break-after:auto;page-break-after:auto;}
@media print{body{background:var(--ivory);} .deck{display:block;padding:0;gap:0;} .page{box-shadow:none;}}

/* ---------------------------------------------------------------- running frame */
.page-inner{position:absolute;inset:0;padding:10.5mm 14mm 8.5mm;display:flex;flex-direction:column;}
.run-head{flex:none;display:flex;align-items:flex-end;justify-content:space-between;gap:6mm;
  height:6.8mm;padding-bottom:1.4mm;border-bottom:0.25mm solid var(--line-gold);margin-bottom:4.6mm;}
.rh-brand{display:flex;align-items:baseline;gap:2.2mm;white-space:nowrap;}
.rh-mark{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:12.5pt;letter-spacing:.03em;line-height:1;}
.rh-sub{font-size:6.2pt;letter-spacing:.22em;color:var(--gold);font-weight:500;}
.rh-sec{font-size:7.6pt;color:var(--gold);letter-spacing:.04em;font-weight:500;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:128mm;}
.cols{flex:1 1 auto;min-height:0;display:flex;gap:9mm;}
.col{flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:1.8mm;}
/* 2026-12-19: 대분류마다 새 쪽 → 항목 1개짜리 꼬리 쪽이 생기지 않도록 항목 간격을 2.1/2.2 → 1.8/1.8 mm 로 조금 좁혔다 (구분선 위아래 대칭). */
.col > *{flex:none;}
/* 2026-12-19: 소분류가 새 단 강제 전환 없이 이어지는 자리(스피릿 & 전통주)는 항목 사이보다 위쪽 여백을 더 준다 */
.col > .item + .sec-head{margin-top:2.4mm;}
.run-foot{flex:none;display:flex;align-items:center;justify-content:flex-end;gap:4mm;
  border-top:0.25mm solid var(--line-gold);margin-top:4.2mm;padding-top:1.4mm;height:5.8mm;
  font-size:6.9pt;color:var(--muted);letter-spacing:.02em;white-space:nowrap;}
/* 2026-12-19 3차 수정 (IMG_1848·1849): 발치 기준 문구·주소를 지우고 오른쪽 페이지 번호만 남긴다. */
.rf-page{font-weight:500;color:var(--esp2);font-size:7.5pt;}

/* ---------------------------------------------------------------- section heads */
.sec-head{padding-top:2.3mm;border-top:0.55mm solid var(--esp);margin-top:1.4mm;}
.col > .sec-head:first-child{margin-top:0;}
.sec-eyebrow{display:flex;justify-content:space-between;align-items:baseline;}
.sec-en{font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:500;font-size:10.5pt;color:var(--gold);line-height:1.1;}
.sec-no{font-family:"Cormorant Garamond",serif;font-size:10.5pt;color:var(--gold2);letter-spacing:.1em;font-variant-numeric:lining-nums;}
.sec-ko{font-family:"Gowun Batang",serif;font-weight:400;font-size:16pt;line-height:1.3;margin:0.6mm 0 0;letter-spacing:.005em;}
.sec-sub{margin:0.9mm 0 0;font-size:8.8pt;color:var(--desc);line-height:1.5;word-break:keep-all;}
.sec-note{margin:1.1mm 0 0;font-size:8.5pt;color:var(--muted);line-height:1.45;padding-left:2.2mm;
  border-left:0.45mm solid var(--gold2);word-break:keep-all;}

.grp-head{padding-top:3.2mm;border-top:0.55mm solid var(--esp);}
.grp-en{font-family:"Cormorant Garamond",serif;font-style:italic;font-size:13pt;color:var(--gold);line-height:1.1;}
.grp-ko{font-family:"Gowun Batang",serif;font-weight:400;font-size:30pt;line-height:1.12;margin:1mm 0 0;}
.grp-rule{width:18mm;height:0.35mm;background:var(--gold2);margin:2.4mm 0 0;}
.grp-meta{margin:1.6mm 0 0;font-size:8.5pt;color:var(--muted);letter-spacing:.04em;}

.subgrp{padding-top:1.6mm;border-top:0.3mm solid var(--line-gold);margin-top:1mm;}
.sg-top{display:flex;align-items:baseline;gap:2mm;flex-wrap:wrap;}
.sg-name{font-family:"Gowun Batang",serif;font-size:11.5pt;color:var(--esp);}
.sg-meta{font-size:8.5pt;color:var(--gold);font-weight:500;}
.sg-note{margin:0.5mm 0 0;font-size:8.5pt;color:var(--desc);line-height:1.5;word-break:keep-all;}

/* ---------------------------------------------------------------- items */
.item{padding-bottom:1.8mm;border-bottom:0.2mm solid var(--line-soft);}
.it-top{display:flex;align-items:baseline;gap:1.5mm;}
.it-name{margin:0;flex:0 1 auto;min-width:0;font-weight:600;font-size:9.8pt;line-height:1.34;
  letter-spacing:-.004em;overflow-wrap:anywhere;}
.it-leader{flex:1 1 4mm;min-width:3mm;border-bottom:0.25mm dotted rgba(142,98,38,.7);transform:translateY(-1mm);}
.it-price{flex:none;margin-left:auto;display:flex;flex-direction:column;align-items:flex-end;text-align:right;line-height:1.22;}
.p-main{font-weight:600;font-size:9.8pt;white-space:nowrap;}
.won{font-size:7.3pt;font-weight:500;margin-left:.3mm;}
.p-sub{font-size:6.9pt;color:var(--muted);white-space:nowrap;font-weight:400;margin-top:.15mm;}
.p-alt{color:var(--gold);font-weight:500;}
.rec{color:var(--gold);font-weight:400;margin-left:.5mm;font-size:9pt;}
.it-meta{display:flex;flex-wrap:wrap;column-gap:1.5mm;row-gap:.3mm;align-items:baseline;
  margin-top:.85mm;font-size:8.5pt;line-height:1.35;color:var(--muted);}
.it-meta > .m + .m{padding-left:1.5mm;border-left:0.2mm solid rgba(36,28,22,.25);}
.m.abv{color:var(--gold);font-weight:600;white-space:nowrap;}
.m.str{letter-spacing:.05em;color:var(--esp2);white-space:nowrap;}
.m.glass{white-space:nowrap;}
.m.blurb{color:var(--gold);font-weight:500;}
.m.badge{color:var(--esp);background:rgba(142,98,38,.13);padding:0 1mm;border-radius:.6mm;font-weight:500;}
.m.warn{color:#8a2d1f;font-weight:600;}
.it-desc{margin:.8mm 0 0;font-size:8.5pt;line-height:1.52;color:var(--desc);word-break:keep-all;overflow-wrap:anywhere;}
.it-note{margin:.65mm 0 0;font-size:8.5pt;line-height:1.48;color:var(--muted);word-break:keep-all;overflow-wrap:anywhere;}
.it-pours{margin:.55mm 0 0;padding:0;list-style:none;font-size:8.5pt;line-height:1.5;color:var(--desc);}
.it-pours li{position:relative;padding-left:3.4mm;word-break:keep-all;}
.it-pours li::before{content:"—";position:absolute;left:0;color:var(--gold2);}

/* ---------------------------------------------------------------- best page (single column) */
.best-page .col{gap:2.2mm;}
.best-head{padding-top:3mm;border-top:0.55mm solid var(--esp);}
.best-en{font-family:"Cormorant Garamond",serif;font-style:italic;font-size:12.5pt;color:var(--gold);line-height:1.1;}
.best-ko{font-family:"Gowun Batang",serif;font-weight:400;font-size:23pt;line-height:1.25;margin:1mm 0 0;}
.best-sub{margin:1.3mm 0 0;font-size:9.3pt;color:var(--desc);}
.best-group{margin-top:2.2mm;padding-top:1.6mm;border-top:0.35mm solid var(--esp);}
.best-group h3{margin:0;font-family:"Gowun Batang",serif;font-weight:400;font-size:13pt;line-height:1.3;}
.best-item{display:flex;gap:3mm;padding-bottom:1.9mm;border-bottom:0.2mm solid var(--line-soft);}
.bi-rank{flex:none;width:7mm;font-family:"Cormorant Garamond",serif;font-size:17pt;line-height:1.05;font-variant-numeric:lining-nums;
  color:var(--gold);text-align:center;padding-top:.2mm;}
.bi-body{flex:1 1 auto;min-width:0;}
.bi-top{display:flex;align-items:baseline;gap:2mm;}
.bi-name{font-weight:600;font-size:10.4pt;line-height:1.34;}
.bi-meta{display:flex;flex-wrap:wrap;column-gap:1.5mm;row-gap:.2mm;align-items:baseline;
  font-size:8.5pt;color:var(--muted);line-height:1.35;}
.bi-meta > .m + .m{padding-left:1.5mm;border-left:0.2mm solid rgba(36,28,22,.25);}
.bi-meta .abv{color:var(--gold);font-weight:600;}
.bi-meta .blurb{color:var(--gold);font-weight:500;}
.bi-price{margin-left:auto;flex:none;font-weight:600;font-size:10pt;white-space:nowrap;}

/* ---------------------------------------------------------------- wide single-column pages (tasting set / coffee) */
.wide-page .col{gap:2.8mm;}
.wide-page .item{padding-bottom:2.8mm;}
.wide-page .it-name{font-size:11.4pt;}
.wide-page .p-main{font-size:11.4pt;}
.wide-page .it-meta{font-size:9.2pt;}
.wide-page .it-desc{font-size:9.6pt;line-height:1.6;}
.wide-page .it-note{font-size:9.2pt;line-height:1.52;}
.wide-page .it-pours{font-size:9.6pt;line-height:1.62;}
.wide-page .sec-ko{font-size:19pt;}
.wide-page .sec-sub{font-size:9.4pt;}
.wide-page .sec-note{font-size:9pt;}

/* ---------------------------------------------------------------- photo card page (side menu) */
/* 2026-12-19 수정: 사진을 절대 자르지 않는다. 3단 x 2행 갤러리 그리드 + 고정 캔버스 안 object-fit:contain + 톤 배경 매팅.
   머리글은 쪽 전체 폭(page-top), 카드는 왼쪽 위부터 행 우선(팝콘 / 나초 / 감자튀김 → 풀토핑 / 스파게티 / 아이스크림). */
.food-page .page-top{flex:none;}
.food-page .page-top .sec-head{margin-bottom:4.2mm;}
.food-page .cols{gap:4.8mm;}
.food-page .col{gap:5.4mm;}
.food-page .item.food-card{padding-bottom:0;border:0.25mm solid var(--line-gold);border-radius:1.8mm;
  background:#FFFDF8;overflow:hidden;height:89mm;display:flex;flex-direction:column;}
.food-page .fc-media{margin:2.4mm 2.4mm 0;height:52.4mm;display:flex;align-items:center;justify-content:center;
  background:#F3EDE2;border-radius:1.1mm;overflow:hidden;flex:none;}
.food-page .fc-media .menu-photo{width:100%;height:100%;object-fit:contain;object-position:center;}
.food-page .fc-body{padding:2.5mm 3mm 3mm;flex:1 1 auto;}
.food-page .it-name{font-size:10.6pt;}
.food-page .p-main{font-size:10.6pt;}
.food-page .it-desc{font-size:9pt;line-height:1.52;margin-top:.9mm;}
.food-page .it-note{font-size:8.8pt;line-height:1.46;}
.food-page .sec-ko{font-size:19pt;}
.food-page .sec-sub{font-size:9.4pt;}

/* ---------------------------------------------------------------- event page (single column feature) */
.event-page .col{gap:2.9mm;}
.event-page .item{padding-bottom:2.9mm;}
.event-page .it-name{font-size:10.6pt;}
.event-page .p-main{font-size:10.6pt;}
.event-page .it-meta{font-size:8.9pt;}
.event-page .it-desc{font-size:9pt;line-height:1.55;}
.event-page .sec-ko{font-size:18pt;}
.event-page .sg-name{font-size:12.5pt;}
/* EVENT 표기: 배지 + 머리글 */
.ev-head .ev-badge{display:inline-flex;align-items:center;gap:2mm;}
.ev-head .ev-en{background:var(--gold);color:#FBF7EF;font-family:"Cormorant Garamond",serif;font-weight:600;
  font-size:11pt;letter-spacing:.24em;padding:.4mm 2.4mm .2mm 2.8mm;border-radius:.7mm;line-height:1.3;}
.ev-head .ev-ko{font-weight:600;font-size:9.4pt;color:var(--gold);letter-spacing:.14em;}
.ev-head .ev-en-name{margin-top:1.4mm;}
/* 실물 사진 (공통) — 2026-12-19 수정: 자르지 않는다(사진 상자를 가득 채우는 fit 없음, 모두 contain).
   왼쪽 사진 열 너비 46mm 로 통일, 고정 캔버스(46mm x 36mm) 안에 원본 비율 그대로 contain, 톤 배경(#F3EDE2) 매팅.
   KI NO TEA 묶음 대표 사진만 묶음 머리(4종 메뉴) 옆이라 캔버스를 46mm x 52mm 로 키워 세로 병을 살린다. */
.menu-photo{display:block;width:100%;height:auto;}
.ev-photo{display:flex;gap:5mm;align-items:flex-start;}
.ev-photo .ip-media{flex:none;width:46mm;height:36mm;border-radius:1.2mm;overflow:hidden;background:#FAF8F3;
  border:0.2mm solid var(--line);display:flex;align-items:center;justify-content:center;}
.ev-photo .ip-media .menu-photo{width:100%;height:100%;object-fit:contain;object-position:center;}
.ev-photo .ip-body{flex:1 1 auto;min-width:0;}
/* KI NO TEA 묶음: 대표 병 사진 + 묶음 머리 + 그 묶음의 메뉴들 */
.ev-group{display:grid;grid-template-columns:46mm 1fr;column-gap:5mm;align-items:start;}
.ev-group .eg-media{grid-column:1;grid-row:1;width:46mm;height:52mm;border-radius:1.2mm;overflow:hidden;background:#FAF8F3;
  border:0.2mm solid var(--line);display:flex;align-items:center;justify-content:center;}
.ev-group .eg-media .menu-photo{width:100%;height:100%;object-fit:contain;object-position:center;}
.ev-group .eg-body{grid-column:2;grid-row:1;min-width:0;}
.ev-group .eg-items{margin-top:1.6mm;border-top:0.3mm solid var(--line-gold);padding-top:1.2mm;}
.ev-group .eg-items .item{padding-bottom:2.2mm;}
.ev-group .eg-items .item:last-child{border-bottom:0;padding-bottom:0;}
.ev-group .eg-items .it-name{font-size:10.2pt;}
.ev-group .eg-items .p-main{font-size:10.2pt;}

/* ---------------------------------------------------------------- cover */
.cover{background:var(--esp);color:var(--ivory);display:flex;flex-direction:column;}
.cover-hero{position:relative;flex:none;height:182mm;padding:17mm 18mm 8mm;display:flex;flex-direction:column;
  align-items:center;text-align:center;
  background:radial-gradient(120mm 92mm at 50% 30%,rgba(176,141,87,.18),rgba(176,141,87,0) 70%),
             linear-gradient(180deg,#1d1611 0%,#241C16 55%,#2A2019 100%);}
.hero-frame{position:absolute;inset:7.5mm;border:0.3mm solid rgba(200,155,84,.5);pointer-events:none;}
.cover-top{font-size:7.4pt;letter-spacing:.44em;color:var(--gold2);font-weight:500;padding-left:.44em;}
.wordmark{font-family:"Cormorant Garamond",serif;font-weight:600;font-size:57pt;letter-spacing:.012em;
  line-height:1;margin:5mm 0 0;color:#FBF7EF;}
.cover-cotitle{display:flex;align-items:center;justify-content:center;gap:4.5mm;margin-top:6.5mm;}
.cover-cotitle .rule{width:15mm;height:0.25mm;background:var(--gold2);}
.cover-cotitle .t{font-family:"Gowun Batang",serif;font-size:17pt;letter-spacing:.42em;padding-left:.42em;color:var(--ivory);}
.cover-fullmenu{font-family:"Cormorant Garamond",serif;font-style:italic;font-size:12pt;color:var(--gold2);
  margin-top:2.4mm;letter-spacing:.08em;}
.cover-hours{margin-top:6.4mm;}
.ch-lab{font-size:7.8pt;letter-spacing:.32em;color:var(--gold2);padding-left:.32em;}
.ch-time{font-family:"Cormorant Garamond",serif;font-size:27pt;letter-spacing:.03em;color:#FBF7EF;line-height:1.15;margin-top:.4mm;}
.cover-contact{margin-top:4.4mm;font-size:8.4pt;color:rgba(250,247,242,.84);line-height:1.55;}
.cover-contact .row2{display:flex;justify-content:center;align-items:center;gap:3.4mm;margin-top:.2mm;letter-spacing:.03em;}
.cover-contact .vbar{display:inline-block;width:.25mm;height:2.8mm;background:rgba(200,155,84,.55);}
/* 2026-12-19 3차 수정 (IMG_1845): QR 박스를 히어로 맨 아래(margin-top:auto)에서 끌어올려
   주소/인스타 줄 아래 영역의 정중앙보다 약간 위에 둔다. zone 이 남은 높이를 다 차지하고 그 안에서 가운데 정렬,
   padding-bottom 이 그 가운데를 위로 살짝 올린다. */
.cover-qr-zone{flex:1 1 auto;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;
  padding-bottom:10mm;}
.cover-qr{display:flex;align-items:center;gap:5mm;text-align:left;
  background:rgba(250,247,242,.055);border:0.25mm solid rgba(200,155,84,.42);padding:3mm 5.5mm;border-radius:1.2mm;}
.qr-box{width:26mm;height:26mm;background:#fff;padding:1.4mm;flex:none;border-radius:.8mm;}
.qr-img{width:100%;height:100%;display:block;}
.qr-txt b{display:block;font-size:10.2pt;letter-spacing:.04em;color:var(--ivory);font-weight:600;}
.qr-txt span{display:block;font-size:8.4pt;color:var(--gold2);margin-top:.8mm;letter-spacing:.02em;}
.qr-txt em{display:block;font-style:normal;font-size:8pt;color:rgba(250,247,242,.7);margin-top:.8mm;}

.cover-toc{flex:1 1 auto;min-height:0;background:var(--ivory);color:var(--esp);
  padding:8mm 16mm 6.5mm;display:flex;flex-direction:column;}
.toc-head{display:flex;align-items:baseline;justify-content:space-between;border-bottom:0.3mm solid var(--esp);
  padding-bottom:1.5mm;margin-bottom:2.4mm;}
.toc-head .t{font-family:"Gowun Batang",serif;font-size:13pt;}
.toc-head .e{font-family:"Cormorant Garamond",serif;font-style:italic;color:var(--gold);font-size:10.5pt;letter-spacing:.05em;}
.toc-cols{display:flex;gap:11mm;flex:1 1 auto;min-height:0;}
.toc-col{flex:1 1 0;min-width:0;display:flex;flex-direction:column;}
.toc-item{display:flex;align-items:baseline;gap:1.4mm;line-height:1.4;break-inside:avoid;}
.toc-item.lvl1{font-weight:500;font-size:8.8pt;color:var(--esp);margin-top:1.15mm;}
.toc-item.lvl1:first-child{margin-top:0;}
.toc-item.lvl2{font-size:8.2pt;color:var(--desc);padding-left:4.4mm;}
.toc-item.lvl2 .t-name::before{content:"–";color:var(--gold2);margin-right:1.3mm;margin-left:-3.2mm;}
.toc-leader{flex:1 1 3mm;border-bottom:0.22mm dotted rgba(142,98,38,.62);transform:translateY(-.9mm);}
.toc-page{flex:none;font-weight:500;font-size:8.4pt;color:var(--esp);}
.toc-ev{display:inline-block;font-family:"Cormorant Garamond",serif;font-weight:700;font-size:7pt;letter-spacing:.14em;
  color:#FBF7EF;background:var(--gold);padding:.1mm 1.1mm 0;border-radius:.5mm;margin-right:1.2mm;line-height:1.45;}
.toc-item.lvl2 .toc-page{font-weight:400;color:var(--desc);font-size:8pt;}
.cover-legend{margin-top:auto;border-top:0.25mm solid var(--line);padding-top:1.5mm;display:flex;
  justify-content:flex-start;gap:4mm;font-size:7.7pt;color:var(--muted);white-space:nowrap;}
.cover-legend b{color:var(--gold);font-weight:600;}
"""

# --------------------------------------------------------------------------- JS paginator
JS = r"""
(async function () {
  'use strict';
  var deck = document.getElementById('deck');
  var srcBest = document.getElementById('source-best');
  var srcMain = document.getElementById('source-main');
  var SINGLE_PAGES = JSON.parse(document.getElementById('single-pages').textContent);
  var SEC_TITLES = JSON.parse(document.getElementById('sec-titles').textContent);
  var TOC = JSON.parse(document.getElementById('toc-data').textContent);
  // 2026-12-19 3차 수정 (IMG_1848·1849): 발치의 기준 문구(FOOT_NOTE)와 주소(FOOT_URL)를 없앴다.
  // 발치에는 오른쪽 페이지 번호(N / 20)만 남는다.
  var warnings = [];
  var pages = [];
  var cur = null, colIdx = 0;

  // 페이지 나눔 전에 인쇄용 폰트를 모두 불러온다. 폰트 로딩 뒤 글자 높이가 바뀌면
  // 분할 결과가 흔들리므로, 실제로 쓰는 굵기와 글자를 미리 요청한다.
  async function waitFonts() {
    var ko = '가나다라마바사아자차카타파하 0123456789';
    var specs = [
      ['400 10pt "Gowun Batang"', ko],
      ['400 8.5pt "Pretendard"', ko],
      ['500 8.5pt "Pretendard"', ko],
      ['600 10pt "Pretendard"', ko],
      ['700 10pt "Pretendard"', ko],
      ['italic 500 10pt "Cormorant Garamond"', 'woodenTAMPER'],
      ['600 12pt "Cormorant Garamond"', 'woodenTAMPER'],
      ['400 8pt "Cormorant Garamond"', '0123456789']
    ];
    try {
      await Promise.all(specs.map(function (s) { return document.fonts.load(s[0], s[1]); }));
    } catch (e) {}
    try { await document.fonts.ready; } catch (e) {}
  }
  await waitFonts();

  function makePage(ncols, extraClass) {
    var sec = document.createElement('section');
    sec.className = 'page body-page' + (extraClass ? ' ' + extraClass : '');
    sec.innerHTML =
      '<div class="page-inner">' +
        '<header class="run-head"><span class="rh-brand"><span class="rh-mark">woodenTAMPER</span>' +
        '<span class="rh-sub">BAR &amp; COFFEE</span></span><span class="rh-sec"></span></header>' +
        '<div class="cols">' + new Array(ncols + 1).join('<div class="col"></div>') + '</div>' +
        '<footer class="run-foot"><span class="rf-page"></span></footer>' +
      '</div>';
    deck.appendChild(sec);
    var cols = Array.prototype.slice.call(sec.querySelectorAll('.col'));
    var p = { el: sec, cols: cols, ncols: ncols, sections: [], secSet: {}, blocks: 0, tocgroups: [] };
    pages.push(p);
    cur = p; colIdx = 0;
    return p;
  }
  function curHasContent() {
    if (!cur) return false;
    for (var i = 0; i < cur.cols.length; i++) if (cur.cols[i].children.length) return true;
    return false;
  }
  function fits(node) {
    var c = cur.cols[colIdx];
    var cr = c.getBoundingClientRect();
    var lr = node.getBoundingClientRect();
    return lr.bottom <= cr.bottom + 0.25;
  }
  function advance(ncols, extraClass) {
    if (cur && colIdx < cur.ncols - 1) { colIdx++; return; }
    makePage(ncols, extraClass);
  }
  function register(node) {
    var sec = node.dataset.sec;
    if (sec && !cur.secSet[sec]) { cur.secSet[sec] = 1; cur.sections.push(sec); }
    if (node.dataset.tocgroup) cur.tocgroups.push(node.dataset.tocgroup);
    cur.blocks++;
  }
  function keepEnd(blocks, i, capKn) {
    var end = i;
    var queue = [i];
    var loops = 0;
    while (queue.length) {
      var k = queue.shift();
      var kn = (k === i && capKn != null) ? capKn : (parseInt(blocks[k].dataset.keep || '0', 10) || 0);
      for (var j = 1; j <= kn; j++) {
        var t = k + j;
        if (t >= blocks.length) break;
        if (blocks[t].dataset.newpage) break;
        if (t > end) { end = t; queue.push(t); }
      }
      if (++loops > 200) break;
    }
    return end;
  }
  function paginate(blocks, opts) {
    makePage(opts.ncols, opts.pageClass || '');
    var i = 0, guard = 0;
    while (i < blocks.length) {
      if (++guard > 5000) throw new Error('pagination loop');
      var b = blocks[i];
      if (b.dataset.newpage && curHasContent()) {
        makePage(opts.ncols, opts.pageClass || '');
      }
      // 3) 소분류가 바뀌면 새 단(column) 맨 위에서 시작한다.
      if (b.dataset.newcol && cur.cols[colIdx].children.length > 0) {
        advance(opts.ncols, opts.pageClass || '');
      }
      var kn = parseInt(b.dataset.keep || '0', 10) || 0;
      if (kn > 0) {
        while (true) {
          var emptyCol = cur.cols[colIdx].children.length === 0;
          var end = i, okAll = false;
          // 제목 + 다음 N개가 한 기둥에 들어가는지 본다. 안 되면 N을 하나씩 줄여
          // (제목 + 최소 1개)까지 시도해 빈 칸을 줄인다. 제목만 홀로 남기는 적이 없다.
          for (var tryKn = kn; tryKn >= 1; tryKn--) {
            end = keepEnd(blocks, i, tryKn);
            for (var k = i; k <= end; k++) cur.cols[colIdx].appendChild(blocks[k]);
            okAll = true;
            for (var k2 = i; k2 <= end; k2++) if (!fits(blocks[k2])) { okAll = false; break; }
            if (okAll) break;
            for (var k4 = i; k4 <= end; k4++) {
              if (blocks[k4].parentNode) blocks[k4].parentNode.removeChild(blocks[k4]);
            }
          }
          if (okAll) {
            for (var k3 = i; k3 <= end; k3++) register(blocks[k3]);
            i = end + 1;
            break;
          }
          if (emptyCol) {
            warnings.push({ type: 'keep-too-tall', cls: b.className, sec: b.dataset.sec || '' });
            for (var k5 = i; k5 <= end; k5++) { cur.cols[colIdx].appendChild(blocks[k5]); register(blocks[k5]); }
            i = end + 1;
            break;
          }
          advance(opts.ncols, opts.pageClass || '');
        }
        continue;
      }
      var empty2 = cur.cols[colIdx].children.length === 0;
      cur.cols[colIdx].appendChild(b);
      if (fits(b)) { register(b); i++; continue; }
      cur.cols[colIdx].removeChild(b);
      if (empty2) {
        warnings.push({ type: 'block-too-tall', cls: b.className, sec: b.dataset.sec || '', item: b.dataset.itemId || '' });
        cur.cols[colIdx].appendChild(b); register(b); i++; continue;
      }
      advance(opts.ncols, opts.pageClass || '');
    }
  }

  var bestBlocks = Array.prototype.slice.call(srcBest.children);
  var mainBlocks = Array.prototype.slice.call(srcMain.children);
  if (bestBlocks.length) paginate(bestBlocks, { ncols: 1, pageClass: 'best-page' });
  if (mainBlocks.length) paginate(mainBlocks, { ncols: 2, pageClass: '' });
  // 3단 x 2행 사진 갤러리(사이드 메뉴): 머리글은 쪽 전체 폭(page-top)으로 빼고, 카드는 왼쪽 위부터 행 우선(row-major)으로 놓는다.
  function paginateRowGrid(blocks, opts) {
    makePage(opts.ncols, opts.pageClass || '');
    var i = 0;
    if (opts.headSpan && blocks.length && blocks[0].classList.contains('sec-head')) {
      var inner = cur.el.querySelector('.page-inner');
      var colsEl = inner.querySelector('.cols');
      var top = document.createElement('div');
      top.className = 'page-top';
      inner.insertBefore(top, colsEl);
      top.appendChild(blocks[0]);
      register(blocks[0]);
      i = 1;
    }
    for (; i < blocks.length; i++) {
      var b = blocks[i];
      var ci = (i - 1) % cur.ncols;
      var c = cur.cols[ci];
      c.appendChild(b);
      var cr = c.getBoundingClientRect(), br = b.getBoundingClientRect();
      if (br.bottom > cr.bottom + 0.25) {
        warnings.push({ type: 'grid-too-tall', cls: b.className, sec: b.dataset.sec || '', item: b.dataset.itemId || '' });
      }
      register(b);
    }
  }
  // 단독 쪽(1단 풀폭 / 사진 카드 / EVENT) — SINGLE_PAGES 순서대로 이어 붙인다.
  SINGLE_PAGES.forEach(function (spec) {
    var el = document.getElementById('source-' + spec.id);
    if (!el) return;
    var blocks = Array.prototype.slice.call(el.children);
    if (!blocks.length) return;
    if (spec.rowGrid) {
      paginateRowGrid(blocks, { ncols: spec.cols, pageClass: spec.page || '', headSpan: !!spec.headSpan });
    } else {
      paginate(blocks, { ncols: spec.cols, pageClass: spec.page || '' });
    }
  });
  // 2) 시그니처·논알콜의 두 단 높이 맞춤은 없앴다 (2026-12-19 지훈 님 지시: 왼쪽 단부터 차례로 채운다).

  // ---- header / footer / TOC after pagination
  var total = pages.length + 1;   // cover is page 1
  var secPages = {};
  var groupPages = {};
  pages.forEach(function (p, idx) {
    var pageNo = idx + 2;
    p.pageNo = pageNo;
    p.el.dataset.page = pageNo;
    p.sections.forEach(function (s) { (secPages[s] = secPages[s] || []).push(pageNo); });
    p.tocgroups.forEach(function (g) { (groupPages[g] = groupPages[g] || []).push(pageNo); });
    var names = p.sections.map(function (s) { return SEC_TITLES[s] || s; });
    var txt = '';
    // 대분류 장 머리글이 있는 쪽에 소분류가 3개 이상 몰리면(스피릿 & 전통주 한 장) 머리글은 장 이름으로 쓴다.
    if (names.length > 2 && p.tocgroups.length === 1 && SEC_TITLES['group:' + p.tocgroups[0]]) {
      txt = SEC_TITLES['group:' + p.tocgroups[0]];
    } else if (names.length === 1) txt = names[0];
    else if (names.length === 2) txt = names.join(' / ');
    else if (names.length > 2) txt = names[0] + ' 외 ' + (names.length - 1);
    p.el.querySelector('.rh-sec').textContent = txt;
    p.el.querySelector('.rf-page').textContent = pageNo + ' / ' + total;
  });

  function rangeOf(arr) {
    if (!arr || !arr.length) return '–';
    var a = Math.min.apply(null, arr), b = Math.max.apply(null, arr);
    return a === b ? String(a) : a + '–' + b;
  }
  var tocOut = {};
  TOC.forEach(function (e) {
    var arr = [];
    if (e.key.indexOf('group:') === 0) {
      (e.children || []).forEach(function (c) { arr = arr.concat(secPages[c] || []); });
      var gid = e.key.slice(6);
      if (groupPages[gid]) arr = arr.concat(groupPages[gid]);
    } else {
      arr = (secPages[e.key] || []).slice();
    }
    var txt = rangeOf(arr);
    tocOut[e.key] = txt;
    var el = document.querySelector('[data-toc-key="' + e.key + '"] .toc-page');
    if (el) el.textContent = txt;
  });

  // ---- QA snapshot
  var itemNodes = Array.prototype.slice.call(document.querySelectorAll('.item[data-item-id]'));
  var counts = {};
  var ids = [];
  itemNodes.forEach(function (n) {
    counts[n.dataset.sec] = (counts[n.dataset.sec] || 0) + 1;
    ids.push(n.dataset.itemId);
  });
  var over = [];
  var fills = [];
  pages.forEach(function (p) {
    var pf = [], pi = [];
    p.cols.forEach(function (c, ci) {
      var cr = c.getBoundingClientRect();
      var last = c.lastElementChild;
      var f = last ? (last.getBoundingClientRect().bottom - cr.top) / cr.height : 0;
      pf.push(Math.round(Math.max(0, Math.min(1, f)) * 1000) / 1000);
      pi.push(c.querySelectorAll('.item[data-item-id]').length);
      Array.prototype.forEach.call(c.children, function (ch) {
        var r = ch.getBoundingClientRect();
        if (r.bottom > cr.bottom + 0.6 || r.right > cr.right + 0.8 || r.left < cr.left - 0.8) {
          over.push({ page: p.pageNo, col: ci, cls: ch.className, sec: ch.dataset.sec || '',
                      item: ch.dataset.itemId || '', overBottom: Math.round((r.bottom - cr.bottom) * 100) / 100 });
        }
      });
    });
    fills.push({ page: p.pageNo, ncols: p.ncols, cols: pf, items: pi, sections: p.sections.slice(), tocgroups: p.tocgroups.slice(), blocks: p.blocks });
  });
  var colSize = (function () {
    if (!pages.length) return null;
    var out = {};
    for (var pi = 0; pi < pages.length; pi++) {
      var pr = pages[pi];
      var c = pr.cols[0].getBoundingClientRect();
      var key = pr.ncols === 2 ? 'twoCol' : (pr.ncols === 1 ? 'oneCol' : String(pr.ncols));
      if (!out[key]) out[key] = { w: Math.round(c.width * 100) / 100, h: Math.round(c.height * 100) / 100 };
    }
    return out;
  })();
  var orphanHeads = [];
  Array.prototype.forEach.call(document.querySelectorAll('.page.body-page .sec-head'), function (h) {
    if (h.closest('.page-top')) return;   // 쪽 전체 폭 머리글(사이드 메뉴 갤러리)은 단에 매이지 않는다
    if (!h.nextElementSibling) orphanHeads.push(h.dataset.sec || '');
  });
  var secHeadAttrs = Array.prototype.slice.call(document.querySelectorAll('.page.body-page .sec-head')).map(function (h) {
    var pgEl = h.closest('.page');
    return { sec: h.dataset.sec || '', page: pgEl ? pgEl.dataset.page : '',
             newpage: !!h.dataset.newpage, newcol: !!h.dataset.newcol, top: !!h.closest('.page-top') };
  });
  var bodyText = document.body.innerText;
  var dotMatches = bodyText.match(/[\u00b7\u2022]/g) || [];
  var dotCtx = (bodyText.match(/.{0,9}[\u00b7\u2022].{0,9}/g) || []).slice(0, 16);

  // 쪽 맨 첫 블록(왼쪽 단 첫 자식) — 대분류가 새 쪽 왼쪽 단 맨 위에서 시작하는지 검수
  var pageStarts = pages.map(function (p) {
    var pt = p.el.querySelector('.page-top');
    var first = (pt && pt.firstElementChild) ? pt.firstElementChild : p.cols[0].firstElementChild;
    return {
      page: p.pageNo,
      cls: first ? first.className : '',
      sec: first ? (first.dataset.sec || '') : '',
      group: first ? (first.dataset.tocgroup || '') : '',
      newpage: first ? !!first.dataset.newpage : false
    };
  });

  // 단(column) 맨 첫 블록들 — 소분류가 새 단 맨 위에서 시작하는지 검수 (규칙 3)
  var colStarts = [];
  pages.forEach(function (p) {
    p.cols.forEach(function (c, ci) {
      var first = c.firstElementChild;
      colStarts.push({
        page: p.pageNo, col: ci + 1,
        cls: first ? first.className : '',
        sec: first ? (first.dataset.sec || '') : '',
        group: first ? (first.dataset.tocgroup || '') : ''
      });
    });
  });
  // 단 중간에 들어간 소분류 제목 (있으면 규칙 3 위반)
  var secHeadsMidCol = [];
  pages.forEach(function (p) {
    p.cols.forEach(function (c, ci) {
      Array.prototype.forEach.call(c.children, function (ch, idx) {
        if (ch.classList.contains('sec-head') && idx > 0) {
          secHeadsMidCol.push({ page: p.pageNo, col: ci + 1, sec: ch.dataset.sec || '' });
        }
      });
    });
  });
  // 실물 사진 QA
  var photos = Array.prototype.slice.call(document.querySelectorAll('img.menu-photo')).map(function (im) {
    var hostSec = im.closest('[data-sec]');
    var hostItem = im.closest('[data-item-id]');
    var cs = window.getComputedStyle(im);
    var ir = im.getBoundingClientRect();
    var mr = im.parentElement.getBoundingClientRect();
    // object-fit:contain 이면 상자 안에 원본 비율 그대로 맞춤. 그려지는 영역(displayed)을 계산해 잘림 여부를 본다.
    var sc = 0;
    if (im.naturalWidth > 0 && im.naturalHeight > 0) {
      if (cs.objectFit === 'cover') sc = Math.max(ir.width / im.naturalWidth, ir.height / im.naturalHeight);
      else if (cs.objectFit === 'contain') sc = Math.min(ir.width / im.naturalWidth, ir.height / im.naturalHeight);
      else sc = 0;
    }
    var dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
    return {
      src: im.getAttribute('src'),
      sec: hostSec ? (hostSec.dataset.sec || '') : '',
      item: hostItem ? hostItem.dataset.itemId : '',
      kind: im.closest('.food-card') ? 'food-card' : (im.closest('.ev-group') ? 'ev-group' : (im.closest('.ev-photo') ? 'ev-photo' : '')),
      ok: im.complete && im.naturalWidth > 0,
      w: im.naturalWidth, h: im.naturalHeight,
      fit: cs.objectFit,
      boxPx: [Math.round(ir.width * 100) / 100, Math.round(ir.height * 100) / 100],
      drawnPx: [Math.round(dw * 100) / 100, Math.round(dh * 100) / 100],
      mediaPx: [Math.round(mr.width * 100) / 100, Math.round(mr.height * 100) / 100],
      clipped: (dw > mr.width + 1.0) || (dh > mr.height + 1.0)
    };
  });

  // 2026-12-19 3차 수정 검수용: 발치 글자(기준 문구·주소가 0인지)와 표지 QR 박스 위치
  var footTexts = Array.prototype.slice.call(document.querySelectorAll('.run-foot')).map(function (f) {
    return (f.innerText || f.textContent || '').replace(/\s+/g, ' ').trim();
  });
  var coverLegendEl = document.querySelector('.cover-legend');
  var coverLegendText = coverLegendEl ? (coverLegendEl.innerText || coverLegendEl.textContent || '').replace(/\s+/g, ' ').trim() : '';
  var teaItemEl = document.querySelector('.item[data-item-id="cf-tea"]');
  var teaItem = teaItemEl ? {
    descs: Array.prototype.slice.call(teaItemEl.querySelectorAll('.it-desc')).map(function (d) { return (d.textContent || '').trim(); }),
    note: (function () { var n = teaItemEl.querySelector('.it-note'); return n ? (n.textContent || '').trim() : ''; })(),
    text: (teaItemEl.innerText || teaItemEl.textContent || '').replace(/\s+/g, ' ').trim()
  } : null;
  var coverQrBox = (function () {
    var page = document.getElementById('cover');
    if (!page) return null;
    var qr = page.querySelector('.cover-qr');
    var contact = page.querySelector('.cover-contact');
    var frame = page.querySelector('.hero-frame');
    var hero = page.querySelector('.cover-hero');
    if (!qr || !contact || !frame || !hero) return null;
    var q = qr.getBoundingClientRect(), c = contact.getBoundingClientRect();
    var f = frame.getBoundingClientRect(), h = hero.getBoundingClientRect();
    var gapTop = c.bottom, gapBottom = f.bottom;
    var gap = gapBottom - gapTop;
    var mid = (gapTop + gapBottom) / 2;
    var center = (q.top + q.bottom) / 2;
    return {
      contactBottom: Math.round(c.bottom * 100) / 100, frameBottom: Math.round(f.bottom * 100) / 100,
      frameTop: Math.round(f.top * 100) / 100, heroTop: Math.round(h.top * 100) / 100, heroBottom: Math.round(h.bottom * 100) / 100,
      qrTop: Math.round(q.top * 100) / 100, qrBottom: Math.round(q.bottom * 100) / 100,
      qrCenter: Math.round(center * 100) / 100, gapMid: Math.round(mid * 100) / 100, gap: Math.round(gap * 100) / 100,
      aboveMidPx: Math.round((mid - center) * 100) / 100,
      aboveMidRatio: Math.round(((mid - center) / gap) * 1000) / 1000,
      belowContact: q.top > c.bottom, aboveFrameBottom: q.bottom < f.bottom
    };
  })();

  window.__PRINT_QA__ = {
    totalPages: total,
    bodyPages: pages.length,
    pages: fills,
    itemCount: itemNodes.length,
    itemIds: ids,
    sectionCounts: counts,
    bestCount: document.querySelectorAll('.best-item[data-best-id]').length,
    secPages: secPages,
    groupPages: groupPages,
    tocPages: tocOut,
    pageStarts: pageStarts,
    colStarts: colStarts,
    secHeadsMidCol: secHeadsMidCol,
    secHeadAttrs: secHeadAttrs,
    photos: photos,
    footTexts: footTexts,
    coverLegendText: coverLegendText,
    teaItem: teaItem,
    coverQrBox: coverQrBox,
    overflow: over,
    warnings: warnings,
    orphanHeads: orphanHeads,
    dotCount: dotMatches.length,
    dotSamples: dotCtx,
    colSize: colSize,
    docWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    genAt: new Date().toISOString()
  };

  // sources are empty now
  Array.prototype.forEach.call(document.querySelectorAll('.source'), function (el) {
    if (el.parentNode) el.parentNode.removeChild(el);
  });
  document.documentElement.dataset.paginated = '1';
})();
"""

# --------------------------------------------------------------------------- HTML assemble
HTML_TPL = r"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>woodenTAMPER 전체 메뉴판 — A4 인쇄용</title>
<style>
@@CSS@@
</style>
</head>
<body>
<div class="screenbar">
  <span>woodenTAMPER 전체 메뉴판 — A4 인쇄용 (화면 미리보기)</span>
  <span class="screenbar-btns">
    <a class="pdf-link" href="assets/woodenTAMPER_Full_Menu_A4_Auto.pdf" target="_blank" rel="noopener">PDF 내려받기</a>
    <button type="button" onclick="window.print()">전체 메뉴판 인쇄 / PDF 저장</button>
  </span>
</div>
<div class="deck" id="deck">
@@COVER@@
</div>
<div class="source" id="source-best">@@BEST@@</div>
<div class="source" id="source-main">@@MAIN@@</div>
@@SINGLES@@
<script id="sec-titles" type="application/json">@@SEC_TITLES@@</script>
<script id="toc-data" type="application/json">@@TOC@@</script>
<script id="single-pages" type="application/json">@@SINGLE_PAGES@@</script>
<script>
@@JS@@
</script>
</body>
</html>
"""


def json_for_script(obj) -> str:
    # </script> 사고 방지
    return json.dumps(obj, ensure_ascii=False).replace("</", "<\\/")


def build_html(data, ctx):
    blocks_best, blocks_main, blocks_single, toc_entries, sec_titles = build_blocks(data, ctx)

    import segno
    qr = segno.make(SITE_URL, error="m")
    svg = qr.svg_inline(border=4, dark="#241C16", light=None, scale=10)
    # data URI(<img>) 로도 그려지도록 xmlns 를 반드시 붙인다
    if "xmlns=" not in svg:
        svg = svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1)
    (HERE / "assets").mkdir(exist_ok=True)
    (HERE / "assets" / "qr_bar_menu.svg").write_text(svg, encoding="utf-8")
    qr_uri = "data:image/svg+xml;base64," + base64.b64encode(svg.encode("utf-8")).decode("ascii")

    toc_for_js = []
    for e in toc_entries:
        d = {"key": e["key"], "level": e["level"]}
        if e.get("children"):
            d["children"] = e["children"]
        toc_for_js.append(d)

    single_html = []
    single_js = []
    for spec in SINGLE_PAGES:
        sid = spec["id"]
        single_html.append(f'<div class="source" id="source-{sid}">' + "\n".join(blocks_single.get(sid, [])) + '</div>')
        single_js.append({k: spec[k] for k in ("id", "cols", "page", "rowGrid", "headSpan") if k in spec})
    page = (HTML_TPL
            .replace("@@CSS@@", CSS)
            .replace("@@COVER@@", cover_html(data, toc_entries, qr_uri))
            .replace("@@BEST@@", "\n".join(blocks_best))
            .replace("@@MAIN@@", "\n".join(blocks_main))
            .replace("@@SINGLES@@", "\n".join(single_html))
            .replace("@@SINGLE_PAGES@@", json_for_script(single_js))
            .replace("@@SEC_TITLES@@", json_for_script(sec_titles))
            .replace("@@TOC@@", json_for_script(toc_for_js))
            .replace("@@JS@@", JS))
    out = HERE / HTML_NAME
    out.write_text(page, encoding="utf-8")
    stats = {"qr_version": qr.version, "qr_modules_incl_border": qr.symbol_size(border=4)[0],
             "blocks_best": len(blocks_best), "blocks_main": len(blocks_main),
             "blocks_single": {k: len(v) for k, v in blocks_single.items()},
             "toc_entries": len(toc_entries), "html_bytes": len(page.encode("utf-8")),
             "sec_titles": sec_titles}
    return stats


# --------------------------------------------------------------------------- render / preview / QA
def render_pdf():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 900, "height": 1200}, device_scale_factor=1, locale="ko-KR")
        pg = ctx.new_page()
        pg.goto((HERE / HTML_NAME).as_uri())
        pg.wait_for_function("document.documentElement.dataset.paginated === '1'", timeout=60000)
        pg.evaluate("document.fonts.ready")
        pg.wait_for_timeout(500)
        qa = pg.evaluate("window.__PRINT_QA__")
        pg.pdf(path=str(HERE / PDF_NAME), format="A4", print_background=True, prefer_css_page_size=True,
               margin={"top": "0", "bottom": "0", "left": "0", "right": "0"})
        ctx.close()
        b.close()
    return qa


def render_previews(qa, sec_titles=None):
    import pymupdf
    from PIL import Image, ImageDraw, ImageFont
    sec_titles = sec_titles or {}

    doc = pymupdf.open(str(HERE / PDF_NAME))
    n = doc.page_count
    info = {"pdf_pages": n, "pdf_pt": [round(doc[0].rect.width, 1), round(doc[0].rect.height, 1)]}

    def page_png(no, dpi=150):
        pix = doc[no - 1].get_pixmap(dpi=dpi)
        return pix

    # 대표 페이지 고르기
    sec_pages = qa.get("secPages", {})

    def first_page(sec):
        arr = sec_pages.get(sec) or []
        return min(arr) if arr else 1

    picks = {
        "preview_cover.png": 1,
        "preview_best.png": first_page("best"),
        "preview_cocktail.png": first_page("signature"),
        "preview_whisky.png": first_page("single_malt"),
        "preview_limited.png": first_page("limited"),
        "preview_spirits.png": first_page("cognac"),
        "preview_wine.png": first_page("wine"),
        "preview_tasting.png": first_page("tasting_set"),
        "preview_coffee.png": first_page("coffee"),
        "preview_beer.png": first_page("beer"),
        "preview_food.png": first_page("food"),
        "preview_last.png": n,
    }
    PREVIEW_DIR.mkdir(exist_ok=True)
    made = {}
    for name, pno in picks.items():
        pno = max(1, min(n, int(pno)))
        pix = page_png(pno, 150)
        pix.save(str(PREVIEW_DIR / name))
        made[name] = {"page": pno, "px": [pix.width, pix.height]}
    info["previews"] = made

    # 전체 쪽 썸네일 그리드
    cols = 4
    rows = (n + cols - 1) // cols
    thumb_w = 300
    gap = 26
    top_pad = 70
    label_h = 34
    thumb_h = int(round(thumb_w * 297 / 210))
    cell_h = thumb_h + label_h
    W = gap + cols * (thumb_w + gap)
    H = top_pad + rows * cell_h + gap
    sheet = Image.new("RGB", (W, H), (236, 231, 223))
    d = ImageDraw.Draw(sheet)
    try:
        f_title = ImageFont.truetype("/workspace/fonts/NanumGothic-Bold.ttf", 26)
        f_lab = ImageFont.truetype("/workspace/fonts/NanumGothic-Regular.ttf", 16)
        f_lab_b = ImageFont.truetype("/workspace/fonts/NanumGothic-Bold.ttf", 16)
    except Exception:
        f_title = f_lab = f_lab_b = ImageFont.load_default()
    d.text((gap, 20), "woodenTAMPER 전체 메뉴판 A4 인쇄 시안 — 전체 %d쪽" % n, fill=(36, 28, 22), font=f_title)
    for i in range(n):
        r, c = divmod(i, cols)
        x = gap + c * (thumb_w + gap)
        y = top_pad + r * cell_h
        pno = i + 1
        pix = doc[i].get_pixmap(dpi=44)
        img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples).resize((thumb_w, thumb_h), Image.LANCZOS)
        sheet.paste(img, (x, y))
        d.rectangle([x - 1, y - 1, x + thumb_w, y + thumb_h], outline=(176, 141, 87), width=2)
        pg_meta = next((p for p in qa.get("pages", []) if p.get("page") == pno), None)
        if pno == 1:
            lab = "1  표지 / 목차 / QR"
        elif pg_meta:
            names = [sec_titles.get(s, s) for s in pg_meta.get("sections", [])]
            gids = pg_meta.get("tocgroups") or []
            if len(names) > 2 and len(gids) == 1 and sec_titles.get("group:" + gids[0]):
                names = [sec_titles["group:" + gids[0]]]
            if len(names) <= 2:
                lab = "%d  %s" % (pno, " / ".join(names))
            else:
                lab = "%d  %s 외 %d" % (pno, names[0], len(names) - 1)
            if len(lab) > 31:
                lab = lab[:30] + "…"
        else:
            lab = str(pno)
        d.text((x, y + thumb_h + 7), lab, fill=(60, 48, 38), font=f_lab_b)
    sheet.save(str(PREVIEW_DIR / "preview_contact_sheet.png"))
    info["contact_sheet_px"] = [W, H]
    info["contact_sheet_pages"] = n
    doc.close()
    return info


def verify(data, qa, ctx, pdfinfo):
    import cv2
    import numpy as np
    import pymupdf

    checks = []

    def add(name, ok, detail):
        checks.append({"name": name, "ok": bool(ok), "detail": detail})

    # 1) 메뉴 수 — 2026-12-19 3차 수정: 전체 메뉴 리스트 아웃 2종(스타워드 포티스, 카발란 솔리스트 포트)을
    #    빼고 고유 199종(201 - 2). 한정판(limited) 장에 5종을 중복 수록한다.
    all_src_items = data["items"]
    src_items = [it for it in all_src_items if it["id"] not in EXCLUDE_ITEM_IDS]
    src_ids = [it["id"] for it in src_items]
    src_by_id = {it["id"]: it for it in src_items}
    got_ids = qa.get("itemIds", [])
    uniq_got = sorted(set(got_ids))
    missing = sorted(set(src_ids) - set(got_ids))
    extra = sorted(set(got_ids) - set(src_ids))
    id_freq = Counter(got_ids)
    dup_ids = sorted([i for i, n in id_freq.items() if n > 1])
    expected_dup = sorted(LIMITED_EXTRA_IDS)
    add("메뉴 id 전수 (고유 199/199, DOM)",
        len(uniq_got) == len(src_ids) and not missing and not extra and dup_ids == expected_dup
        and len(src_items) == 199 and not (set(EXCLUDE_ITEM_IDS) & set(got_ids)),
        {"menu_json": len(all_src_items), "excluded": sorted(EXCLUDE_ITEM_IDS), "expected_unique": len(src_ids),
         "rendered_nodes": len(got_ids), "unique_rendered": len(uniq_got),
         "missing": missing[:10], "extra": extra[:10], "duplicated_only_in_limited": dup_ids})
    by_sec = Counter(it["section"] for it in src_items)
    got_sec = qa.get("sectionCounts", {})
    expect_sec = dict(by_sec)
    expect_sec["limited"] = len(LIMITED_SECTION_IDS)   # 한정판 장 = 기존 1종 + 중복 5종 = 6종
    sec_diff = {s: [expect_sec.get(s, 0), got_sec.get(s, 0)] for s in set(expect_sec) | set(got_sec)
                if expect_sec.get(s, 0) != got_sec.get(s, 0)}
    add("섹션별 메뉴 수", not sec_diff,
        {"diff": sec_diff, "sections": len(expect_sec),
         "limited": {"menu_json": by_sec.get("limited", 0), "allowed_duplicated": len(LIMITED_EXTRA_IDS),
                     "rendered": got_sec.get("limited", 0)}})

    # 2) PDF 쪽수/크기
    add("PDF 쪽수 = DOM 페이지 수", pdfinfo["pdf_pages"] == qa.get("totalPages"),
        {"pdf_pages": pdfinfo["pdf_pages"], "dom_total": qa.get("totalPages")})
    w, h = pdfinfo["pdf_pt"]
    add("쪽 크기 A4 (595.3 x 841.9 pt)", abs(w - 595.3) < 1.0 and abs(h - 841.9) < 1.0, pdfinfo["pdf_pt"])

    # 3) 넘침/경고
    add("글자 상자 넘침 0", not qa.get("overflow"), {"overflow": qa.get("overflow", [])[:8],
                                                 "count": len(qa.get("overflow", []))})
    add("페이지 나눔 경고 0", not qa.get("warnings") and not ctx["qa"]["warnings"],
        {"js": qa.get("warnings", []), "py": ctx["qa"]["warnings"]})

    # 4) PDF 글자 추출로 이름 전수 확인
    doc = pymupdf.open(str(HERE / PDF_NAME))
    alltxt = "".join(p.get_text() for p in doc)
    flat = re.sub(r"\s+", "", alltxt)
    miss_txt = []
    for it in src_items:
        nm = clean((it.get("ko") or {}).get("name") or it.get("name"))
        if re.sub(r"\s+", "", nm) not in flat:
            miss_txt.append(it["id"])
    add("PDF 텍스트에서 메뉴 이름 전수 검색", not miss_txt,
        {"checked": len(src_items), "not_found": miss_txt[:12], "not_found_count": len(miss_txt)})

    # 4-b) 3차 수정 2번: 전체 메뉴 리스트 아웃 2종이 PDF 글자와 DOM 어디에도 없다
    excl_hits = {}
    for eid, ename in EXCLUDE_ITEM_IDS.items():
        key = re.sub(r"\s+", "", ename.split("[")[0])
        excl_hits[eid] = {"in_pdf": key in flat, "in_dom": eid in got_ids,
                          "name_ko": clean((next((it for it in all_src_items if it["id"] == eid), {}).get("ko") or {}).get("name") or "")}
    add("전체 제외 2종(스타워드 포티스·카발란 솔리스트 포트) PDF·DOM 0건",
        all((not v["in_pdf"]) and (not v["in_dom"]) for v in excl_hits.values()) and len(excl_hits) == 2,
        excl_hits)

    # 5) QR 판독 (표지 300dpi)
    pix = doc[0].get_pixmap(dpi=300)
    img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)[:, :, :3].copy()
    img_bgr = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
    det = cv2.QRCodeDetector()
    ok, decoded, pts, _ = det.detectAndDecodeMulti(img_bgr)
    vals = [d for d in (decoded if ok else []) if d]
    add("표지 QR 판독 (300dpi)", vals == [SITE_URL] or (len(vals) >= 1 and all(v == SITE_URL for v in vals)),
        {"found": len(vals), "values": sorted(set(vals)), "expected": SITE_URL,
         "modules": "29x29 + 4 module quiet zone"})

    # 6) 대분류 쪽 나눔 검수 (2026-12-19 지훈 님 확정 7가지 규칙)
    #    카테고리 순서: 베스트 → 시그니처 → 하이볼 → 논알콜 → 롱 → 숏 → 맥주 → 와인
    #              → 위스키(표지 + 하위 6개 소분류) → 스피릿 & 전통주(표지 + 하위 5개 소분류)
    #              → 테이스팅 세트 → 커피 → 사이드 메뉴 → 일본 스피릿 셀렉션(EVENT)
    CATS = [
        ("베스트 콜렉션", ["best"], "best-head", None),
        ("시그니처 칵테일", ["signature"], "sec-head", None),
        ("하이볼", ["highball"], "sec-head", None),
        ("논알콜 칵테일", ["mocktail"], "sec-head", None),
        ("롱 드링크", ["long"], "sec-head", None),
        ("숏 드링크", ["short"], "sec-head", None),
        ("맥주", ["beer"], "sec-head", None),
        ("와인", ["wine"], "sec-head", None),
        ("위스키", ["blended", "single_malt", "single_malt_other", "bourbon", "rye", "limited"], "grp-head", "whisky"),
        ("스피릿 & 전통주", ["cognac", "rum", "tequila", "vodka", "traditional"], "grp-head", "spirits"),
        ("위스키 테이스팅 세트", ["tasting_set"], "sec-head", None),
        ("커피", ["coffee"], "sec-head", None),
        ("사이드 메뉴", ["food"], "sec-head", None),
        ("일본 스피릿 셀렉션", ["event"], "sec-head", None),
    ]
    sec_pages = qa.get("secPages", {})
    pages_by_no = {p["page"]: p for p in qa.get("pages", [])}
    page_starts = {ps["page"]: ps for ps in qa.get("pageStarts", [])}
    col_starts = qa.get("colStarts", [])
    sec_to_cat = {s: name for name, secs, _, _ in CATS for s in secs}
    cat_pages = {}
    start_bad = []
    cat_order = []
    for name, secs, head_cls, gid in CATS:
        arr = sorted(set(pg for s in secs for pg in sec_pages.get(s, [])))
        cat_pages[name] = arr
        if not arr:
            start_bad.append({"category": name, "reason": "no pages"})
            continue
        cat_order.append(min(arr))
        first = arr[0]
        ps = page_starts.get(first, {})
        # 1) 카테고리 페이지는 끊기지 않는다 (연속)
        if arr != list(range(arr[0], arr[-1] + 1)):
            start_bad.append({"category": name, "reason": "not contiguous", "pages": arr})
        # 2) 첫 쪽 왼쪽 단 맨 위가 이 카테고리의 머리 블록이다
        if head_cls not in (ps.get("cls") or ""):
            start_bad.append({"category": name, "reason": "first block is not head", "page": first, "first": ps})
        if head_cls == "sec-head" and ps.get("sec") not in secs:
            start_bad.append({"category": name, "reason": "head sec mismatch", "page": first, "first": ps})
        if head_cls == "grp-head" and ps.get("group") != gid:
            start_bad.append({"category": name, "reason": "group head mismatch", "page": first, "first": ps})
        if head_cls != "best-head" and not ps.get("newpage"):
            start_bad.append({"category": name, "reason": "newpage attr missing", "page": first})
    # 3) 한 쪽에 서로 다른 대분류가 섞이지 않는다
    mixed = []
    for p in qa.get("pages", []):
        cats = sorted(set(sec_to_cat.get(s, "?") for s in p.get("sections", [])))
        if len(cats) > 1:
            mixed.append({"page": p["page"], "cats": cats})
    # 4) 카테고리 시작 쪽 번호가 목차 순서대로 올라간다
    order_ok = cat_order == sorted(cat_order)
    add("대분류 카테고리마다 새 쪽에서 시작 (섞임 0, 꼬냑부터 새 장 포함)",
        not start_bad and not mixed and order_ok,
        {"start_problems": start_bad, "mixed_pages": mixed, "order_ok": order_ok,
         "category_pages": {k: ([v[0], v[-1]] if v else None) for k, v in cat_pages.items()}})

    # 목차 데이터 검수: 꼬냑 이하는 위스키 하위(children)에서 빠지고 독립 대분류 group:spirits 로
    toc_pages_out = qa.get("tocPages", {})
    add("목차: 꼬냑 이하 5개 소분류는 스피릿 & 전통주 독립 대분류로 표기",
        "group:spirits" in toc_pages_out and toc_pages_out.get("group:spirits", "–") != "–"
        and all(toc_pages_out.get(s, "–") != "–" for s in ["cognac", "rum", "tequila", "vodka", "traditional"])
        and "group:whisky" in toc_pages_out,
        {"toc_pages": {k: v for k, v in toc_pages_out.items() if k in ("group:whisky", "group:spirits", "cognac", "rum", "tequila", "vodka", "traditional", "blended", "single_malt", "single_malt_other", "bourbon", "rye", "limited")}})

    # 6-b) 규칙 2: 시그니처·논알콜은 두 단 높이를 맞추지 않고 왼쪽 단부터 채운다
    fill_by_page = {p["page"]: p for p in qa.get("pages", [])}
    balance_bad = []
    balance_detail = {}
    for sid in ("signature", "mocktail"):
        balance_detail[sid] = []
        for pg_no in sec_pages.get(sid, []):
            fp = fill_by_page.get(pg_no, {})
            cols = fp.get("cols") or []
            balance_detail[sid].append({"page": pg_no, "cols": cols, "items": fp.get("items")})
            if len(cols) >= 2 and cols[1] > 0:
                # 왼쪽 단은 끝까지 차고(≥ 0.85), 오른쪽 단은 남는 것만 (< 왼쪽)
                if cols[0] < 0.85 or cols[1] >= cols[0]:
                    balance_bad.append({"sec": sid, "page": pg_no, "cols": cols})
            elif len(cols) >= 2 and cols[1] == 0 and cols[0] < 0.85:
                balance_bad.append({"sec": sid, "page": pg_no, "cols": cols, "reason": "left not full"})
    add("규칙 2: 시그니처·논알콜 왼쪽 단부터 채움 (두 단 높이 맞춤 없음)",
        not balance_bad, {"detail": balance_detail, "bad": balance_bad})

    # 6-c) 규칙 3: 위스키 장의 소분류는 바뀔 때마다 새 단 맨 위에서 시작 (스피릿 & 전통주는 2026-12-19 수정으로 강제 전환 해제)
    WHISKY_SECS = ["blended", "single_malt", "single_malt_other", "bourbon", "rye", "limited"]
    SPIRITS_SECS = ["cognac", "rum", "tequila", "vodka", "traditional"]
    newcol_secs = WHISKY_SECS[1:]
    mid_bad = [h for h in qa.get("secHeadsMidCol", []) if h.get("sec") in newcol_secs]
    not_top = [s for s in newcol_secs
               if not any((c.get("sec") == s and "sec-head" in (c.get("cls") or "")) for c in col_starts)]
    add("규칙 3: 위스키 소분류가 바뀔 때마다 새 단 맨 위에서 시작",
        not mid_bad and not not_top,
        {"newcol_sections": newcol_secs, "mid_column_heads": mid_bad, "missing_column_start": not_top,
         "group_col_starts": [c for c in col_starts if c.get("sec") in SPIRIT_SECTIONS or c.get("group")]})

    # 6-c-2) 스피릿 & 전통주: 9종 5개 소분류가 한 페이지에 (단 강제 전환 data-newcol 없음, 왼쪽 단부터 자연 흐름)
    spirits_pages = sorted(set(pg for s in SPIRITS_SECS for pg in sec_pages.get(s, [])))
    sp_head_attrs = [h for h in qa.get("secHeadAttrs", []) if h.get("sec") in SPIRITS_SECS]
    sp_newcol = [h for h in sp_head_attrs if h.get("newcol")]
    sp_grp_pages = qa.get("groupPages", {}).get("spirits", [])
    add("스피릿 & 전통주: 꼬냑·럼·데킬라·보드카·전통주 9종이 한 페이지에 (단 강제 전환 없음)",
        len(spirits_pages) == 1 and len(sp_grp_pages) == 1 and not sp_newcol
        and all(s in [h.get("sec") for h in sp_head_attrs] for s in SPIRITS_SECS),
        {"pages": spirits_pages, "group_pages": sp_grp_pages, "group_secs": [h.get("sec") for h in sp_head_attrs],
         "newcol_attrs": sp_newcol,
         "fill": [fill_by_page.get(p, {}).get("cols") for p in spirits_pages],
         "items": [fill_by_page.get(p, {}).get("items") for p in spirits_pages],
         "sections": [fill_by_page.get(p, {}).get("sections") for p in spirits_pages]})

    # 6-d) 규칙 4·5: 테이스팅 세트·커피 = 1단 풀폭 한 장
    single_bad = []
    for sid in ("tasting_set", "coffee"):
        arr = sec_pages.get(sid, [])
        if len(arr) != 1:
            single_bad.append({"sec": sid, "pages": arr, "reason": "not one page"})
        for pg_no in arr:
            fp = fill_by_page.get(pg_no, {})
            if fp.get("ncols") != 1:
                single_bad.append({"sec": sid, "page": pg_no, "ncols": fp.get("ncols")})
    add("규칙 4·5: 테이스팅 세트·커피 1단 풀폭 한 장",
        not single_bad,
        {"bad": single_bad, "pages": {"tasting_set": sec_pages.get("tasting_set", []), "coffee": sec_pages.get("coffee", [])},
         "fill": {"tasting_set": [fill_by_page.get(p, {}).get("cols") for p in sec_pages.get("tasting_set", [])],
                  "coffee": [fill_by_page.get(p, {}).get("cols") for p in sec_pages.get("coffee", [])]}})

    # 6-e) 규칙 6·7: 실물 사진
    photos = qa.get("photos", [])
    photo_bad = [p for p in photos if not p.get("ok")]
    food_photos = [p for p in photos if p.get("sec") == "food"]
    event_photos = [p for p in photos if p.get("sec") == "event"]
    add("규칙 6: 사이드 메뉴 실물 사진 6종 한 장",
        not photo_bad and len(food_photos) == 6 and len(sec_pages.get("food", [])) == 1,
        {"food_pages": sec_pages.get("food", []), "food_photo_count": len(food_photos),
         "photos": [{"src": p["src"], "item": p["item"], "w": p["w"], "h": p["h"]} for p in food_photos],
         "broken": photo_bad})

    # 6-f) 사진 무크롭: 10장 모두 object-fit:contain, 상자(매팅 캔버스) 안에 원본 비율 그대로 다 들어간다 (잘림 0)
    cover_css = CSS.count("object-fit:cover") + CSS.count("object-fit: cover")
    photo_crop_bad = [p for p in photos if (p.get("fit") != "contain") or p.get("clipped") or not p.get("ok")]
    add("사진 무크롭 (10장 object-fit:contain, 잘림 0)",
        not photo_crop_bad and len(photos) == 10 and cover_css == 0,
        {"photos": len(photos), "css_cover_count": cover_css,
         "bad": [{"src": p.get("src"), "fit": p.get("fit"), "clipped": p.get("clipped")} for p in photo_crop_bad],
         "detail": [{"src": p.get("src"), "natural": [p.get("w"), p.get("h")], "fit": p.get("fit"),
                     "drawnPx": p.get("drawnPx"), "mediaPx": p.get("mediaPx"), "clipped": p.get("clipped")} for p in photos]})

    # 7) 이벤트 페이지(EVENT 표기) 검수 — PDF 글자에서 확인
    ev_pages = sec_pages.get("event", [])
    ev_text = ""
    for pg_no in ev_pages:
        if 1 <= pg_no <= doc.page_count:
            ev_text += doc[pg_no - 1].get_text()
    ev_has = ("EVENT" in ev_text) and ("이벤트" in ev_text)
    add("규칙 7: 일본 스피릿 셀렉션 EVENT 표기·사진·한 장",
        ev_has and len(ev_pages) == 1 and len(event_photos) >= 1 and not photo_bad,
        {"pages": ev_pages, "event_and_badge_in_pdf": ev_has, "event_photo_count": len(event_photos),
         "photos": [{"src": p["src"], "item": p["item"], "kind": p["kind"]} for p in event_photos], "broken": photo_bad})

    # 8) 한정판 위스키 장 중복 수록 검증 — 2026-12-19 3차 수정 (IMG_1846 빨간 형광펜)
    #    한정판 장(15쪽)에는 6종(기존 1종 + 다른 분류의 한정판 5종)만 순서대로 실린다.
    #    빠진 7종(LIMITED_REMOVED_EXTRA_IDS)은 한정판 장에서만 빠지고 원래 분류에는 한 번씩 남는다.
    lim_pages = sec_pages.get("limited", [])
    lim_text = "".join(doc[p - 1].get_text() for p in lim_pages if 1 <= p <= doc.page_count)
    lim_flat = re.sub(r"\s+", "", lim_text)
    idx0 = got_ids.index(LIMITED_SECTION_IDS[0]) if LIMITED_SECTION_IDS[0] in got_ids else -1
    lim_block = got_ids[idx0: idx0 + len(LIMITED_SECTION_IDS)] if idx0 >= 0 else []
    lim_block_ok = lim_block == LIMITED_SECTION_IDS
    lim_names_missing = [
        iid for iid in LIMITED_SECTION_IDS
        if re.sub(r"\s+", "", clean((src_by_id[iid].get("ko") or {}).get("name") or src_by_id[iid]["name"])) not in lim_flat
    ]
    lim_note_ok = re.sub(r"\s+", "", LIMITED_NOTE) in lim_flat
    lim_dup_ok = all(id_freq.get(i) == 2 for i in LIMITED_EXTRA_IDS)
    orig_sections_kept = all(got_sec.get(src_by_id[i]["section"], 0) == by_sec.get(src_by_id[i]["section"], -1)
                             for i in LIMITED_EXTRA_IDS)
    add("한정판 위스키 6종만 수록 (원래 분류에도 유지)",
        len(lim_pages) >= 1 and len(LIMITED_SECTION_IDS) == 6 and lim_block_ok and not lim_names_missing
        and lim_note_ok and lim_dup_ok and orig_sections_kept and got_sec.get("limited") == 6,
        {"limited_pages": lim_pages, "limited_section_ids": len(LIMITED_SECTION_IDS),
         "limited_ids": LIMITED_SECTION_IDS,
         "dom_order_ok": lim_block_ok, "dup_each_twice": lim_dup_ok,
         "original_sections_kept": orig_sections_kept, "note_in_pdf": lim_note_ok, "note": LIMITED_NOTE,
         "names_not_found_on_limited_page": lim_names_missing,
         "original_sections": {i: src_by_id[i]["section"] for i in LIMITED_EXTRA_IDS},
         "fill": [fill_by_page.get(p, {}).get("cols") for p in lim_pages],
         "items": [fill_by_page.get(p, {}).get("items") for p in lim_pages]})

    rem_once = all(id_freq.get(i) == 1 for i in LIMITED_REMOVED_EXTRA_IDS)
    rem_sec_kept = all(got_sec.get(src_by_id[i]["section"], 0) == by_sec.get(src_by_id[i]["section"], -1)
                       for i in LIMITED_REMOVED_EXTRA_IDS if i in src_by_id)
    rem_on_lim_page = [i for i in LIMITED_REMOVED_EXTRA_IDS if i in lim_block]
    rem_in_pdf = [i for i in LIMITED_REMOVED_EXTRA_IDS
                  if i in src_by_id and re.sub(r"\s+", "", clean((src_by_id[i].get("ko") or {}).get("name") or src_by_id[i]["name"])) in flat]
    add("한정판 장에서만 뺀 7종: 한정판 페이지 0건, 원래 분류에만 1번씩 유지",
        len(LIMITED_REMOVED_EXTRA_IDS) == 7 and rem_once and rem_sec_kept and not rem_on_lim_page
        and len(rem_in_pdf) == 7,
        {"removed_from_limited_only": LIMITED_REMOVED_EXTRA_IDS, "each_appears_once": rem_once,
         "original_sections_kept": rem_sec_kept, "still_on_limited_page": rem_on_lim_page,
         "still_found_in_pdf_text": len(rem_in_pdf),
         "original_sections": {i: src_by_id[i]["section"] for i in LIMITED_REMOVED_EXTRA_IDS if i in src_by_id}})

    # 9) 3차 수정 4번 (IMG_1847): 커피 → 티 메뉴 밑 티 종류 3줄 삭제, 첫 문장만 남김
    tea = qa.get("teaItem") or {}
    tea_descs = tea.get("descs") or []
    tea_sentence = "여러가지 티가 준비 되어 있습니다. 원하시는 티가 있으면 알려주세요 :)"
    tea_page_text = "".join(doc[p - 1].get_text() for p in sec_pages.get("coffee", []) if 1 <= p <= doc.page_count)
    tea_page_flat = re.sub(r"\s+", "", tea_page_text)
    tea_banned = ["스칼렛", "피치우롱", "문라이트", "라벤더민트", "얼그레이라벤더", "유즈피치", "[유기농", "유기농라벤더"]
    tea_hits = [b for b in tea_banned if b in tea_page_flat]
    add("커피 → 티 메뉴: 티 종류 3줄·티 이름 0건, 첫 문장만 남음",
        len(tea_descs) == 1 and tea_descs[0] == tea_sentence and not tea.get("note")
        and not tea_hits and re.sub(r"\s+", "", tea_sentence) in tea_page_flat,
        {"cf_tea_descs_in_dom": tea_descs, "cf_tea_note_in_dom": tea.get("note"),
         "banned_hits_on_coffee_page": tea_hits,
         "lines_suppressed": [x for x in ctx["qa"]["lines_suppressed"] if x["id"] == "cf-tea"],
         "note_suppressed": ctx["qa"].get("notes_suppressed")})

    # 10) 3차 수정 5번 (IMG_1848·1849): 발치에는 오른쪽 페이지 번호만. 기준 문구·주소 0건.
    ft = qa.get("footTexts") or []
    total_pg = qa.get("totalPages")
    foot_bad = [{"idx": i + 2, "text": t} for i, t in enumerate(ft) if t != f"{i + 2} / {total_pg}"]
    note_hits = {k: (k in alltxt) for k in ["가격은 원", "인쇄 메뉴판 기준", "2026년 11월 2일"]}
    url_in_foot = [t for t in ft if "woodentamper.github.io" in t]
    url_pages = [i + 1 for i, p in enumerate(doc) if "woodentamper.github.io/bar-menu" in p.get_text().replace("\n", "") or "woodentamper.github.io/bar-menu" in re.sub(r"\s+", "", p.get_text())]
    add("발치: 모든 본문 쪽 오른쪽 페이지 번호(N / 20)만, 기준 문구·주소 0건",
        len(ft) == total_pg - 1 and not foot_bad and not url_in_foot and not any(note_hits.values()),
        {"footers": len(ft), "expected": total_pg - 1, "bad": foot_bad[:6],
         "note_phrase_hits_in_pdf": note_hits, "url_in_footer": url_in_foot,
         "url_still_in_pdf_pages(표지 QR 설명)": url_pages})

    # 10-b) 표지 범례: 왼쪽 ★ 추천 메뉴 ◆ 소주 1잔과 같은 강도만 남고 기준 문구 삭제
    legend = qa.get("coverLegendText") or ""
    legend_ok = ("추천 메뉴" in legend and "소주 1잔과 같은 강도" in legend
                 and "가격은 원" not in legend and "기준" not in legend)
    add("표지 하단 범례: 추천·강도만 남고 기준 문구 삭제", legend_ok, {"legend_text": legend})

    # 10-c) 3차 수정 1번 (IMG_1845): 표지 QR 박스가 주소 줄과 하단 경계선 사이 정중앙보다 약간 위
    cqb = qa.get("coverQrBox") or {}
    ratio = cqb.get("aboveMidRatio")
    qr_pos_ok = bool(cqb) and cqb.get("belowContact") and cqb.get("aboveFrameBottom") \
        and ratio is not None and 0.02 <= ratio <= 0.20
    add("표지 QR 박스: 주소 줄 아래·하단 경계선 위, 정중앙보다 약간 위(20% 이내)",
        qr_pos_ok, {**cqb, "rule": "0.02 <= aboveMidRatio <= 0.20"})

    doc.close()

    # 참고용: 휑한 쪽 / 한 칸뿐인 단 (규칙 3·4·5·6 때문에 생기는 빈 칸은 합치지 않고 보고만 한다)
    thin_tails = []
    sparse_pages = []
    thin_cols = []
    for name, secs, _, _ in CATS:
        arr = cat_pages[name]
        if not arr:
            continue
        last = arr[-1]
        pg = pages_by_no.get(last, {})
        fills = pg.get("cols") or []
        items = pg.get("items") or []
        if max(fills or [0]) < 0.55:
            sparse_pages.append({"category": name, "page": last, "cols": fills, "items": items})
        if len(fills) >= 2:
            for ci, n in enumerate(items):
                if n == 1:
                    thin_cols.append({"category": name, "page": last, "col": ci + 1, "cols": fills})
    add("섹션 제목이 쪽/단 끝에 홀로 남은 곳 0", not qa.get("orphanHeads"), {"orphan": qa.get("orphanHeads", [])})


    # 7) 새로 쓴 크롬 문구의 가운데 온점
    dot_in_new = len(re.findall(r"\s[·•]\s", CSS)) + len(re.findall(r"\s[·•]\s", JS)) + len(re.findall(r"\s[·•]\s", HTML_TPL))
    add("생성 문구(CSS/JS/템플릿)에 띄어 쓴 가운데 온점 0", dot_in_new == 0, {"count": dot_in_new})

    summary = {
        "menu_json_items": len(all_src_items),
        "excluded_items": sorted(EXCLUDE_ITEM_IDS),
        "expected_unique_items": len(src_items),
        "menu_json_sections": len(data["sections"]),
        "rendered_items": len(got_ids),
        "unique_rendered_items": len(uniq_got),
        "duplicated_items": dup_ids,
        "missing_items": missing,
        "extra_items": extra,
        "best_items": qa.get("bestCount"),
        "total_pages": qa.get("totalPages"),
        "body_pages": qa.get("bodyPages"),
        "pdf": pdfinfo,
        "colSize_mm_approx": qa.get("colSize"),
        "page_fill": [{"page": p["page"], "ncols": p.get("ncols"), "cols": p["cols"], "items": p.get("items", []), "sections": p["sections"]} for p in qa.get("pages", [])],
        "category_pages": {k: ([v[0], v[-1]] if v else None) for k, v in cat_pages.items()},
        "toc_pages": qa.get("tocPages", {}),
        "thin_columns": thin_cols,
        "sparse_pages": sparse_pages,
        "photos": ctx.get("photos", []),
        "photos_rendered": qa.get("photos", []),
        "col_starts": qa.get("colStarts", []),
        "dot_count_in_rendered_text": qa.get("dotCount"),
        "dot_samples": qa.get("dotSamples", []),
        "foot_texts": qa.get("footTexts"),
        "cover_qr_box": qa.get("coverQrBox"),
        "checks": checks,
        "data_notes": {
            "lines_truncated": ctx["qa"]["lines_truncated"],
            "lines_suppressed": ctx["qa"]["lines_suppressed"],
            "lines_meta_skipped": ctx["qa"]["lines_meta_skipped"],
            "notes_skipped": ctx["qa"]["notes_skipped"],
            "notes_suppressed": ctx["qa"].get("notes_suppressed"),
            "python_warnings": ctx["qa"]["warnings"],
            "js_warnings": qa.get("warnings", []),
        },
        "generated_at": datetime.now().isoformat(timespec="seconds"),
    }
    return summary


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--menu", default=str(DEFAULT_MENU))
    ap.add_argument("--no-preview", action="store_true")
    args = ap.parse_args()

    menu_path = Path(args.menu)
    data = load_menu(menu_path)
    ctx = build_ctx(data)
    stats = build_html(data, ctx)
    print("HTML:", HERE / HTML_NAME, {k: v for k, v in stats.items() if k != "sec_titles"})
    qa = render_pdf()
    pdfinfo = render_previews(qa, stats.get("sec_titles")) if not args.no_preview else {"pdf_pages": qa.get("totalPages")}
    if not args.no_preview:
        summary = verify(data, qa, ctx, pdfinfo)
        (PREVIEW_DIR / "qa_report.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
        print("\n== QA ==")
        for c in summary["checks"]:
            print(("PASS " if c["ok"] else "FAIL ") + c["name"], "|", json.dumps(c["detail"], ensure_ascii=False)[:300])
        print("pages:", summary["total_pages"], "items:", summary["rendered_items"], "(unique", summary["unique_rendered_items"], "/", summary["menu_json_items"], ") dup:", len(summary["duplicated_items"]))
        print("sparse pages:", summary["sparse_pages"])
        print("thin columns:", summary["thin_columns"])
        print("category pages:", summary["category_pages"])
        print("page fill:", [(p["page"], p["cols"], "/".join(p["sections"])[:30]) for p in summary["page_fill"]])
        print("data notes:", json.dumps(summary["data_notes"], ensure_ascii=False)[:1200])
        if any(not c["ok"] for c in summary["checks"]):
            sys.exit(2)


if __name__ == "__main__":
    main()
