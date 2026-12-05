(function () {
  const DEFAULT_TIP = 18;
  const TIP_PRESETS = [0, 15, 18, 20, 25];
  const $ = (sel, root = document) => root.querySelector(sel);

  let saved = []; // [{ id, name, tipPct, lastUsed }]
  let draft = null; // bill in progress
  let quickOrder = []; // saved-people order, frozen while on the split screen so chips don't jump

  const newDraft = () => ({
    name: "",
    people: [], // [{ id, savedId, name, tipPct }]
    items: [], // [{ id, name, price, sharedBy: [personId] }]
    tax: { mode: "amount", value: "" },
    tipOnPreTax: true,
    defaultTip: DEFAULT_TIP,
    photo: null, // { full, thumb } JPEG data URLs
  });
  const draftHasContent = () => draft.people.length || draft.items.length || draft.photo || draft.name.trim();

  // ---------- helpers ----------
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const num = (s) => Number(String(s).replace(",", ".")) || 0;
  const money = (d) => "$" + d.toFixed(2);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const initial = (name) => esc(name.trim().charAt(0).toUpperCase() || "?");
  const fmtDateTime = (ts) =>
    new Date(ts).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  const fmtDate = (ts) => new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

  function split(bill) {
    return BillSplit.computeSplit({
      people: bill.people,
      items: bill.items.map((it) => ({ ...it, price: num(it.price) })),
      tax: { mode: bill.tax.mode, value: num(bill.tax.value) },
      tipOnPreTax: bill.tipOnPreTax,
    });
  }

  let draftTimer;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => Store.set("draft", { ...draft, photo: null }), 250);
  }
  const saveSaved = () => Store.set("savedPeople", saved);

  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.hidden = true), 2200);
  }

  // Resolves with { value, form } once a button is pressed (value "" if dismissed).
  function modal({ title, body = "", actions }) {
    const dlg = $("#modal");
    dlg.innerHTML = `<form method="dialog">
      <h2>${title}</h2>
      <div class="modal-body">${body}</div>
      <div class="modal-actions">${actions
        .map((a) => `<button value="${a.value}" class="${a.kind || ""}">${a.label}</button>`)
        .join("")}</div>
    </form>`;
    dlg.returnValue = "";
    dlg.showModal();
    const firstInput = $("input", dlg);
    if (firstInput) firstInput.select();
    return new Promise((resolve) =>
      dlg.addEventListener("close", () => resolve({ value: dlg.returnValue, form: $("form", dlg) }), { once: true })
    );
  }

  // ---------- navigation ----------
  const TITLES = { split: "Split a Bill", history: "History", bill: "Bill details", people: "Saved People" };
  const PARENT = { split: "#/", history: "#/", people: "#/", bill: "#/history" };

  function parseRoute() {
    const [, view = "", id] = (location.hash || "#/").split("/");
    return { view: view || "home", id };
  }

  function go(hash, { replace = false } = {}) {
    const depth = (history.state && history.state.depth) || 0;
    if (replace) history.replaceState({ depth }, "", hash);
    else history.pushState({ depth: depth + 1 }, "", hash);
    route();
  }

  function goBack() {
    if (history.state && history.state.depth > 0) history.back();
    else go(PARENT[parseRoute().view] || "#/", { replace: true });
  }

  function route() {
    const { view, id } = parseRoute();
    if (!$(`#view-${view}`)) return go("#/", { replace: true });
    document.querySelectorAll(".view").forEach((v) => (v.hidden = v.id !== `view-${view}`));
    $("#appbar").hidden = view === "home";
    $("#split-bar").hidden = view !== "split";
    $("#view-title").textContent = TITLES[view] || "";
    $("#appbar-actions").innerHTML =
      view === "split" ? `<button type="button" class="appbar-text" data-act="clear-bill">Clear</button>` : "";
    window.scrollTo(0, 0);
    if (view === "home") renderHome();
    if (view === "split") {
      quickOrder = [...saved].sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)).map((s) => s.id);
      renderSplit();
    }
    if (view === "history") renderHistory();
    if (view === "bill") renderBill(id);
    if (view === "people") renderSavedPeople();
  }

  window.addEventListener("popstate", route);

  // ---------- home ----------
  async function renderHome() {
    $("#home-draft-note").textContent = draftHasContent() ? "Continue your bill in progress" : "Snap the receipt and divide it up";
    $("#home-people-count").textContent = saved.length === 1 ? "1 person" : `${saved.length} people`;
    const n = (await Store.allBills()).length;
    $("#home-history-count").textContent = n === 1 ? "1 bill" : `${n} bills`;
  }

  async function startSplit() {
    if (draftHasContent()) {
      const { value } = await modal({
        title: "Bill in progress",
        body: "<p>Pick up where you left off, or start a fresh bill?</p>",
        actions: [
          { label: "Continue", value: "continue", kind: "primary" },
          { label: "Start new", value: "new" },
        ],
      });
      if (!value) return;
      if (value === "continue") return go("#/split");
      await resetDraft();
    }
    go("#/split");
    const { value } = await modal({
      title: "Snap the receipt?",
      body: "<p>Take a photo of the receipt so it's saved with this bill.</p>",
      actions: [
        { label: "Take photo", value: "photo", kind: "primary" },
        { label: "Skip", value: "skip" },
      ],
    });
    if (value === "photo") capturePhoto();
  }

  async function resetDraft() {
    draft = newDraft();
    await Promise.all([Store.set("draft", { ...draft }), Store.del("draftPhoto")]);
  }

  // ---------- camera ----------
  function nativeCamera() {
    const C = window.Capacitor;
    return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Camera;
  }

  function pickFile() {
    return new Promise((resolve) => {
      const input = $("#photo-input");
      input.value = "";
      input.onchange = () => resolve(input.files[0] ? URL.createObjectURL(input.files[0]) : null);
      input.oncancel = () => resolve(null);
      input.click();
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load image"));
      img.src = src;
    });
  }

  function shrink(img, maxSide, quality) {
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  }

  async function capturePhoto() {
    let src;
    try {
      const cam = nativeCamera();
      src = cam ? (await cam.takePhoto({ quality: 85 })).webPath : await pickFile();
      if (!src) return;
      const img = await loadImage(src);
      draft.photo = { full: shrink(img, 1600, 0.8), thumb: shrink(img, 320, 0.7) };
      await Store.set("draftPhoto", draft.photo);
      renderReceipt();
      toast("Receipt attached");
    } catch (e) {
      if (!/cancel/i.test(String(e && e.message))) toast("Couldn't get the photo");
    } finally {
      if (src && src.startsWith("blob:")) URL.revokeObjectURL(src);
    }
  }

  function openLightbox(src) {
    const box = $("#lightbox");
    $("img", box).src = src;
    box.hidden = false;
  }

  // ---------- split screen ----------
  function renderSplit() {
    renderReceipt();
    $("#bill-name").value = draft.name;
    renderPeople();
    renderItems();
    renderTax();
    renderTips();
    renderResults();
  }

  const CAMERA_SVG = `<svg viewBox="0 0 24 24" width="28" height="28"><path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;

  function renderReceipt() {
    $("#receipt").innerHTML = draft.photo
      ? `<div class="receipt-has">
          <img class="receipt-thumb" src="${draft.photo.thumb}" alt="Receipt photo" data-zoom="draft" />
          <div class="receipt-actions">
            <span class="ok">✓ Receipt attached</span>
            <button type="button" class="btn-soft" data-act="photo">Retake</button>
            <button type="button" class="btn-text" data-act="remove-photo">Remove</button>
          </div>
        </div>`
      : `<button type="button" class="receipt-empty" data-act="photo">${CAMERA_SVG}<span>Take a photo of the receipt</span></button>`;
  }

  function renderPeople() {
    $("#bill-people").innerHTML = draft.people.length
      ? draft.people
          .map(
            (p) => `<li>
              <span class="avatar">${initial(p.name)}</span>
              <span class="nm">${esc(p.name)}</span>
              <button type="button" class="x" data-remove-person="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button>
            </li>`
          )
          .join("")
      : `<li class="empty">No one yet</li>`;

    const byId = Object.fromEntries(saved.map((s) => [s.id, s]));
    const ordered = [
      ...saved.filter((s) => !quickOrder.includes(s.id)),
      ...quickOrder.map((id) => byId[id]).filter(Boolean),
    ];
    const onBill = new Set(draft.people.map((p) => p.savedId));
    $("#saved-quick").innerHTML = ordered.length
      ? ordered
          .map(
            (s) => `<li><button type="button" class="${onBill.has(s.id) ? "added" : ""}" data-add-saved="${s.id}"
                aria-pressed="${onBill.has(s.id)}">
              <span class="nm">${esc(s.name)}</span><small>${onBill.has(s.id) ? "✓ added" : `${s.tipPct}% tip`}</small>
            </button></li>`
          )
          .join("")
      : `<li class="empty">Saved people show up here.</li>`;
  }

  function splitNote(it) {
    const n = it.sharedBy.length;
    if (!draft.people.length) return "Add people to assign this item.";
    if (!n) return "Not assigned yet. Will be split among everyone.";
    if (n === 1) return "";
    return `Split ${n} ways: ${money(num(it.price) / n)} each`;
  }

  function renderItems() {
    $("#items").innerHTML = draft.items
      .map((it) => {
        const chips = draft.people
          .map(
            (p) => `<button type="button" class="${it.sharedBy.includes(p.id) ? "on" : ""}"
              data-toggle="${it.id}" data-person="${p.id}">${esc(p.name)}</button>`
          )
          .join("");
        const allBtn = draft.people.length > 1 ? `<button type="button" class="all" data-all="${it.id}">Everyone</button>` : "";
        return `<li data-item="${it.id}">
          <div class="item-head">
            <input data-field="name" value="${esc(it.name)}" aria-label="Item name" />
            <span class="price-wrap"><input data-field="price" class="price" inputmode="decimal" value="${esc(it.price)}" aria-label="Price" /></span>
            <button type="button" class="x" data-remove-item="${it.id}" aria-label="Remove item">✕</button>
          </div>
          <div class="assign">${chips}${allBtn}</div>
          <div class="split-note">${splitNote(it)}</div>
        </li>`;
      })
      .join("");
  }

  function renderTax() {
    $("#tax-value").value = draft.tax.value;
    document.querySelectorAll("[data-tax-mode]").forEach((b) => b.classList.toggle("on", b.dataset.taxMode === draft.tax.mode));
    $("#tip-pretax").checked = draft.tipOnPreTax;
  }

  function renderTipAll() {
    const ps = draft.people;
    const same = ps.length && ps.every((p) => p.tipPct === ps[0].tipPct) ? ps[0].tipPct : undefined;
    $("#tip-all").innerHTML = TIP_PRESETS.map(
      (pct) => `<button type="button" data-tip-everyone="${pct}" class="${same === pct ? "on" : ""}">${pct}%</button>`
    ).join("");
  }

  function tipNote(p) {
    const s = p.savedId && saved.find((x) => x.id === p.savedId);
    return s && s.tipPct !== p.tipPct ? `usual ${s.tipPct}%` : "";
  }

  function renderTips() {
    renderTipAll();
    $("#tips").innerHTML = draft.people
      .map(
        (p) => `<li data-tip-person="${p.id}">
          <span class="avatar sm">${initial(p.name)}</span>
          <span class="nm">${esc(p.name)}<small class="usual">${tipNote(p)}</small></span>
          <span class="pct"><input inputmode="decimal" value="${esc(p.tipPct)}" aria-label="Tip percent for ${esc(p.name)}" />%</span>
        </li>`
      )
      .join("");
  }

  function resultsHTML(r) {
    if (!r.people.length) return `<p class="empty">Add people and items to see the split.</p>`;
    const warn = r.unassigned.length
      ? `<div class="warning">Not assigned to anyone, so split among everyone: ${r.unassigned.map(esc).join(", ")}</div>`
      : "";
    const rows = r.people
      .map(
        (p) => `<li>
          <details data-pid="${p.id}">
            <summary class="owe">
              <span class="avatar">${initial(p.name)}</span>
              <span class="nm">${esc(p.name)}</span>
              <span class="amt">${money(p.total)}</span>
            </summary>
            <div class="detail">
              ${p.items
                .map((i) => `<div><span>${esc(i.name)}${i.splitCount > 1 ? ` (1/${i.splitCount})` : ""}</span><span>${money(i.amount)}</span></div>`)
                .join("")}
              <div class="sep"><span>Subtotal</span><span>${money(p.subtotal)}</span></div>
              <div><span>Tax</span><span>${money(p.tax)}</span></div>
              <div><span>Tip (${p.tipPct}%)</span><span>${money(p.tip)}</span></div>
            </div>
          </details>
        </li>`
      )
      .join("");
    const t = r.totals;
    return `${warn}<ul class="results">${rows}</ul>
      <dl class="totals">
        <dt>Subtotal</dt><dd>${money(t.subtotal)}</dd>
        <dt>Tax</dt><dd>${money(t.tax)}</dd>
        <dt>Tip</dt><dd>${money(t.tip)}</dd>
        <dt class="grand">Grand total</dt><dd class="grand">${money(t.grand)}</dd>
      </dl>`;
  }

  function renderResults() {
    const open = new Set([...document.querySelectorAll("#split-results details[open]")].map((d) => d.dataset.pid));
    const r = split(draft);
    $("#split-results").innerHTML = resultsHTML(r);
    document.querySelectorAll("#split-results details").forEach((d) => (d.open = open.has(d.dataset.pid)));
    $("#bar-total").textContent = money(r.totals.grand);
  }

  function changed({ full = false } = {}) {
    saveDraftSoon();
    if (full) {
      renderPeople();
      renderItems();
      renderTax();
      renderTips();
    }
    renderResults();
  }

  function addSavedToBill(s) {
    const existing = draft.people.find((p) => p.savedId === s.id);
    if (existing) return removePerson(existing.id);
    draft.people.push({ id: uid(), savedId: s.id, name: s.name, tipPct: s.tipPct });
    s.lastUsed = Date.now();
    saveSaved();
    changed({ full: true });
  }

  function removePerson(id) {
    draft.people = draft.people.filter((p) => p.id !== id);
    draft.items.forEach((it) => (it.sharedBy = it.sharedBy.filter((pid) => pid !== id)));
    changed({ full: true });
  }

  async function addTypedPerson(name) {
    const lower = name.toLowerCase();
    const match = saved.find((s) => s.name.toLowerCase() === lower);
    if (match) {
      if (!draft.people.some((p) => p.savedId === match.id)) addSavedToBill(match);
      return;
    }
    if (draft.people.some((p) => p.name.toLowerCase() === lower)) return toast(`${name} is already on this bill`);

    const person = { id: uid(), savedId: null, name, tipPct: draft.defaultTip };
    draft.people.push(person);
    changed({ full: true });

    const { value, form } = await modal({
      title: `Save ${esc(name)}?`,
      body: `<p>${esc(name)} isn't in your Saved People yet. Save them so they're one tap away next time.</p>
        <label class="field">Usual tip %<input name="tip" inputmode="decimal" value="${esc(person.tipPct)}" /></label>`,
      actions: [
        { label: "Save", value: "save", kind: "primary" },
        { label: "Not now", value: "no" },
      ],
    });
    if (value !== "save") return;
    const s = { id: uid(), name, tipPct: num(form.elements.tip.value), lastUsed: Date.now() };
    saved.push(s);
    saveSaved();
    person.savedId = s.id;
    person.tipPct = s.tipPct;
    changed({ full: true });
    toast(`${name} saved`);
  }

  async function saveBill() {
    if (!draft.people.length || !draft.items.some((it) => num(it.price) > 0)) return toast("Add people and items first");
    const r = split(draft);
    if (r.unassigned.length) {
      const { value } = await modal({
        title: "Some items aren't assigned",
        body: `<p>${r.unassigned.map(esc).join(", ")} will be split evenly among everyone.</p>`,
        actions: [
          { label: "Save anyway", value: "ok", kind: "primary" },
          { label: "Go back", value: "no" },
        ],
      });
      if (value !== "ok") return;
    }
    const bill = {
      id: uid(),
      createdAt: Date.now(),
      name: draft.name.trim(),
      people: draft.people,
      items: draft.items,
      tax: draft.tax,
      tipOnPreTax: draft.tipOnPreTax,
      photo: draft.photo,
      grand: r.totals.grand,
    };
    await Store.putBill(bill);
    const now = Date.now();
    draft.people.forEach((p) => {
      const s = p.savedId && saved.find((x) => x.id === p.savedId);
      if (s) s.lastUsed = now;
    });
    saveSaved();
    clearTimeout(draftTimer);
    await resetDraft();
    toast("Bill saved to history");
    go(`#/bill/${bill.id}`, { replace: true });
  }

  function shareText(r, title) {
    const lines = r.people.map((p) => `${p.name}: ${money(p.total)}`);
    return `${title}\n${lines.join("\n")}\n\nTotal: ${money(r.totals.grand)} (incl. ${money(r.totals.tax)} tax, ${money(r.totals.tip)} tip)\n— LicketyBillSplit`;
  }

  async function share(text) {
    const C = window.Capacitor;
    const nativeShare = C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Share;
    try {
      if (nativeShare) await nativeShare.share({ title: "LicketyBillSplit", text });
      else if (navigator.share) await navigator.share({ title: "LicketyBillSplit", text });
      else {
        await navigator.clipboard.writeText(text);
        toast("Copied to clipboard");
      }
    } catch {
      /* share sheet dismissed */
    }
  }

  // ---------- history ----------
  const RECEIPT_SVG = `<svg viewBox="0 0 24 24" width="26" height="26"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8h6M9 12h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

  async function renderHistory() {
    const bills = (await Store.allBills()).sort((a, b) => b.createdAt - a.createdAt);
    $("#history-list").innerHTML = bills.length
      ? bills
          .map(
            (b) => `<li><button type="button" class="history-item" data-go="#/bill/${b.id}">
              ${b.photo ? `<img src="${b.photo.thumb}" alt="" />` : `<span class="no-photo">${RECEIPT_SVG}</span>`}
              <span class="h-text">
                <strong>${esc(b.name || "Bill")}</strong>
                <small>${esc(fmtDateTime(b.createdAt))}</small>
                <small class="who">${b.people.map((p) => esc(p.name)).join(", ")}</small>
              </span>
              <span class="amt">${money(b.grand)}</span>
            </button></li>`
          )
          .join("")
      : `<li class="empty-state">${RECEIPT_SVG}<p>No saved bills yet.</p><button type="button" data-act="start-split">Split a Bill</button></li>`;
  }

  async function renderBill(id) {
    const b = await Store.getBill(id);
    const el = $("#bill-detail");
    if (!b) {
      el.innerHTML = `<p class="empty-state">This bill no longer exists.</p>`;
      return;
    }
    const r = split(b);
    el.innerHTML = `
      <div class="card bill-head">
        <h2>${esc(b.name || "Bill")}</h2>
        <p class="when">${esc(fmtDateTime(b.createdAt))}</p>
        ${
          b.photo
            ? `<img class="receipt-full" src="${b.photo.full}" alt="Receipt photo" data-zoom="bill" />`
            : `<p class="hint">No receipt photo</p>`
        }
      </div>
      <div class="card">
        <div class="card-head"><h2>Who owes what</h2></div>
        ${resultsHTML(r)}
      </div>
      <div class="bill-actions">
        <button type="button" data-act="share-bill">Share</button>
        <button type="button" class="btn-danger" data-act="delete-bill">Delete</button>
      </div>`;
    el.dataset.billId = id;
  }

  // ---------- saved people ----------
  function renderSavedPeople() {
    const list = [...saved].sort((a, b) => a.name.localeCompare(b.name));
    $("#saved-list").innerHTML = list.length
      ? list
          .map(
            (s) => `<li data-saved="${s.id}">
              <span class="avatar">${initial(s.name)}</span>
              <span class="s-text"><strong>${esc(s.name)}</strong>
                <small>${s.lastUsed ? `Last used ${esc(fmtDate(s.lastUsed))}` : "Not used yet"}</small></span>
              <span class="pct"><input inputmode="decimal" value="${esc(s.tipPct)}" aria-label="Tip percent for ${esc(s.name)}" />%</span>
              <button type="button" class="x" data-remove-saved="${s.id}" aria-label="Remove ${esc(s.name)}">✕</button>
            </li>`
          )
          .join("")
      : `<li class="empty-state"><p>No saved people yet. Add your regulars above, or save them while splitting a bill.</p></li>`;
  }

  // ---------- events ----------
  document.addEventListener("click", async (e) => {
    const zoom = e.target.closest("[data-zoom]");
    if (zoom) return openLightbox(zoom.dataset.zoom === "draft" ? draft.photo.full : zoom.src);
    if (e.target.closest("#lightbox")) return ($("#lightbox").hidden = true);

    const t = e.target.closest("button");
    if (!t || t.closest("#modal")) return;
    const d = t.dataset;

    if (d.go === "#/split") return startSplit();
    if (d.go) return go(d.go);

    switch (d.act) {
      case "start-split":
        return startSplit();
      case "photo":
        return capturePhoto();
      case "remove-photo":
        draft.photo = null;
        await Store.del("draftPhoto");
        return renderReceipt();
      case "clear-bill": {
        const { value } = await modal({
          title: "Clear this bill?",
          body: "<p>Removes the receipt, people, and items from this bill.</p>",
          actions: [
            { label: "Clear", value: "clear", kind: "danger" },
            { label: "Cancel", value: "no" },
          ],
        });
        if (value !== "clear") return;
        await resetDraft();
        return renderSplit();
      }
      case "share-bill": {
        const b = await Store.getBill($("#bill-detail").dataset.billId);
        return share(shareText(split(b), `${b.name || "Bill"} (${fmtDateTime(b.createdAt)})`));
      }
      case "delete-bill": {
        const { value } = await modal({
          title: "Delete this bill?",
          body: "<p>It will be removed from your history, including the receipt photo.</p>",
          actions: [
            { label: "Delete", value: "delete", kind: "danger" },
            { label: "Cancel", value: "no" },
          ],
        });
        if (value !== "delete") return;
        await Store.deleteBill($("#bill-detail").dataset.billId);
        toast("Bill deleted");
        return goBack();
      }
    }

    if (d.removePerson) return removePerson(d.removePerson);
    if (d.addSaved) return addSavedToBill(saved.find((s) => s.id === d.addSaved));
    if (d.removeSaved) {
      const s = saved.find((x) => x.id === d.removeSaved);
      const { value } = await modal({
        title: `Remove ${esc(s.name)}?`,
        body: "<p>They'll be removed from Saved People. Past bills aren't affected.</p>",
        actions: [
          { label: "Remove", value: "remove", kind: "danger" },
          { label: "Cancel", value: "no" },
        ],
      });
      if (value !== "remove") return;
      saved = saved.filter((x) => x.id !== s.id);
      draft.people.forEach((p) => p.savedId === s.id && (p.savedId = null));
      saveSaved();
      saveDraftSoon();
      return renderSavedPeople();
    }

    let handled = true;
    if (d.removeItem) {
      draft.items = draft.items.filter((it) => it.id !== d.removeItem);
    } else if (d.toggle) {
      const it = draft.items.find((x) => x.id === d.toggle);
      it.sharedBy = it.sharedBy.includes(d.person) ? it.sharedBy.filter((id) => id !== d.person) : [...it.sharedBy, d.person];
    } else if (d.all) {
      const it = draft.items.find((x) => x.id === d.all);
      it.sharedBy = it.sharedBy.length === draft.people.length ? [] : draft.people.map((p) => p.id);
    } else if (d.taxMode) {
      draft.tax.mode = d.taxMode;
    } else if (d.tipEveryone !== undefined) {
      draft.defaultTip = Number(d.tipEveryone);
      draft.people.forEach((p) => (p.tipPct = draft.defaultTip));
    } else {
      handled = false;
    }
    if (handled) changed({ full: true });
  });

  $("#back").addEventListener("click", goBack);
  $("#save-bill").addEventListener("click", saveBill);

  $("#add-person").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("#person-name");
    const name = input.value.trim();
    if (!name) return;
    input.value = "";
    addTypedPerson(name);
  });

  $("#add-item").addEventListener("submit", (e) => {
    e.preventDefault();
    const nameEl = $("#item-name");
    const priceEl = $("#item-price");
    const name = nameEl.value.trim();
    if (!name && !priceEl.value.trim()) return;
    draft.items.push({ id: uid(), name: name || `Item ${draft.items.length + 1}`, price: priceEl.value.trim(), sharedBy: [] });
    nameEl.value = "";
    priceEl.value = "";
    nameEl.focus();
    changed({ full: true });
  });

  $("#bill-name").addEventListener("input", (e) => {
    draft.name = e.target.value;
    saveDraftSoon();
  });

  $("#items").addEventListener("input", (e) => {
    const li = e.target.closest("[data-item]");
    const it = li && draft.items.find((x) => x.id === li.dataset.item);
    if (!it || !e.target.dataset.field) return;
    it[e.target.dataset.field] = e.target.value;
    $(".split-note", li).textContent = splitNote(it);
    changed();
  });

  $("#tips").addEventListener("input", (e) => {
    const li = e.target.closest("[data-tip-person]");
    const p = li && draft.people.find((x) => x.id === li.dataset.tipPerson);
    if (!p) return;
    p.tipPct = num(e.target.value);
    $(".usual", li).textContent = tipNote(p);
    renderTipAll();
    changed();
  });

  $("#tax-value").addEventListener("input", (e) => {
    draft.tax.value = e.target.value;
    changed();
  });

  $("#tip-pretax").addEventListener("change", (e) => {
    draft.tipOnPreTax = e.target.checked;
    changed();
  });

  $("#add-saved").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#saved-name").value.trim();
    if (!name) return;
    if (saved.some((s) => s.name.toLowerCase() === name.toLowerCase())) return toast(`${name} is already saved`);
    saved.push({ id: uid(), name, tipPct: num($("#saved-tip").value), lastUsed: 0 });
    saveSaved();
    $("#saved-name").value = "";
    $("#saved-name").focus();
    renderSavedPeople();
    toast(`${name} saved`);
  });

  $("#saved-list").addEventListener("input", (e) => {
    const li = e.target.closest("[data-saved]");
    const s = li && saved.find((x) => x.id === li.dataset.saved);
    if (!s) return;
    s.tipPct = num(e.target.value);
    saveSaved();
  });

  // ---------- start ----------
  (async function init() {
    try {
      saved = (await Store.get("savedPeople")) || [];
      draft = { ...newDraft(), ...((await Store.get("draft")) || {}) };
      draft.photo = (await Store.get("draftPhoto")) || null;
    } catch (err) {
      console.error(err);
      draft = draft || newDraft();
    }
    if (!history.state) history.replaceState({ depth: 0 }, "", location.hash || "#/");
    route();
  })();
})();
