(async () => {
  const $ = id => document.getElementById(id);
  const PAGE = 24;
  let S = {}, cats = [], products = [], shown = PAGE;
  let wish = [];
  try { wish = JSON.parse(localStorage.getItem("hp-wish")) || []; } catch { /* storage blocked */ }

  const HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.2 12.9a5 5 0 0 1 7.1-7l.7.7.7-.7a5 5 0 0 1 7.1 7z"/></svg>';
  const waLink = text => S.whatsapp ? `https://wa.me/${S.whatsapp}?text=${encodeURIComponent(text)}` : null;
  const byId = id => products.find(p => p.id === id);
  const pageUrl = p => `${location.href.split(/[?#]/)[0]}?p=${encodeURIComponent(p.id)}`;
  const fmtDate = d => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const perGram = n => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const tel = () => (S.phone || "").replace(/[^\d+]/g, "");

  function toast(msg) {
    $("toast").textContent = msg; $("toast").classList.add("on");
    clearTimeout(toast.t); toast.t = setTimeout(() => $("toast").classList.remove("on"), 2400);
  }

  // ---------------------------------------------------------------- shop details
  function renderShop() {
    document.querySelectorAll("[data-s]").forEach(el => { if (S[el.dataset.s]) el.textContent = S[el.dataset.s]; });
    if (S.announcement) { $("announce").textContent = S.announcement; $("announce").hidden = false; }
    document.querySelectorAll("[data-wa]").forEach(a => {
      const u = waLink(a.dataset.wa);
      if (u) { a.href = u; a.target = "_blank"; a.rel = "noopener"; }
      else if (a.classList.contains("wa-float")) a.hidden = true;
    });
    const facts = [["Address", S.address], ["Landmark", S.landmark], ["Open", S.hours], ["Email", S.email]].filter(f => f[1]);
    $("facts").innerHTML = facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("") +
      (S.phone ? `<dt>Phone</dt><dd><a href="tel:${esc(tel())}">${esc(S.phone)}</a></dd>` : "");
    const map = safeUrl(S.maps_url);
    $("visitBtns").innerHTML = (map ? `<a class="btn" target="_blank" rel="noopener" href="${esc(map)}">Get directions</a>` : "") +
      (S.phone ? `<a class="btn line" href="tel:${esc(tel())}">Call the shop</a>` : "");
    $("footAddr").textContent = S.address || "";
    $("footLinks").innerHTML = [["Instagram", S.instagram_url], ["Facebook", S.facebook_url], ["Google Maps", S.maps_url]]
      .filter(l => safeUrl(l[1])).map(([n, u]) => `<a target="_blank" rel="noopener" href="${esc(u)}">${n}</a>`).join("") +
      (S.phone ? `<a href="tel:${esc(tel())}">${esc(S.phone)}</a>` : "");
    $("yr").textContent = new Date().getFullYear();
  }

  function renderRates() {
    const rows = [["24K gold", S.rate_24k], ["22K gold (916)", S.rate_22k], ["18K gold", S.rate_18k], ["14K gold", S.rate_14k], ["Silver", S.rate_silver]]
      .filter(r => Number(r[1]));
    if (window.HPTicker) HPTicker.shop(S);
    const ask = waLink("Namaste, what is today's gold and silver rate?");
    $("rateStrip").innerHTML = rows.length
      ? rows.map(([n, v]) => `<div class="rate"><small>${n}</small><b>${perGram(v)} /g</b></div>`).join("") +
        `<p class="rate-note">${S.rates_updated_at ? "Our rate, updated " + fmtDate(S.rates_updated_at) : "Our rate, before making and GST"}</p>`
      : `<div class="rate"><small>आज का भाव</small><b>Gold and silver rate, every day</b></div><p class="rate-note">${
        ask ? `<a target="_blank" rel="noopener" href="${esc(ask)}">Ask today's rate on WhatsApp</a>` : `Call ${esc(S.phone)} for today's rate`}</p>`;
  }

  function renderOffers(offers) {
    const today = new Date().toLocaleDateString("en-CA"); // local yyyy-mm-dd
    const on = offers.filter(o => (!o.starts_on || o.starts_on <= today) && (!o.ends_on || o.ends_on >= today));
    $("offersSec").hidden = !on.length;
    $("offers").innerHTML = on.map(o => `<article class="offer">${imgUrl(o.image) ? `<img src="${esc(imgUrl(o.image))}" alt="" loading="lazy">` : ""}
      <div><h3>${esc(o.title)}</h3><p>${esc(o.detail)}</p>${o.ends_on ? `<small>Till ${fmtDate(o.ends_on + "T00:00")}</small>` : ""}</div></article>`).join("");
  }

  function renderCats() {
    $("cats").innerHTML = cats.map(c => `<button class="cat" type="button" data-cat="${esc(c.id)}"><span class="cut"><i>${
      imgUrl(c.image) ? `<img src="${esc(imgUrl(c.image))}" alt="" loading="lazy">` : ""}</i></span><b>${esc(c.name)}</b><small>${esc(c.name_hi)}</small></button>`).join("");
    $("fCat").innerHTML = '<option value="">All types</option>' + cats.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  }

  // ---------------------------------------------------------------- catalogue
  function filtered() {
    const q = $("q").value.trim().toLowerCase(), cat = $("fCat").value, metal = $("fMetal").value, tag = $("fTag").value, sort = $("sort").value;
    const catName = id => { const c = cats.find(x => x.id === id); return c ? `${c.name} ${c.name_hi || ""}` : ""; };
    const list = products.filter(p => (!cat || p.category_id === cat) && (!metal || p.metal === metal) && (!tag || p[tag]) &&
      (!q || `${p.name} ${p.code || ""} ${p.metal} ${p.purity || ""} ${catName(p.category_id)}`.toLowerCase().includes(q)));
    const num = { light: p => Number(p.weight_g), heavy: p => -Number(p.weight_g), low: p => priceOf(p, S)?.total, high: p => -priceOf(p, S)?.total }[sort];
    const val = p => num(p) || Infinity; // pieces without a weight or price go last
    if (num) list.sort((a, b) => { const x = val(a), y = val(b); return x === y ? 0 : x < y ? -1 : 1; });
    if (sort === "new") list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return list;
  }
  function priceText(p) {
    const e = priceOf(p, S);
    return e ? (e.fixed ? "" : "About ") + rupees(e.total) : "Ask for price";
  }
  const metalText = p => p.metal === "Diamond" && p.purity ? `Diamond in ${p.purity} gold` : p.metal === "Silver" || !p.purity ? p.metal : `${p.purity} ${p.metal.toLowerCase()}`;
  function card(p) {
    const u = imgUrl(p.images?.[0]), u2 = imgUrl(p.images?.[1]), on = wish.includes(p.id);
    return `<article class="card"><button class="card-open" type="button" data-p="${esc(p.id)}"><span class="ph">${
      u ? `<img src="${esc(u)}" alt="" loading="lazy">${u2 ? `<img class="alt" src="${esc(u2)}" alt="" loading="lazy">` : ""}` : '<span class="none">Photo coming</span>'}<span class="flags">${
      p.is_new ? "<i>New</i>" : ""}${p.is_hallmarked ? "<i>BIS hallmarked</i>" : ""}${p.in_stock ? "" : '<i class="out">On order</i>'}</span></span><b>${
      esc(p.name)}</b><small>${esc(metalText(p))}${Number(p.weight_g) ? ` · ${Number(p.weight_g)} g` : ""}</small><span class="price">${priceText(p)}</span></button>
      <button class="heart" type="button" data-heart="${esc(p.id)}" aria-pressed="${on}" aria-label="Save ${esc(p.name)}">${HEART}</button></article>`;
  }
  function renderGrid() {
    const list = filtered();
    $("count").textContent = products.length ? `${list.length} ${list.length === 1 ? "piece" : "pieces"}` : "";
    const ask = waLink("Namaste, please send me your latest designs.");
    const askBtn = ask ? `<a class="btn" target="_blank" rel="noopener" href="${esc(ask)}">Ask for designs on WhatsApp</a>` : "";
    $("grid").innerHTML = list.length ? list.slice(0, shown).map(card).join("")
      : products.length ? '<div class="empty"><h3>Nothing matches that</h3><p>Try another type or metal.</p><button class="btn" type="button" id="clearF">Show everything</button></div>'
      : `<div class="empty"><h3>Photos are being added</h3><p>The full range is in the shop. We can send designs to your phone.</p>${askBtn}</div>`;
    $("more").hidden = list.length <= shown;
  }
  function refilter() {
    shown = PAGE;
    renderGrid();
    $("grid").classList.remove("swap"); void $("grid").offsetWidth; $("grid").classList.add("swap"); // restart the entry animation
  }
  function goTo({ cat = "", tag = "" }) {
    $("q").value = ""; $("fMetal").value = ""; $("fCat").value = cat; $("fTag").value = tag;
    refilter(); $("collection").scrollIntoView();
  }

  // ---------------------------------------------------------------- piece details
  function bill(e, purity, making) {
    return `<table class="bill"><tr><td>${esc(purity)} at ${perGram(e.rate)} /g</td><td>${rupees(e.metal)}</td></tr><tr><td>Making ${Number(making) || 0}%</td><td>${rupees(e.making)}</td></tr>${
      e.stone ? `<tr><td>Stones</td><td>${rupees(e.stone)}</td></tr>` : ""}<tr><td>GST ${Number(S.gst_percent ?? 3)}%</td><td>${rupees(e.gst)}</td></tr><tr><td>Estimate</td><td>${rupees(e.total)}</td></tr></table>`;
  }
  function openPiece(p, push = true) {
    const imgs = (p.images || []).map(imgUrl).filter(Boolean), e = priceOf(p, S);
    const c = cats.find(x => x.id === p.category_id);
    const specs = [["Type", c?.name], ["Metal", metalText(p)], ["Weight", Number(p.weight_g) ? `${Number(p.weight_g)} g` : ""],
      ["Hallmark", p.is_hallmarked ? "BIS hallmarked" : ""], ["Code", p.code], ["Availability", p.in_stock ? "In shop" : "Made to order"]].filter(s => s[1]);
    const ask = waLink(`Namaste, I am interested in: ${p.name}${p.code ? ` (${p.code})` : ""}\n${pageUrl(p)}`);
    $("pd").innerHTML = `<button class="close" type="button" aria-label="Close" data-close>×</button><div class="pd-in"><div class="pd-media">
      <div class="pd-main">${imgs[0] ? `<img src="${esc(imgs[0])}" alt="${esc(p.name)}">` : ""}</div>${imgs.length > 1 ? `<div class="thumbs">${
      imgs.map((u, i) => `<button type="button" data-thumb="${i}" aria-current="${i === 0}" aria-label="Photo ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join("")}</div>` : ""}</div>
      <div class="pd-info"><h2>${esc(p.name)}</h2><div class="pd-price">${priceText(p)}</div>
      <dl class="specs">${specs.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>${p.description ? `<p>${esc(p.description)}</p>` : ""}
      ${e && !e.fixed ? bill(e, p.purity, p.making_percent) + '<p class="muted">Final bill depends on exact weight and the rate that day.</p>' : ""}
      <div class="row">${ask ? `<a class="btn" target="_blank" rel="noopener" href="${esc(ask)}">Ask on WhatsApp</a>` : ""}
      <button class="btn line" type="button" data-heart="${esc(p.id)}" data-label aria-pressed="${wish.includes(p.id)}">${wish.includes(p.id) ? "Saved" : "Save"}</button>
      <button class="btn line" type="button" id="share">Share</button></div></div></div>`;
    $("pd").dataset.id = p.id;
    if (!$("pd").open) $("pd").showModal();
    if (push) history.replaceState(null, "", `?p=${encodeURIComponent(p.id)}`);
  }
  $("pd").addEventListener("close", () => history.replaceState(null, "", location.pathname));
  $("pd").addEventListener("click", async ev => {
    const t = ev.target.closest("[data-thumb]"), main = $("pd").querySelector(".pd-main");
    if (t) {
      main.classList.remove("zoom");
      main.querySelector("img").src = t.querySelector("img").src;
      $("pd").querySelectorAll("[data-thumb]").forEach(b => b.setAttribute("aria-current", b === t));
    }
    if (ev.target.closest(".pd-main") && main.firstElementChild) main.classList.toggle("zoom");
    if (ev.target.id === "share") {
      const p = byId($("pd").dataset.id), url = pageUrl(p);
      try {
        if (navigator.share) await navigator.share({ title: p.name, url });
        else { await navigator.clipboard.writeText(url); toast("Link copied"); }
      } catch { /* visitor closed the share sheet */ }
    }
  });
  $("pd").addEventListener("pointermove", ev => {
    const m = ev.target.closest(".pd-main.zoom");
    if (!m) return;
    const r = m.getBoundingClientRect();
    m.firstElementChild.style.transformOrigin = `${(ev.clientX - r.left) / r.width * 100}% ${(ev.clientY - r.top) / r.height * 100}%`;
  });

  // ---------------------------------------------------------------- saved pieces
  const saved = () => wish.map(byId).filter(Boolean);
  const savedText = () => saved().map(p => p.name + (p.code ? ` (${p.code})` : "")).join(", ").slice(0, 1000);
  function syncWish() {
    try { localStorage.setItem("hp-wish", JSON.stringify(wish)); } catch { /* storage blocked */ }
    const n = saved().length;
    $("wishCount").textContent = n; $("wishCount").hidden = !n;
    document.querySelectorAll("[data-heart]").forEach(b => {
      const on = wish.includes(b.dataset.heart);
      b.setAttribute("aria-pressed", on);
      if ("label" in b.dataset) b.textContent = on ? "Saved" : "Save";
    });
    syncKind();
  }
  function toggleWish(id) {
    wish = wish.includes(id) ? wish.filter(x => x !== id) : [...wish, id];
    syncWish();
    if ($("wish").open) renderWish();
  }
  function renderWish() {
    const list = saved();
    const ask = list.length && waLink("Namaste, I like these pieces:\n" + list.map(p => `- ${p.name}${p.code ? ` (${p.code})` : ""} ${pageUrl(p)}`).join("\n"));
    $("wish").innerHTML = `<button class="close" type="button" aria-label="Close" data-close>×</button><div class="wish-in"><h2>Saved pieces</h2>${
      list.length ? list.map(p => `<div class="w-item">${imgUrl(p.images?.[0]) ? `<img src="${esc(imgUrl(p.images[0]))}" alt="">` : "<span></span>"}<span><b>${esc(p.name)}</b><br>${priceText(p)}</span><button type="button" data-heart="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></div>`).join("")
      : "<p>Tap the heart on a piece to keep it here. Then send the whole list to the shop.</p>"}
      ${ask ? `<a class="btn" target="_blank" rel="noopener" href="${esc(ask)}">Send list on WhatsApp</a>` : ""}</div>`;
  }
  $("openWish").addEventListener("click", () => { renderWish(); $("wish").showModal(); });

  // ---------------------------------------------------------------- price calculator
  const calc = $("calc").elements;
  function fillRate() { calc.rate.value = rateFor(S, calc.purity.value) || ""; }
  function renderCalc() {
    const rate = Number(calc.rate.value);
    if (!rate) { $("calcOut").textContent = "Enter the rate per gram to see the estimate."; return; }
    const e = priceOf({ purity: calc.purity.value, weight_g: calc.weight.value, making_percent: calc.making.value, stone_charge: calc.stone.value },
      { show_prices: true, gst_percent: S.gst_percent, rate_24k: rate, rate_22k: rate, rate_18k: rate, rate_14k: rate, rate_silver: rate });
    $("calcOut").innerHTML = e ? bill(e, calc.purity.value, calc.making.value) : "Enter the weight in grams.";
  }
  $("calc").addEventListener("input", ev => { if (ev.target.name === "purity") fillRate(); renderCalc(); });
  $("calc").addEventListener("submit", ev => ev.preventDefault());

  // ---------------------------------------------------------------- enquiry form
  const enq = $("enq").elements;
  function syncKind() {
    $("dateField").hidden = enq.kind.value !== "visit";
    const items = enq.kind.value === "product" ? savedText() : "";
    $("enqItems").hidden = enq.kind.value !== "product";
    $("enqItems").textContent = items ? "Asking about: " + items : "You have not saved any pieces yet.";
  }
  enq.visit_date.min = new Date().toLocaleDateString("en-CA");
  enq.kind.addEventListener("change", syncKind);
  $("enq").addEventListener("submit", async ev => {
    ev.preventDefault();
    const st = $("enqStatus");
    st.className = "status"; st.textContent = "";
    if (enq.website.value) return; // bots fill hidden fields
    const row = { kind: enq.kind.value, name: enq.name.value.trim(), phone: enq.phone.value.trim(), message: enq.message.value.trim() || null };
    if (row.kind === "visit" && enq.visit_date.value) row.visit_date = enq.visit_date.value;
    if (row.kind === "product" && savedText()) row.items = savedText();
    const text = [`Namaste, I am ${row.name} (${row.phone}).`, enq.kind.selectedOptions[0].text, row.visit_date && `Date: ${row.visit_date}`, row.items, row.message].filter(Boolean).join("\n");
    const link = waLink(text);
    const linkHtml = link ? ` <a target="_blank" rel="noopener" href="${esc(link)}">Send it on WhatsApp</a>` : "";
    $("enqBtn").disabled = true;
    try {
      await DB.enquire(row);
      $("enq").reset(); syncKind();
      st.innerHTML = DB.live ? `Enquiry sent. The shop has your number, ${esc(row.phone)}.` : `Preview mode: saved in this browser only.${linkHtml}`;
    } catch (err) {
      st.classList.add("bad");
      st.innerHTML = `Could not send: ${esc(err.message)}${linkHtml}`;
    } finally { $("enqBtn").disabled = false; }
  });

  // ---------------------------------------------------------------- page events
  document.addEventListener("click", ev => {
    const el = s => ev.target.closest(s);
    let t;
    if ((t = el("[data-heart]"))) { toggleWish(t.dataset.heart); t.classList.add("pop"); setTimeout(() => t.classList.remove("pop"), 500); }
    else if ((t = el("[data-p]"))) openPiece(byId(t.dataset.p));
    else if ((t = el("[data-cat]"))) goTo({ cat: t.dataset.cat });
    else if ((t = el("[data-tag]"))) goTo({ tag: t.dataset.tag });
    else if (el("#clearF")) goTo({});
    else if ((t = el("[data-kind]"))) { enq.kind.value = t.dataset.kind; syncKind(); }
    else if (el("[data-close]")) el("dialog").close();
    else if (ev.target.tagName === "DIALOG") ev.target.close(); // backdrop
    if (el("nav a")) { $("nav").classList.remove("open"); $("menuBtn").setAttribute("aria-expanded", "false"); }
  });
  $("menuBtn").addEventListener("click", () => $("menuBtn").setAttribute("aria-expanded", $("nav").classList.toggle("open")));
  ["q", "fCat", "fMetal", "fTag", "sort"].forEach(id => $(id).addEventListener("input", refilter));
  $("more").addEventListener("click", () => { shown += PAGE; renderGrid(); });

  // ---------------------------------------------------------------- motion
  // Only things still below the screen are hidden, so nothing visible ever blinks out.
  function animate() {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in"); io.unobserve(e.target);
      setTimeout(() => e.target.classList.remove("rv", "in"), 1800);
    }), { rootMargin: "0px 0px -6% 0px" });
    document.querySelectorAll(".sec-head, .cat, .card, .offer, .bridal-img, .bridal-text, .calc-sec > *, .shop-front, .shop-text, .gallery figure, .visit > *").forEach(el => {
      if (el.getBoundingClientRect().top < innerHeight) return;
      const nth = [...el.parentNode.children].indexOf(el);
      el.style.setProperty("--d", (el.matches(".cat, .card") ? nth % (el.matches(".cat") ? 6 : 4) * 0.08 : 0) + "s");
      el.classList.add("rv"); io.observe(el);
    });
  }
  const onScroll = () => document.querySelector(".top").classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // ---------------------------------------------------------------- start
  try {
    let offers, gallery;
    [S, cats, products, offers, gallery] = await Promise.all([DB.settings(), DB.list("categories", { activeOnly: true }),
      DB.list("products", { activeOnly: true }), DB.list("offers", { activeOnly: true }), DB.list("gallery", { activeOnly: true })]);
    renderShop(); renderRates(); renderOffers(offers); renderCats(); renderGrid(); syncWish(); fillRate(); renderCalc();
    $("gallery").innerHTML = gallery.map(g => `<figure><img src="${esc(imgUrl(g.image))}" alt="${esc(g.caption)}" loading="lazy">${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ""}</figure>`).join("");
    if (!DB.live) { $("previewNote").hidden = false; $("previewNote").textContent = "Preview: these are sample pieces with stock photos. The shop's own pieces appear here once the database is connected."; }
    animate();
    const map = document.querySelector(".map"); // set after the page has its full height, so lazy loading really waits
    map.src = map.dataset.src;
    const p = byId(new URLSearchParams(location.search).get("p"));
    if (p) openPiece(p, false);
  } catch (err) {
    console.error(err);
    $("grid").innerHTML = '<div class="empty"><h3>Could not load the jewellery</h3><p>Check your connection and reload, or call <a href="tel:+919708047000">+91 97080 47000</a>.</p></div>';
  }
})();
