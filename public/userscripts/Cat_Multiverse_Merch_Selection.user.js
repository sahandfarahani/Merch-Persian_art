// ==UserScript==
// @name         Cat Multiverse - Select Merch Rows for Import
// @namespace    https://catmultiverse.pages.dev/
// @version      1.6.0
// @description  Strongly detect design/product rows, reliably select children of selected designs as they expand, and export selected Merch rows for Cat Multiverse Manager.
// @updateURL    https://persian-fine-arts-assets.pages.dev/userscripts/Cat_Multiverse_Merch_Selection.user.js
// @downloadURL  https://persian-fine-arts-assets.pages.dev/userscripts/Cat_Multiverse_Merch_Selection.user.js
// @match        https://merch.amazon.com/*
// @match        https://merch.amazon.co.uk/*
// @match        https://merch.amazon.de/*
// @match        https://merch.amazon.fr/*
// @match        https://merch.amazon.it/*
// @match        https://merch.amazon.es/*
// @match        https://merch.amazon.co.jp/*
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  const PANEL_ID = "cm-merch-selection-panel";
  const MARKER = "data-cm-merch-selector";
  const MARKETPLACES = new Set(["com", "co.uk", "de", "fr", "it", "es", "co.jp"]);
  const MARKETPLACE_CURRENCIES = { com: "USD", "co.uk": "GBP", de: "EUR", fr: "EUR", it: "EUR", es: "EUR", "co.jp": "JPY" };
  const STATUS_WORDS = ["live", "pending", "under review", "rejected", "processing", "removed", "draft", "terminated"];

  if (window.top !== window.self || document.getElementById(PANEL_ID)) return;

  const style = document.createElement("style");
  style.textContent = `
    .cm-merch-choice { display:inline-flex; align-items:center; gap:4px; margin-right:6px; padding:2px 4px; border:1px solid #64748b; border-radius:4px; background:#fff; color:#0f172a; font:12px/1.2 Arial,sans-serif; vertical-align:middle; position:relative; z-index:2147483000; }
    .cm-merch-choice input { margin:0; }
    .cm-merch-kind { max-width:86px; font:11px Arial,sans-serif; }
    .cm-merch-selected-row { outline:2px solid #0f766e !important; outline-offset:-2px; }
    #cm-merch-selection-panel { position:fixed; right:16px; bottom:16px; z-index:2147483647; width:390px; max-width:calc(100vw - 24px); box-sizing:border-box; padding:12px; border:1px solid #334155; border-radius:9px; color:#f8fafc; background:#0f172a; box-shadow:0 6px 24px #0005; font:13px/1.4 Arial,sans-serif; }
    #cm-merch-selection-panel * { box-sizing:border-box; }
    #cm-merch-selection-panel .cm-title { font-weight:700; font-size:14px; margin-bottom:5px; }
    #cm-merch-selection-panel .cm-copy { color:#cbd5e1; margin-bottom:9px; }
    #cm-merch-selection-panel button { border:0; border-radius:5px; padding:8px 9px; margin:3px 3px 0 0; cursor:pointer; font-weight:700; }
    #cm-merch-selection-panel .cm-export { background:#5eead4; color:#042f2e; }
    #cm-merch-selection-panel .cm-refresh { background:#cbd5e1; color:#0f172a; }
    #cm-merch-selection-panel .cm-count { margin-top:8px; color:#99f6e4; }
    #cm-merch-selection-panel .cm-message { margin-top:7px; color:#fde68a; white-space:pre-wrap; max-height:140px; overflow:auto; }
    #cm-merch-selection-panel .cm-bulk-row { display:flex; flex-wrap:wrap; align-items:center; gap:4px; margin-top:5px; }
    #cm-merch-selection-panel .cm-bulk-type { padding:6px; border-radius:4px; border:1px solid #64748b; max-width:110px; }
    #cm-merch-selection-panel .cm-small { font-size:11px; padding:6px 7px; margin:0; }
    #cm-merch-selection-panel .cm-bulk-caption { color:#cbd5e1; font-size:11px; margin-top:6px; }
  `;
  document.documentElement.appendChild(style);

  function txt(node) {
    if (!node) return "";
    const clone = node.cloneNode(true);
    clone.querySelectorAll("button, input, select, textarea, script, style, svg, [data-cm-merch-selector]").forEach(el => el.remove());
    return (clone.innerText || clone.textContent || "").replace(/\s+/g, " ").trim();
  }

  function cellNodes(row) {
    return Array.from(row.querySelectorAll(":scope > td, :scope > [role='cell'], :scope > [role='gridcell']"));
  }

  function rowTable(row) {
    return row.closest("table,[role='grid']");
  }

  function headersFor(row) {
    const table = rowTable(row);
    if (!table) return [];
    const headerNodes = Array.from(table.querySelectorAll("thead th, thead [role='columnheader'], [role='rowgroup'] [role='columnheader']"));
    return headerNodes.map(n => txt(n));
  }

  function valueByHeader(row, pattern) {
    const cells = cellNodes(row);
    const headers = headersFor(row);
    if (!cells.length || !headers.length) return "";
    for (let i = 0; i < headers.length; i++) {
      if (pattern.test(headers[i] || "") && cells[i]) {
        const value = txt(cells[i]);
        if (value) return value;
      }
    }
    return "";
  }

  function allRowText(row) {
    return (row.innerText || row.textContent || "").replace(/\s+/g, " ").trim();
  }

  function rowLinks(row) {
    return Array.from(row.querySelectorAll("a[href]"));
  }

  function asinFromUrl(url) {
    const match = String(url || "").match(/\/(?:dp|gp\/product|product)\/([A-Z0-9]{10})(?:[/?#]|$)/i);
    return match ? match[1].toUpperCase() : "";
  }

  function marketplaceFromText(value) {
    const s = String(value || "").trim().toLowerCase();
    const exact = {
      "us": "com", "usa": "com", "amazon.com": "com", "www.amazon.com": "com", ".com": "com", "com": "com",
      "uk": "co.uk", "gb": "co.uk", "amazon.co.uk": "co.uk", "www.amazon.co.uk": "co.uk", ".co.uk": "co.uk", "co.uk": "co.uk",
      "de": "de", "amazon.de": "de", "www.amazon.de": "de", ".de": "de",
      "fr": "fr", "amazon.fr": "fr", "www.amazon.fr": "fr", ".fr": "fr",
      "it": "it", "amazon.it": "it", "www.amazon.it": "it", ".it": "it",
      "es": "es", "amazon.es": "es", "www.amazon.es": "es", ".es": "es",
      "jp": "co.jp", "ja": "co.jp", "amazon.co.jp": "co.jp", "www.amazon.co.jp": "co.jp", ".co.jp": "co.jp", "co.jp": "co.jp",
      "united states": "com", "united states of america": "com", "us marketplace": "com",
      "united kingdom": "co.uk", "great britain": "co.uk", "uk marketplace": "co.uk",
      "germany": "de", "france": "fr", "italy": "it", "spain": "es", "japan": "co.jp"
    };
    if (exact[s]) return exact[s];
    if (/\b(?:uk|gb)\b|amazon\.co\.uk|\.co\.uk\b/.test(s)) return "co.uk";
    if (/\b(?:jp|ja)\b|amazon\.co\.jp|\.co\.jp\b/.test(s)) return "co.jp";
    if (/amazon\.com\b|\b(?:us|usa)\b|\.com\b/.test(s)) return "com";
    for (const code of ["de", "fr", "it", "es"]) {
      if (new RegExp(`amazon\\.${code}\\b|\\.${code}\\b|^${code}$`).test(s)) return code;
    }
    return "";
  }

  function marketplaceFromPage() {
    const host = String(location.hostname || "").toLowerCase();
    if (/merch\.amazon\.co\.uk$/.test(host)) return "co.uk";
    if (/merch\.amazon\.co\.jp$/.test(host)) return "co.jp";
    const match = host.match(/merch\.amazon\.(com|de|fr|it|es)$/);
    return match ? match[1] : "";
  }

  function marketplaceForRow(row) {
    const dataMarket = ["data-marketplace", "data-mkt", "data-country", "data-store"]
      .map(name => row.getAttribute(name) || row.querySelector(`[${name}]`)?.getAttribute(name) || "")
      .find(Boolean) || "";
    const fromData = marketplaceFromText(dataMarket);
    if (fromData) return fromData;
    const headerValue = valueByHeader(row, /market(?:place)?|mkt|country|store/i);
    if (headerValue) {
      const parsed = marketplaceFromText(headerValue);
      if (parsed) return parsed;
    }
    for (const cell of cellNodes(row)) {
      const value = txt(cell);
      const parsed = marketplaceFromText(value);
      if (parsed) return parsed;
    }
    const url = rowLinks(row).map(a => a.href).find(h => /amazon\.(?:com|co\.uk|de|fr|it|es|co\.jp)/i.test(h));
    if (url) return marketplaceFromText(url);
    // Some Merch table layouts omit the marketplace column when filtered to one marketplace.
    return marketplaceFromPage();
  }

  function elementHints(element) {
    if (!element) return "";
    const className = typeof element.className === "string"
      ? element.className
      : (element.className && element.className.baseVal) || "";
    const bits = [
      element.getAttribute?.("aria-label"),
      element.getAttribute?.("title"),
      element.getAttribute?.("data-testid"),
      element.getAttribute?.("data-icon"),
      element.getAttribute?.("data-action"),
      element.getAttribute?.("aria-controls"),
      className,
    ];
    const svg = element.matches?.("svg") ? element : element.querySelector?.("svg");
    if (svg) {
      bits.push(
        svg.getAttribute("aria-label"),
        svg.getAttribute("title"),
        svg.getAttribute("data-testid"),
        svg.getAttribute("data-icon"),
        typeof svg.className === "string" ? svg.className : (svg.className?.baseVal || "")
      );
    }
    return bits.filter(Boolean).join(" ").toLowerCase();
  }

  function hasExpandControl(row) {
    // First use semantic labels/attributes. Amazon's icon markup varies between pages,
    // so also recognize common chevron/caret/arrow class names and icon-only controls.
    if (row.querySelector(
      "[aria-expanded], button[aria-label*='expand' i], button[aria-label*='collapse' i], button[title*='expand' i], button[title*='collapse' i], [data-testid*='expand' i], [data-testid*='accordion' i]"
    )) return true;

    const controls = Array.from(row.querySelectorAll("button, [role='button'], a, svg, [data-testid], [title], [aria-label]"));
    for (const control of controls) {
      const hints = elementHints(control);
      if (/(?:chevron|caret|disclosure|accordion|expand|collapse|arrow|toggle|show products|hide products)/i.test(hints)) {
        return true;
      }
      const rawGlyph = (control.innerText || control.textContent || "").trim();
      if (/^[›»▸▹⌄⌃⌄⌃▼▾▿▶⏷⏴]+$/.test(rawGlyph)) return true;
    }

    // On the Merch table, design rows commonly have an edit pencil plus a separate
    // expand-arrow icon; product rows commonly have only the edit icon. Treat two
    // icon-only action controls as the design-row fallback when icon labels are absent.
    const actionControls = Array.from(row.querySelectorAll("button, [role='button'], a"));
    const iconOnlyControls = actionControls.filter(control => {
      const labelText = (control.innerText || "").trim();
      return labelText.length < 4 && !!control.querySelector("svg, [class*='icon' i], [data-icon]");
    });
    return iconOnlyControls.length >= 2;
  }

  function hasDesignChevron(row) {
    // Current Merch design rows expose a separate disclosure icon. Product rows
    // have the edit control, but not this chevron. Prefer this strong marker over
    // broad text heuristics so design/product dropdowns start with the right type.
    return !!row.querySelector(
      ".sci-icon.chevron, .sci-chevron-down, .sci-chevron-up, [class~='chevron'], [class*='sci-chevron']"
    );
  }

  function hasProductListingMarkup(row) {
    // Amazon product listing rows contain a retail ASIN link and/or these stable
    // row-specific markers. This is more reliable than the marketplace text alone.
    if (row.querySelector("a.product-title[href], img.td-image, #status-column, [id='listing-title-with-asin']")) {
      return true;
    }
    return rowLinks(row).some(a => !!asinFromUrl(a.href));
  }

  function guessKind(row) {
    const text = allRowText(row).toLowerCase();
    if (!text || /^(?:select all|design title|product title|marketplace|status)$/.test(text)) return "ignore";

    // Specific current Amazon Merch markup first, generic fallbacks afterwards.
    if (hasDesignChevron(row)) return "design";
    if (hasProductListingMarkup(row)) return "product";
    if (/\b\d+\s+products?\b/.test(text)) return "design";
    if (hasExpandControl(row)) return "design";
    if (marketplaceForRow(row)) return "product";
    const headers = headersFor(row).join(" ").toLowerCase();
    if (/product/.test(headers)) return "product";
    if (/design/.test(headers) && !/product/.test(headers)) return "design";
    return "ignore";
  }

  function getRows() {
    const nodes = Array.from(document.querySelectorAll("table tbody tr, [role='rowgroup'] [role='row'], [role='grid'] [role='row']"));
    const unique = [];
    const seen = new Set();
    for (const row of nodes) {
      if (row.closest(`#${PANEL_ID}`) || row.querySelector("th, [role='columnheader']")) continue;
      if (seen.has(row) || !cellNodes(row).length) continue;
      if (row.getClientRects().length === 0) continue;
      seen.add(row);
      unique.push(row);
    }
    return unique;
  }

  // Keep row types and selections when Amazon rerenders a row after a control is
  // clicked. Keys use the intrinsic row identity (ASIN for products, title for designs)
  // rather than the DOM node, because Amazon frequently replaces DOM nodes on expansion.
  const persistedRowStates = new Map();
  // Row classifications explicitly changed by the user survive Amazon's DOM rerenders.
  // Automatically detected Design/Product rows are re-detected when their markup is
  // available, so an old heuristic value cannot keep a row classified incorrectly.
  const manualRowKindOverrides = new Map();
  // A direct click on a design expresses an intent to select its entire product
  // group, including product rows Amazon creates or reveals later when the design expands.
  // A manually clicked product is an explicit override, so later DOM mutations
  // won't unexpectedly re-check a product the user deliberately unchecked.
  const cascadeSelectedDesignKeys = new Set();
  const manualProductSelectionOverrides = new Set();
  const productParentDesignKeys = new Map();
  let selectionAnchorKey = null;

  function rowIdentityKey(row) {
    const links = rowLinks(row).map(a => a.href);
    const detectedKind = guessKind(row);
    // Prefer strong live markup detection over a cached hint from a previous DOM state.
    const intrinsicKind = (detectedKind === "design" || detectedKind === "product")
      ? detectedKind
      : (row.dataset.cmGuessedKind || detectedKind);
    const asin = asinForRow(row, links);
    const market = marketplaceForRow(row) || marketplaceFromPage();
    const title = cleanTitle(row, intrinsicKind === "design");
    if (intrinsicKind === "design" && title) return `design|${title.trim().toLocaleLowerCase()}`;
    if (asin) return `product|${market}|${asin.toUpperCase()}`;
    if (title) return `${intrinsicKind}|${market}|${title.trim().toLocaleLowerCase()}`;
    const fallback = cellNodes(row).map(cell => txt(cell)).join("|").trim().toLocaleLowerCase();
    return fallback ? `${intrinsicKind}|${market}|${fallback}` : "";
  }

  function persistRowState(row) {
    const key = rowIdentityKey(row);
    if (!key) return;
    const checkbox = row.querySelector(".cm-merch-check");
    const select = row.querySelector(".cm-merch-kind");
    if (!checkbox || !select) return;
    const previous = persistedRowStates.get(key) || {};
    persistedRowStates.set(key, {
      ...previous,
      checked: !!checkbox.checked,
      kind: select.value,
      kindManuallySet: manualRowKindOverrides.has(key),
    });
  }

  function rowKind(row) {
    return row.querySelector(".cm-merch-kind")?.value || row.dataset.cmKind || "ignore";
  }

  function setRowChecked(row, checked) {
    if (!row) return;
    const checkbox = row.querySelector(".cm-merch-check");
    if (!checkbox) return;
    checkbox.checked = !!checked;
    row.classList.toggle("cm-merch-selected-row", !!checked);
    persistRowState(row);
  }

  function visibleProductsForDesign(designRow) {
    const rows = getRows();
    const start = rows.indexOf(designRow);
    if (start < 0) return [];
    const designKey = rowIdentityKey(designRow);
    const products = [];
    for (let i = start + 1; i < rows.length; i++) {
      const row = rows[i];
      addSelector(row);
      const kind = rowKind(row);
      if (kind === "design") break;
      if (kind === "product") {
        const key = rowIdentityKey(row);
        if (designKey && key) productParentDesignKeys.set(key, designKey);
        products.push(row);
      }
    }
    return products;
  }

  function updateKnownProductStatesForDesign(designKey, checked) {
    if (!designKey) return;
    for (const [productKey, parentKey] of productParentDesignKeys.entries()) {
      if (parentKey !== designKey) continue;
      // A direct design action resets any per-product exceptions in that group.
      manualProductSelectionOverrides.delete(productKey);
      const prior = persistedRowStates.get(productKey) || {};
      persistedRowStates.set(productKey, { ...prior, checked: !!checked, kind: "product" });
    }
  }

  function syncProductParentsAndSelections() {
    const rows = getRows();
    rows.forEach(addSelector);
    let currentDesignRow = null;
    let currentDesignKey = "";

    for (const row of rows) {
      const kind = rowKind(row);
      const key = rowIdentityKey(row);
      if (kind === "design") {
        currentDesignRow = row;
        currentDesignKey = key;
        continue;
      }
      if (kind !== "product" || !currentDesignRow || !currentDesignKey || !key) continue;

      productParentDesignKeys.set(key, currentDesignKey);
      const parentCheckbox = currentDesignRow.querySelector(".cm-merch-check");
      const cascadeIsActive = !!parentCheckbox?.checked && cascadeSelectedDesignKeys.has(currentDesignKey);
      if (cascadeIsActive && !manualProductSelectionOverrides.has(key)) {
        setRowChecked(row, true);
      }
    }
  }

  function runCascadeSync() {
    getRows().forEach(addSelector);
    syncProductParentsAndSelections();
    updateCount();
  }

  let cascadeSyncTimer = null;
  function scheduleCascadeSync(withFollowUps = false) {
    if (cascadeSyncTimer !== null) clearTimeout(cascadeSyncTimer);
    cascadeSyncTimer = setTimeout(() => {
      cascadeSyncTimer = null;
      runCascadeSync();
    }, 140);

    // Merch can reveal existing rows via CSS/attribute changes or render them in
    // asynchronous batches. Recheck after the expand transition as well as after DOM
    // mutations, without overriding products the user manually unchecked.
    if (withFollowUps) {
      for (const delay of [0, 100, 280, 600, 1100]) {
        setTimeout(runCascadeSync, delay);
      }
    }
  }

  function applyRowSelection(row, checked) {
    const kind = rowKind(row);
    const key = rowIdentityKey(row);

    if (kind === "design") {
      // Calling the design checkbox directly means “select/deselect this group”.
      // Remember this intent while the group is collapsed and reset old child
      // overrides, so products rendered after expansion are selected consistently.
      const products = visibleProductsForDesign(row);
      if (key) {
        if (checked) cascadeSelectedDesignKeys.add(key);
        else cascadeSelectedDesignKeys.delete(key);
        updateKnownProductStatesForDesign(key, checked);
      }
      setRowChecked(row, checked);
      for (const productRow of products) setRowChecked(productRow, checked);
      return;
    }

    if (kind === "product" && key) manualProductSelectionOverrides.add(key);
    setRowChecked(row, checked);
  }

  function handleSelectionClick(event, row, checkbox) {
    // Checkbox click activation updates .checked before this handler runs. Read that
    // desired state, then apply it across the clicked row or the Shift-selected range.
    event.stopPropagation();
    const rows = getRows();
    rows.forEach(addSelector);
    const currentIndex = rows.indexOf(row);
    if (currentIndex < 0) return;
    const targetState = checkbox.checked;
    const anchorIndex = selectionAnchorKey
      ? rows.findIndex(candidate => rowIdentityKey(candidate) === selectionAnchorKey)
      : -1;

    if (event.shiftKey && anchorIndex >= 0) {
      const first = Math.min(anchorIndex, currentIndex);
      const last = Math.max(anchorIndex, currentIndex);
      // A range gesture acts only on the checkboxes in that range; it deliberately
      // doesn't start a design-to-products cascade. Product rows in the range become
      // explicit choices so DOM expansion/rerendering won't alter the range selection.
      for (let i = first; i <= last; i++) {
        const rangeRow = rows[i];
        const kind = rowKind(rangeRow);
        const key = rowIdentityKey(rangeRow);
        if (kind === "product" && key) manualProductSelectionOverrides.add(key);
        if (kind === "design" && key) cascadeSelectedDesignKeys.delete(key);
        setRowChecked(rangeRow, targetState);
      }
    } else {
      applyRowSelection(row, targetState);
    }
    selectionAnchorKey = rowIdentityKey(row);
    updateCount();
  }

  function addSelector(row) {
    const detectedKind = guessKind(row);

    // Amazon may keep the same row node around while its cells/controls change.
    // Refresh auto-detected type on already-instrumented rows instead of returning
    // early with a stale Design/Product value. Respect an explicit user override.
    if (row.hasAttribute(MARKER)) {
      const existingSelect = row.querySelector(".cm-merch-kind");
      if (!existingSelect) return;
      const existingKey = rowIdentityKey(row);
      row.dataset.cmGuessedKind = detectedKind;
      const manualKind = existingKey ? manualRowKindOverrides.get(existingKey) : null;
      if (manualKind) {
        existingSelect.value = manualKind;
      } else if (detectedKind === "design" || detectedKind === "product") {
        existingSelect.value = detectedKind;
      }
      row.dataset.cmKind = existingSelect.value;
      persistRowState(row);
      return;
    }
    const cells = cellNodes(row);
    const host = cells[0] || row;
    if (!host) return;

    const wrap = document.createElement("span");
    wrap.className = "cm-merch-choice";
    wrap.setAttribute(MARKER, "1");
    wrap.title = "Cat Multiverse import selection (this checkbox is added by your local userscript)";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "cm-merch-check";
    checkbox.setAttribute("aria-label", "Select row for Cat Multiverse import");
    // These controls are injected into Amazon's clickable table row. Stop their events
    // from reaching Amazon's row handler, which would expand/collapse the design.
    for (const eventName of ["pointerdown", "mousedown", "click", "dblclick", "keydown", "keyup"]) {
      checkbox.addEventListener(eventName, event => event.stopPropagation());
    }
    checkbox.addEventListener("click", event => handleSelectionClick(event, row, checkbox));

    const kind = document.createElement("select");
    kind.className = "cm-merch-kind";
    kind.setAttribute("aria-label", "Classify this row for Cat Multiverse import");
    for (const [value, label] of [["design", "Design"], ["product", "Product"], ["ignore", "Ignore"]]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      kind.appendChild(option);
    }
    row.dataset.cmGuessedKind = detectedKind;
    const identityKey = rowIdentityKey(row);
    const saved = identityKey ? persistedRowStates.get(identityKey) : null;
    const manualKind = identityKey ? manualRowKindOverrides.get(identityKey) : null;
    // The chevron is the strong Design marker; product-title/ASIN/status markup is
    // the strong Product marker. Those classifications win over old automatic state.
    const strongDetectedKind = detectedKind === "design" || detectedKind === "product";
    kind.value = manualKind || (strongDetectedKind ? detectedKind : (saved?.kind || detectedKind));
    checkbox.checked = saved ? !!saved.checked : false;

    const prefix = document.createTextNode("CM ");
    wrap.append(prefix, checkbox, kind);
    host.insertBefore(wrap, host.firstChild);
    row.setAttribute(MARKER, "1");
    row.dataset.cmKind = kind.value;
    row.classList.toggle("cm-merch-selected-row", !!checkbox.checked);

    // Stop row-level events without preventing the native dropdown from opening.
    for (const eventName of ["pointerdown", "mousedown", "click", "dblclick", "keydown", "keyup", "change"]) {
      kind.addEventListener(eventName, event => event.stopPropagation());
    }
    wrap.addEventListener("click", event => event.stopPropagation());
    kind.addEventListener("change", () => {
      row.dataset.cmKind = kind.value;
      const key = rowIdentityKey(row);
      if (key) manualRowKindOverrides.set(key, kind.value);
      // A type correction must not implicitly reselect rows. Only an intrinsically
      // detected design uses the design-to-products cascade when its checkbox is checked.
      if (kind.value === "design" && checkbox.checked && detectedKind === "design") {
        applyRowSelection(row, true);
      } else if (kind.value !== "design") {
        const key = rowIdentityKey(row);
        if (kind.value === "product" && key) manualProductSelectionOverrides.add(key);
      }
      persistRowState(row);
      updateCount();
    });
    persistRowState(row);
  }

  function descriptors() {
    return getRows().map((row, index) => {
      addSelector(row);
      const checkbox = row.querySelector(".cm-merch-check");
      const kindSelect = row.querySelector(".cm-merch-kind");
      return {
        row,
        index,
        checked: !!(checkbox && checkbox.checked),
        kind: kindSelect ? kindSelect.value : (row.dataset.cmKind || "ignore"),
      };
    });
  }

  function updateCount() {
    const rows = getRows();
    let checked = 0;
    let designs = 0;
    let products = 0;
    for (const row of rows) {
      if (!row.hasAttribute(MARKER)) addSelector(row);
      const check = row.querySelector(".cm-merch-check");
      const kind = row.querySelector(".cm-merch-kind")?.value;
      if (check?.checked) {
        checked++;
        if (kind === "design") designs++;
        if (kind === "product") products++;
      }
    }
    const count = document.querySelector(`#${PANEL_ID} .cm-count`);
    if (count) count.textContent = `Selected rows: ${checked} (${designs} design row(s), ${products} product row(s))`;
  }

  function sourceCells(row) {
    const cells = cellNodes(row);
    const headers = headersFor(row);
    const out = {};
    cells.forEach((cell, index) => {
      const header = String(headers[index] || `column_${index + 1}`).replace(/\s+/g, " ").trim();
      const value = txt(cell);
      if (header && value) out[header] = value;
    });
    out._cells = cells.map(cell => txt(cell));
    return out;
  }

  function dataAttr(row, names) {
    const nodes = [row, ...Array.from(row.querySelectorAll("[data-title], [data-name], [data-asin], [data-product-id], [data-marketplace], [data-mkt]"))];
    for (const node of nodes) {
      for (const name of names) {
        const value = node.getAttribute?.(name);
        if (value && value.trim()) return value.trim();
      }
    }
    return "";
  }

  function fieldFromCells(row, pattern) {
    const headers = headersFor(row);
    const cells = cellNodes(row);
    for (let i = 0; i < headers.length; i++) {
      if (pattern.test(headers[i] || "") && cells[i]) {
        const value = txt(cells[i]);
        if (value) return value;
      }
    }
    return "";
  }

  function cleanTitle(row, isDesign) {
    const names = isDesign
      ? ["data-title", "data-design-title", "data-name", "aria-label"]
      : ["data-product-title", "data-listing-title", "data-title", "data-name", "aria-label"];
    const dataTitle = dataAttr(row, names);
    if (dataTitle) {
      const cleaned = dataTitle.replace(/\b\d{1,4}\s+products?\b/i, "").replace(/\s+/g, " ").trim();
      if (cleaned.length > 3 && !/^(edit|delete|view|manage|details)$/i.test(cleaned)) return cleaned;
    }

    const byHeader = fieldFromCells(
      row,
      isDesign
        ? /^(?:design(?:\s*title)?|design\s*name|title|name)$/i
        : /^(?:product(?:\s*title)?|product\s*name|listing(?:\s*title)?|title|name|product)$/i
    );
    if (byHeader) return byHeader.replace(/\s+/g, " ").trim();

    const anchors = rowLinks(row).filter(a => !/\/edit|\/delete|\/manage|\/designs?(?:\/|$)/i.test(a.pathname));
    const linkText = anchors.map(a => txt(a)).find(t => t && !/^(edit|delete|view|manage|details)$/i.test(t));
    if (linkText) return linkText.replace(/\b\d{1,4}\s+products?\b/i, "").replace(/\s+/g, " ").trim();

    const cells = cellNodes(row).map(c => txt(c)).filter(Boolean);
    const statusRegex = new RegExp(`^(?:${STATUS_WORDS.join("|")})(?:\\s+.*)?$`, "i");
    const candidates = cells.filter(t => {
      if (statusRegex.test(t)) return false;
      if (marketplaceFromText(t)) return false;
      if (/^\$?\d+(?:\.\d{1,2})?$/.test(t)) return false;
      if (/^(edit|delete|view|manage|details|live|pending|under review|rejected|processing|removed|draft|terminated)$/i.test(t)) return false;
      return true;
    });
    let title = candidates.find(t => t.length > 3) || "";
    title = title.replace(/\b\d{1,4}\s+products?\b/i, "").replace(/\s+/g, " ").trim();
    return title;
  }

  function imageUrlForRow(row, design = false) {
    const imgs = Array.from(row.querySelectorAll("img[src], img[data-src], img[data-old-hires], img[data-a-hires]"));
    for (const img of imgs) {
      const url = img.getAttribute("data-old-hires") || img.getAttribute("data-a-hires") || img.getAttribute("data-src") || img.currentSrc || img.src || "";
      if (!/^https?:/i.test(url) || /sprite|icon|logo/i.test(url)) continue;
      if (design || /m\.media-amazon\.com\/images|images-na\.ssl-images-amazon\.com/i.test(url)) return url;
    }
    return "";
  }

  function retailProductUrl(marketplace, asin) {
    const hosts = {
      "com": "www.amazon.com", "co.uk": "www.amazon.co.uk", "de": "www.amazon.de",
      "fr": "www.amazon.fr", "it": "www.amazon.it", "es": "www.amazon.es", "co.jp": "www.amazon.co.jp"
    };
    return hosts[marketplace] && asin ? `https://${hosts[marketplace]}/dp/${asin}` : "";
  }

  function asinForRow(row, urls) {
    const rawAsin = fieldFromCells(row, /\basin\b|product\s*id|asin\s*id/i);
    const attrs = [
      dataAttr(row, ["data-asin", "data-product-id", "data-asin-id", "data-item-id"]),
      ...Array.from(row.querySelectorAll("[data-asin], [data-product-id], [data-asin-id], [data-item-id]"))
        .map(node => [node.getAttribute("data-asin"), node.getAttribute("data-product-id"), node.getAttribute("data-asin-id"), node.getAttribute("data-item-id")].filter(Boolean).join(" "))
    ].join(" ");
    for (const candidate of [rawAsin, attrs]) {
      const match = String(candidate || "").match(/\b[A-Z0-9]{10}\b/i);
      if (match) return match[0].toUpperCase();
    }
    for (const url of urls) {
      const asin = asinFromUrl(url);
      if (asin) return asin;
    }
    return "";
  }

  function parseDesign(row, isSelected) {
    const title = cleanTitle(row, true);
    const text = allRowText(row);
    const countCell = valueByHeader(row, /product\s*count|number\s*of\s*products/i);
    const countMatch = (countCell || text).match(/\b(\d{1,4})\s+products?\b/i);
    const explicitCount = countCell.match(/\d+/);
    const image = imageUrlForRow(row, true);
    return {
      title,
      brand: "Cat Multiverse",
      design_image_url: image || null,
      thumbnail_url: image || null,
      product_count_hint: countMatch ? Number(countMatch[1]) : (explicitCount ? Number(explicitCount[0]) : 0),
      selected_design: !!isSelected,
      products: [],
      source_cells: sourceCells(row),
      _source_row_text: text.slice(0, 600),
    };
  }

  function parseMoney(value) {
    if (value == null || value === "") return null;
    // Merch commonly displays values like "EUR 12.99" under Suggested List Price.
    let text = String(value).trim();
    text = text.replace(/\b(?:USD|GBP|EUR|JPY|CAD|AUD)\b/gi, "").replace(/[£€¥$]/g, "").trim();
    // Strip common thousands separators before extracting the numeric amount.
    text = text.replace(/,(?=\d{3}(?:\D|$))/g, "");
    const match = text.match(/[-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+)/);
    if (!match) return null;
    const normalized = match[0].replace(",", ".");
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
  }

  function currencyFromPrice(value, marketplace) {
    const match = String(value || "").match(/\b(USD|GBP|EUR|JPY|CAD|AUD)\b/i);
    if (match) return match[1].toUpperCase();
    const symbol = String(value || "");
    if (symbol.includes("£")) return "GBP";
    if (symbol.includes("€")) return "EUR";
    if (symbol.includes("¥")) return "JPY";
    return MARKETPLACE_CURRENCIES[marketplace] || null;
  }

  function parseProduct(row) {
    const links = rowLinks(row);
    const linkUrls = links.map(a => a.href);
    const itemLink = links.find(a => asinFromUrl(a.href));
    const rawAsin = asinForRow(row, linkUrls);
    const title = cleanTitle(row, false);
    const statusCell = fieldFromCells(row, /status|state|listing\s*status/i);
    const rowTextLower = allRowText(row).toLowerCase();
    let status = statusCell || STATUS_WORDS.find(word => new RegExp(`\\b${word}\\b`, "i").test(rowTextLower)) || "";
    status = String(status).replace(/\s+/g, " ").trim();

    const productType = fieldFromCells(row, /product\s*type|^type$|style|apparel\s*type|product\s*category/i);
    const priceText = fieldFromCells(row, /suggested\s*list\s*price|list\s*price|price|royalty/i);
    const price = parseMoney(priceText);
    const marketplace = marketplaceForRow(row) || marketplaceFromPage();
    const amazonUrl = (itemLink && itemLink.href) || retailProductUrl(marketplace, rawAsin) || "";
    const productImage = imageUrlForRow(row, false);
    const currency = fieldFromCells(row, /currency/i) || currencyFromPrice(priceText, marketplace);
    const cells = sourceCells(row);
    return {
      // The catalog/database ID is resolved by the manager using ASIN + marketplace.
      id: "",
      marketplace,
      title,
      product_type: productType || null,
      status,
      price,
      currency,
      asin: rawAsin,
      amazon_url: amazonUrl || null,
      // The Merch listing table generally does not expose product detail image URLs.
      // The manager fetches these from the selected ASIN pages before database commit.
      product_image_url: productImage || null,
      selected: true,
      source_cells: cells,
      _source_row_text: allRowText(row).slice(0, 600),
    };
  }

  function exportSelected() {
    const rows = descriptors();
    const selectedDesigns = rows.filter(item => item.checked && item.kind === "design");
    const selectedProducts = rows.filter(item => item.checked && item.kind === "product");
    if (!selectedDesigns.length && !selectedProducts.length) {
      showMessage("Select at least one design row or product row first.");
      return;
    }

    const groups = new Map();
    let currentDesign = null;
    for (const item of rows) {
      if (item.kind === "design") {
        currentDesign = item;
        if (!groups.has(item)) groups.set(item, { design: parseDesign(item.row, item.checked), products: [] });
      } else if (item.kind === "product" && currentDesign) {
        if (!groups.has(currentDesign)) groups.set(currentDesign, { design: parseDesign(currentDesign.row, currentDesign.checked), products: [] });
        groups.get(currentDesign).products.push(item);
      }
    }

    const chosen = [];
    const issues = [];
    for (const [designItem, group] of groups.entries()) {
      const designSelected = designItem.checked && designItem.kind === "design";
      const checkedChildren = group.products.filter(p => p.checked && p.kind === "product");
      if (!designSelected && checkedChildren.length === 0) continue;
      // A selected design auto-checks its visible products, but if the user later
      // unchecks a particular product, honor that exclusion during export.
      const useProducts = checkedChildren;
      if (!group.design.title) {
        issues.push("A selected design row's title could not be read. Use its row's Design/Title cell or classify it as Design.");
        continue;
      }
      if (designSelected && useProducts.length === 0) {
        issues.push(`Expand '${group.design.title}' first so its product rows are present, then export again.`);
        continue;
      }
      const products = [];
      const seen = new Set();
      for (const child of useProducts) {
        const p = parseProduct(child.row);
        const dedupe = `${p.marketplace}|${p.asin || p.title}`.toLowerCase();
        if (seen.has(dedupe)) continue;
        seen.add(dedupe);
        if (!p.marketplace || !MARKETPLACES.has(p.marketplace)) {
          issues.push(`Cannot identify a supported marketplace for a selected product under '${group.design.title}'. Row: ${p._source_row_text}`);
          continue;
        }
        if (!p.title) {
          issues.push(`Cannot identify a product title under '${group.design.title}'. Row: ${p._source_row_text}`);
          continue;
        }
        products.push(p);
      }
      if (products.length === 0) {
        issues.push(`No readable products were found for '${group.design.title}'. Expand the design and re-check the rows.`);
        continue;
      }
      group.design.products = products;
      group.design.live_product_count = products.filter(p => p.status.toLowerCase() === "live").length;
      chosen.push(group.design);
    }

    // Selected products can exist after a row classified as Ignore. Require users to correct
    // the row type rather than guessing which design owns a product.
    if (issues.length) {
      showMessage(issues.slice(0, 5).join("\n\n") + (issues.length > 5 ? `\n\nAnd ${issues.length - 5} more issue(s).` : ""));
      return;
    }
    if (!chosen.length) {
      showMessage("No valid selected products were found. Set each selected listing row to Product and its parent row to Design.");
      return;
    }

    const exportedProducts = chosen.flatMap(design => design.products || []);
    const missingCounts = {
      title: exportedProducts.filter(p => !p.title).length,
      asin: exportedProducts.filter(p => !p.asin).length,
      marketplace: exportedProducts.filter(p => !p.marketplace).length,
      amazon_url: exportedProducts.filter(p => !p.amazon_url).length,
      product_image_url: exportedProducts.filter(p => !p.product_image_url).length,
      status: exportedProducts.filter(p => !p.status).length,
      product_type: exportedProducts.filter(p => !p.product_type).length,
      price: exportedProducts.filter(p => p.price == null || p.price === "").length,
      currency: exportedProducts.filter(p => !p.currency).length,
    };
    const output = {
      source: "cat-multiverse-merch-selection",
      schema_version: 2,
      exported_at: new Date().toISOString(),
      page_url: location.href,
      diagnostics: {
        design_count: chosen.length,
        product_count: exportedProducts.length,
        missing_fields: missingCounts,
        deferred_to_manager: {
          product_image_url: exportedProducts.filter(p => !p.product_image_url).length,
          note: "Amazon Merch listing rows do not always expose product detail images. The manager resolves missing images only for the selected Live products before import.",
          database_ids: "Product IDs are matched by ASIN + marketplace in the protected API lookup, then reused or generated by the manager.",
        },
      },
      designs: chosen,
    };
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cat_multiverse_selected_merch.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    const productCount = exportedProducts.length;
    const missingSummary = Object.entries(missingCounts).filter(([, count]) => count > 0)
      .map(([field, count]) => `${field}: ${count}`).join("; ");
    const imageNote = missingCounts.product_image_url
      ? ` Product image URLs missing in this export (${missingCounts.product_image_url}) are deferred to the manager, which fetches them from the selected Amazon product pages before import.`
      : " Product image URLs were captured from the visible rows.";
    showMessage(`Exported ${chosen.length} design(s) and ${productCount} selected product row(s). ${missingSummary ? `Missing-field counts: ${missingSummary}.` : "All tracked fields were captured."}${imageNote} Choose this file in Cat Multiverse Manager.`);
  }

  function visibleRows() {
    return getRows().filter(row => row.getClientRects().length > 0);
  }

  function setRowKind(row, kind, manual = true) {
    if (!row) return;
    addSelector(row);
    const select = row.querySelector(".cm-merch-kind");
    if (!select) return;
    const key = rowIdentityKey(row);
    if (key) {
      if (manual) manualRowKindOverrides.set(key, kind);
      else manualRowKindOverrides.delete(key);
    }
    select.value = kind;
    row.dataset.cmKind = kind;
    persistRowState(row);
  }

  function bulkSetTypeOnChecked(kind) {
    const rows = visibleRows();
    const chosen = rows.filter(row => row.querySelector(".cm-merch-check")?.checked);
    if (!chosen.length) {
      showMessage("Check the rows you want to reclassify first. Shift-click works for ranges.");
      return;
    }
    chosen.forEach(row => setRowKind(row, kind));
    updateCount();
    showMessage(`Changed ${chosen.length} checked row(s) to ${kind}; selection checkboxes were preserved.`);
  }

  function restoreAutoTypesOnChecked() {
    const rows = visibleRows().filter(row => row.querySelector(".cm-merch-check")?.checked);
    if (!rows.length) {
      showMessage("Check the rows first, then use Auto-detect types.");
      return;
    }
    rows.forEach(row => {
      const detectedKind = guessKind(row);
      row.dataset.cmGuessedKind = detectedKind;
      setRowKind(row, detectedKind, false);
    });
    updateCount();
    showMessage(`Restored automatic row types for ${rows.length} checked row(s). Review the type dropdowns before exporting.`);
  }

  function selectVisibleRows(checked) {
    visibleRows().forEach(row => applyRowSelection(row, checked));
    updateCount();
    showMessage(checked ? "Selected all currently rendered rows." : "Cleared selection on all currently rendered rows.");
  }

  function showMessage(message) {
    const el = document.querySelector(`#${PANEL_ID} .cm-message`);
    if (el) el.textContent = message;
    updateCount();
  }

  function buildPanel() {
    const panel = document.createElement("div");
    panel.id = PANEL_ID;
    panel.innerHTML = `
      <div class="cm-title">Cat Multiverse — Selected Merch Import</div>
      <div class="cm-copy">Design rows are detected by their chevron; product rows are detected by their product listing markup. Checking a Design selects visible products and also selects products rendered later when you expand it. You can uncheck individual products afterward; clicking the Design checkbox again resets those exclusions. Shift-click ranges do not trigger a parent cascade.</div>
      <button class="cm-refresh" type="button">Refresh row selectors</button>
      <div class="cm-bulk-row">
        <select class="cm-bulk-type" aria-label="Bulk row type"><option value="product">Product</option><option value="design">Design</option><option value="ignore">Ignore</option></select>
        <button class="cm-small cm-apply-type" type="button">Apply to checked rows</button>
        <button class="cm-small cm-auto-type" type="button">Auto-detect checked</button>
      </div>
      <div class="cm-bulk-row">
        <button class="cm-small cm-select-visible" type="button">Select visible rows</button>
        <button class="cm-small cm-clear-visible" type="button">Clear visible selection</button>
      </div>
      <button class="cm-export" type="button">Export selected rows</button>
      <div class="cm-count">Selected rows: 0</div>
      <div class="cm-message" aria-live="polite"></div>
    `;
    document.body.appendChild(panel);
    panel.querySelector(".cm-refresh").addEventListener("click", () => {
      getRows().forEach(addSelector);
      showMessage("Selectors refreshed for rendered rows. Shift-click a range of checkboxes, then use Apply to checked rows to change their types together.");
    });
    panel.querySelector(".cm-export").addEventListener("click", exportSelected);
    panel.querySelector(".cm-apply-type").addEventListener("click", () => {
      bulkSetTypeOnChecked(panel.querySelector(".cm-bulk-type").value);
    });
    panel.querySelector(".cm-auto-type").addEventListener("click", restoreAutoTypesOnChecked);
    panel.querySelector(".cm-select-visible").addEventListener("click", () => selectVisibleRows(true));
    panel.querySelector(".cm-clear-visible").addEventListener("click", () => selectVisibleRows(false));
    return panel;
  }

  buildPanel();
  getRows().forEach(addSelector);
  syncProductParentsAndSelections();
  updateCount();

  // Capture clicks on a design row/chevron. Amazon sometimes expands rows that were
  // already in the DOM and merely flips classes/visibility; childList-only observers
  // miss that case. Schedule several follow-up syncs for delayed product rendering.
  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : event.target?.parentElement;
    const row = target?.closest("tr, [role='row']");
    if (!row || guessKind(row) !== "design") return;
    const key = rowIdentityKey(row);
    const checkbox = row.querySelector(".cm-merch-check");
    if (key && (cascadeSelectedDesignKeys.has(key) || checkbox?.checked)) {
      scheduleCascadeSync(true);
    }
  }, true);

  // Merch renders and expands rows dynamically. Observe inserted rows and state changes
  // that make existing product rows visible; do not trigger a catalog scan or pagination.
  let refreshQueued = false;
  const observer = new MutationObserver(mutations => {
    if (mutations.every(m => {
      const target = m.target.nodeType === Node.ELEMENT_NODE ? m.target : m.target.parentElement;
      return target?.closest?.(`#${PANEL_ID}`) || target?.closest?.(".cm-merch-choice");
    })) return;
    if (refreshQueued) return;
    refreshQueued = true;
    setTimeout(() => {
      refreshQueued = false;
      scheduleCascadeSync();
    }, 100);
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "hidden", "style", "aria-expanded", "aria-hidden"],
  });
})();
