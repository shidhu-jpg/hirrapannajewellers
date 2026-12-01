(async () => {
  const $ = id => document.getElementById(id);
  const view = $("view"), dlg = $("dlg");
  const TABS = [["home", "Today"], ["products", "Products"], ["categories", "Types"], ["offers", "Offers"], ["gallery", "Shop photos"], ["enquiries", "Enquiries"], ["settings", "Shop details"]];
  let tab = "home", data = {}, S = {}, find = "", findCat = "";

  function toast(msg, bad = false) {
    const t = $("toast");
    t.textContent = msg; t.className = "toast on" + (bad ? " bad" : "");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), bad ? 6000 : 2600);
  }
  // Runs an action with its button disabled and shows any failure.
  async function run(btn, fn) {
    if (btn) btn.disabled = true;
    try { await fn(); } catch (e) { console.error(e); toast(e.message || "Something went wrong", true); }
    finally { if (btn) btn.disabled = false; }
  }
  const val = v => (v = String(v).trim()) === "" ? null : v;
  const num = v => val(v) === null ? null : Number(v);
  const thumb = i => imgUrl(i) ? `<img src="${esc(imgUrl(i))}" alt="">` : '<span class="ph"></span>';
  const sel = (opts, cur) => opts.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(cur ?? "") ? " selected" : ""}>${esc(t)}</option>`; }).join("");
  const chk = (name, label, on) => `<label><input type="checkbox" name="${name}"${on ? " checked" : ""}>${label}</label>`;
  const inp = (name, label, v, attrs = "", hint = "", cls = "") => `<label class="${cls}">${label}<input name="${name}" value="${esc(v)}" ${attrs}>${hint ? `<small>${hint}</small>` : ""}</label>`;
  const dec = (step, extra = "") => `type="number" inputmode="decimal" min="0" step="${step}" ${extra}`;

  // Phone photos are large: shrink to 1600px before upload.
  async function shrink(file) {
    if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not a photo`);
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error(`${file.name} cannot be opened. Use a JPG or PNG photo.`); }
    const max = DB.live ? 1600 : 900, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = t => new Promise(r => c.toBlob(r, t, 0.84));
    const webp = await blob("image/webp");
    return webp?.type === "image/webp" ? webp : blob("image/jpeg");
  }

  // Photo picker. Photos upload on Save, so cancelling leaves nothing behind in storage.
  function photoField(root, initial, multiple) {
    let items = (initial || []).filter(i => imgUrl(i)).map(image => ({ image }));
    const before = items.map(i => i.image);
    root.innerHTML = `<label class="drop">${multiple ? "Choose photos, or drop them here" : "Choose a photo, or drop it here"}<input type="file" accept="image/*" ${multiple ? "multiple" : ""}></label><div class="photos"></div>`;
    const box = root.querySelector(".photos"), drop = root.querySelector(".drop"), input = root.querySelector("input");
    const draw = () => {
      box.innerHTML = items.map((it, i) => `<div class="photo"><img src="${esc(it.preview || imgUrl(it.image))}" alt="Photo ${i + 1}"><div>${
        multiple ? `<button type="button" data-l="${i}" aria-label="Move earlier"${i ? "" : " disabled"}>←</button>` : ""}<button type="button" data-x="${i}">Remove</button>${
        multiple ? `<button type="button" data-r="${i}" aria-label="Move later"${i < items.length - 1 ? "" : " disabled"}>→</button>` : ""}</div></div>`).join("");
    };
    const add = files => run(null, async () => {
      for (const f of files) {
        const blob = await shrink(f);
        const it = { blob, preview: URL.createObjectURL(blob) };
        if (multiple) items.push(it); else items = [it];
      }
      draw();
    });
    input.addEventListener("change", () => { const f = [...input.files]; input.value = ""; add(f); });
    ["dragover", "dragleave", "drop"].forEach(n => drop.addEventListener(n, e => {
      e.preventDefault(); drop.classList.toggle("over", n === "dragover");
      if (n === "drop") add(multiple ? [...e.dataTransfer.files] : [...e.dataTransfer.files].slice(0, 1));
    }));
    box.addEventListener("click", e => {
      const b = e.target.closest("button");
      if (!b) return;
      const { x, l, r } = b.dataset;
      if (x) items.splice(+x, 1);
      if (l) items.splice(+l - 1, 0, ...items.splice(+l, 1));
      if (r) items.splice(+r + 1, 0, ...items.splice(+r, 1));
      draw();
    });
    draw();
    return {
      async upload() {
        for (const it of items) if (!it.image) it.image = await DB.upload(it.blob);
        return items.map(i => i.image);
      },
      removed: () => before.filter(b => !items.some(i => i.image === b)) // delete these after the row is saved
    };
  }
  // The row is already saved or deleted by now, so a leftover file must not read as a failure.
  const cleanup = imgs => DB.deleteFiles(imgs).catch(e => console.warn("Old photo not removed from storage:", e.message));

  // ---------------------------------------------------------------- dialogs
  function openForm(title, fields, onSave) {
    dlg.innerHTML = `<form><h2>${title}</h2>${fields}<div class="foot"><p class="err" role="alert"></p><button class="btn alt" type="button" data-cancel>Cancel</button><button class="btn">Save</button></div></form>`;
    const form = dlg.querySelector("form");
    dlg.querySelector("[data-cancel]").onclick = () => dlg.close();
    form.onsubmit = async e => {
      e.preventDefault();
      const btn = form.querySelector(".foot .btn:last-child"), err = form.querySelector(".err");
      btn.disabled = true; btn.textContent = "Saving…"; err.textContent = "";
      try { await onSave(form.elements); dlg.close(); toast("Saved"); await load(); }
      catch (x) { console.error(x); err.textContent = x.message; }
      finally { btn.disabled = false; btn.textContent = "Save"; }
    };
    dlg.showModal();
    return form;
  }
  function confirmDelete(what, fn) {
    dlg.innerHTML = `<form><h2>Delete ${esc(what)}?</h2><p>This cannot be undone.</p><div class="foot"><button class="btn alt" type="button" data-cancel>Keep it</button><button class="btn bad">Delete</button></div></form>`;
    dlg.querySelector("[data-cancel]").onclick = () => dlg.close();
    dlg.querySelector("form").onsubmit = e => {
      e.preventDefault();
      run(dlg.querySelector(".bad"), async () => { await fn(); dlg.close(); toast("Deleted"); await load(); });
    };
    dlg.showModal();
  }

  function productForm(p = {}) {
    const isNew = !p.id;
    const form = openForm(isNew ? "Add product" : "Edit product", `<div data-photos></div><div class="form">
      ${inp("name", "Name", p.name, 'required maxlength="120"', "", "half")}
      <label class="half">Type<select name="category_id">${sel([["", "None"], ...data.categories.map(c => [c.id, c.name])], p.category_id)}</select></label>
      <label>Metal<select name="metal">${sel(["Gold", "Silver", "Diamond", "Platinum", "Other"], p.metal || "Gold")}</select></label>
      <label>Purity<select name="purity">${sel([["", "Not set"], "24K", "22K", "18K", "14K", "Silver"], isNew ? "22K" : p.purity)}</select></label>
      ${inp("weight_g", "Weight (g)", p.weight_g, dec("0.001"))}
      ${inp("making_percent", "Making charge (%)", p.making_percent ?? 0, dec("0.01", 'max="100"'))}
      ${inp("stone_charge", "Stone value (₹)", p.stone_charge ?? 0, dec("0.01"))}
      ${inp("fixed_price", "Fixed price (₹)", p.fixed_price, dec("0.01"), "Leave empty to price from weight and rate")}
      <p class="est full" id="est"></p>
      ${inp("code", "Design code", p.code, 'maxlength="40"', "", "half")}
      ${inp("sort_order", "Position", p.sort_order ?? 0, 'type="number" step="1"', "Smaller numbers come first", "half")}
      <label class="full">Description<textarea name="description" rows="3" maxlength="2000">${esc(p.description)}</textarea></label>
      <div class="checks full">${chk("is_active", "Show on website", p.is_active ?? true)}${chk("in_stock", "In shop now", p.in_stock ?? true)}${chk("is_featured", "Favourite", p.is_featured)}${chk("is_new", "New design", p.is_new)}${chk("is_bridal", "Bridal", p.is_bridal)}${chk("is_hallmarked", "BIS hallmarked", p.is_hallmarked)}</div></div>`,
      async f => {
        const images = await photos.upload();
        const row = {
          ...(isNew ? {} : { id: p.id }), name: f.name.value.trim(), category_id: val(f.category_id.value), metal: f.metal.value, purity: val(f.purity.value),
          weight_g: num(f.weight_g.value), making_percent: num(f.making_percent.value) ?? 0, stone_charge: num(f.stone_charge.value) ?? 0, fixed_price: num(f.fixed_price.value),
          code: val(f.code.value), sort_order: num(f.sort_order.value) ?? 0, description: val(f.description.value), images
        };
        for (const k of ["is_active", "in_stock", "is_featured", "is_new", "is_bridal", "is_hallmarked"]) row[k] = f[k].checked;
        await DB.save("products", row);
        await cleanup(photos.removed());
      });
    const photos = photoField(form.querySelector("[data-photos]"), p.images, true);
    const est = () => {
      const f = form.elements;
      const e = priceOf({ purity: f.purity.value, weight_g: f.weight_g.value, making_percent: f.making_percent.value, stone_charge: f.stone_charge.value, fixed_price: f.fixed_price.value }, { ...S, show_prices: true });
      $("est").textContent = !e ? "Website will show \"Ask for price\" (needs weight and today's rate for this purity, or a fixed price)."
        : (e.fixed ? `Website price: ${rupees(e.total)}` : `Website price: about ${rupees(e.total)} including GST`) + (S.show_prices ? "" : ". Prices are hidden in Shop details.");
    };
    form.addEventListener("input", est); est();
  }

  // Many photos at once: each photo becomes one hidden draft to fill in later.
  function bulkForm() {
    const form = openForm("Add many products", `<p class="muted">Each photo becomes one product. They stay hidden from the website until you open each one, fill in the details and tick Show on website.</p>
      <label>Type for all of them<select name="category_id">${sel([["", "None"], ...data.categories.map(c => [c.id, c.name])])}</select></label><div data-photos></div>`,
      async f => {
        const imgs = await photos.upload();
        if (!imgs.length) throw new Error("Choose at least one photo.");
        for (const [i, im] of imgs.entries()) {
          if (saved.has(im)) continue; // already saved before an earlier failure
          await DB.save("products", { name: `New piece ${i + 1}`, category_id: val(f.category_id.value), metal: "Gold", purity: "22K", making_percent: 0, stone_charge: 0, images: [im], is_active: false, in_stock: true, sort_order: 0 });
          saved.add(im);
        }
      });
    const saved = new Set();
    const photos = photoField(form.querySelector("[data-photos]"), [], true);
  }

  function categoryForm(c = {}) {
    const form = openForm(c.id ? "Edit type" : "Add type", `<div data-photos></div><div class="form">${inp("name", "Name", c.name, 'required maxlength="60"', "", "half")}${inp("name_hi", "Name in Hindi", c.name_hi, 'maxlength="60"', "", "half")}${inp("sort_order", "Position", c.sort_order ?? 0, 'type="number" step="1"')}<div class="checks full">${chk("is_active", "Show on website", c.is_active ?? true)}</div></div>`,
      async f => {
        const [image = null] = await photos.upload();
        await DB.save("categories", { ...(c.id && { id: c.id }), name: f.name.value.trim(), name_hi: val(f.name_hi.value), sort_order: num(f.sort_order.value) ?? 0, is_active: f.is_active.checked, image });
        await cleanup(photos.removed());
      });
    const photos = photoField(form.querySelector("[data-photos]"), [c.image], false);
  }
  function offerForm(o = {}) {
    const form = openForm(o.id ? "Edit offer" : "Add offer", `<div data-photos></div><div class="form">${inp("title", "Title", o.title, 'required maxlength="100"', "", "full")}<label class="full">Details<textarea name="detail" rows="3" maxlength="500">${esc(o.detail)}</textarea></label>${inp("starts_on", "Starts", o.starts_on, 'type="date"')}${inp("ends_on", "Ends", o.ends_on, 'type="date"', "Hides itself after this day")}${inp("sort_order", "Position", o.sort_order ?? 0, 'type="number" step="1"')}<div class="checks full">${chk("is_active", "Show on website", o.is_active ?? true)}</div></div>`,
      async f => {
        if (f.starts_on.value && f.ends_on.value && f.ends_on.value < f.starts_on.value) throw new Error("The end date is before the start date.");
        const [image = null] = await photos.upload();
        await DB.save("offers", { ...(o.id && { id: o.id }), title: f.title.value.trim(), detail: val(f.detail.value), starts_on: val(f.starts_on.value), ends_on: val(f.ends_on.value), sort_order: num(f.sort_order.value) ?? 0, is_active: f.is_active.checked, image });
        await cleanup(photos.removed());
      });
    const photos = photoField(form.querySelector("[data-photos]"), [o.image], false);
  }
  function galleryForm(g = {}) {
    const form = openForm(g.id ? "Edit photo" : "Add shop photo", `<div data-photos></div><div class="form">${inp("caption", "Caption", g.caption, 'maxlength="140"', "", "full")}${inp("sort_order", "Position", g.sort_order ?? 0, 'type="number" step="1"')}<div class="checks full">${chk("is_active", "Show on website", g.is_active ?? true)}</div></div>`,
      async f => {
        const [image] = await photos.upload();
        if (!image) throw new Error("Choose a photo.");
        await DB.save("gallery", { ...(g.id && { id: g.id }), caption: val(f.caption.value), sort_order: num(f.sort_order.value) ?? 0, is_active: f.is_active.checked, image });
        await cleanup(photos.removed());
      });
    const photos = photoField(form.querySelector("[data-photos]"), [g.image], false);
  }
  const FORMS = { products: productForm, categories: categoryForm, offers: offerForm, gallery: galleryForm };

  // ---------------------------------------------------------------- screens
  const acts = (t, id, extra = "") => `<div class="acts">${extra}<button class="btn alt" type="button" data-edit="${t}" data-id="${esc(id)}">Edit</button><button class="btn bad" type="button" data-del="${t}" data-id="${esc(id)}">Delete</button></div>`;
  const hidden = r => r.is_active ? "" : '<span class="tag warnt">Hidden</span>';
  const empty = t => `<p class="empty">${t}</p>`;
  const catName = id => data.categories.find(c => c.id === id)?.name || "No type";

  const SCREENS = {
    home() {
      const fresh = data.enquiries.filter(e => e.status === "new").length;
      return `<form class="panel" id="rateForm"><div><h2>Today's rate, per gram</h2><p class="muted">${S.rates_updated_at ? "Last changed " + new Date(S.rates_updated_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Not set yet. The website says \"Ask today's rate\"."}</p></div>
        <div class="form">${[["rate_24k", "24K gold"], ["rate_22k", "22K gold (916)"], ["rate_18k", "18K gold"], ["rate_14k", "14K gold"], ["rate_silver", "Silver"]].map(([k, l]) => inp(k, l + " (₹)", S[k], dec("0.01"))).join("")}</div>
        <div><button class="btn">Save rates</button></div></form>
        <div class="panel stats"><span><b>${data.products.filter(p => p.is_active).length}</b>on website</span><span><b>${data.products.filter(p => !p.is_active).length}</b>hidden</span><span><b>${data.products.filter(p => !p.images?.length).length}</b>without photo</span><span><b>${fresh}</b>new enquiries</span></div>
        <div class="bar"><button class="btn" type="button" data-add="products">Add product</button><button class="btn alt" type="button" id="bulk">Add many from photos</button><a class="btn alt" href="./" target="_blank">Open website</a></div>`;
    },
    products() {
      const q = find.toLowerCase();
      const list = data.products.filter(p => (!findCat || p.category_id === findCat) && `${p.name} ${p.code || ""}`.toLowerCase().includes(q));
      return `<div class="bar"><h2>Products</h2><input type="search" id="find" placeholder="Name or code" aria-label="Find product" value="${esc(find)}"><select id="findCat" aria-label="Type">${sel([["", "All types"], ...data.categories.map(c => [c.id, c.name])], findCat)}</select><button class="btn alt" type="button" id="bulk">Add many</button><button class="btn" type="button" data-add="products">Add product</button></div>
        <div class="list">${list.map(p => {
          const e = priceOf(p, { ...S, show_prices: true });
          return `<div class="item${p.is_active ? "" : " off"}">${thumb(p.images?.[0])}<div><b>${esc(p.name)}</b> <span class="muted">${esc(p.code)}</span><br>${hidden(p)}${p.in_stock ? "" : '<span class="tag warnt">On order</span>'}<span class="tag">${esc(catName(p.category_id))}</span><span class="muted">${esc([p.purity, Number(p.weight_g) ? Number(p.weight_g) + " g" : "", e ? rupees(e.total) : "Ask for price"].filter(Boolean).join(" · "))}</span></div>${
            acts("products", p.id, `<button class="btn alt" type="button" data-flip="products" data-id="${esc(p.id)}">${p.is_active ? "Hide" : "Show"}</button>`)}</div>`;
        }).join("") || empty(data.products.length ? "No product matches." : "No products yet. Add the first one.")}</div>`;
    },
    categories: () => `<div class="bar"><h2>Types of jewellery</h2><button class="btn" type="button" data-add="categories">Add type</button></div><div class="list">${data.categories.map(c => `<div class="item${c.is_active ? "" : " off"}">${thumb(c.image)}<div><b>${esc(c.name)}</b> ${esc(c.name_hi)}<br>${hidden(c)}<span class="muted">${data.products.filter(p => p.category_id === c.id).length} products</span></div>${acts("categories", c.id)}</div>`).join("") || empty("No types yet.")}</div>`,
    offers: () => `<div class="bar"><h2>Offers</h2><button class="btn" type="button" data-add="offers">Add offer</button></div><div class="list">${data.offers.map(o => `<div class="item${o.is_active ? "" : " off"}">${thumb(o.image)}<div><b>${esc(o.title)}</b><br>${hidden(o)}<span class="muted">${esc([o.starts_on && "from " + o.starts_on, o.ends_on && "till " + o.ends_on].filter(Boolean).join(" ") || "No end date")}</span></div>${acts("offers", o.id)}</div>`).join("") || empty("No offers. Add one and it appears on the home page.")}</div>`,
    gallery: () => `<div class="bar"><h2>Shop photos</h2><button class="btn" type="button" data-add="gallery">Add photo</button></div><div class="list">${data.gallery.map(g => `<div class="item${g.is_active ? "" : " off"}">${thumb(g.image)}<div><b>${esc(g.caption || "No caption")}</b><br>${hidden(g)}</div>${acts("gallery", g.id)}</div>`).join("") || empty("No extra photos yet. They appear under Our shop.")}</div>`,
    enquiries: () => `<div class="bar"><h2>Enquiries</h2></div><div class="list">${data.enquiries.map(e => {
      const d = e.phone.replace(/\D/g, ""), wa = d.length === 10 ? "91" + d : d;
      return `<div class="item noimg"><div><b>${esc(e.name)}</b> ${esc(e.phone)} <span class="tag">${{ general: "Question", visit: "Visit", custom: "Custom order", product: "Saved pieces" }[e.kind]}</span><span class="muted">${new Date(e.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>${e.visit_date ? `<br>Visit on ${esc(e.visit_date)}` : ""}${e.items ? `<br>Pieces: ${esc(e.items)}` : ""}${e.message ? `<br>${esc(e.message)}` : ""}</div>
        <div class="acts"><select data-status="${esc(e.id)}" aria-label="Status">${sel([["new", "New"], ["contacted", "Contacted"], ["closed", "Closed"]], e.status)}</select><a class="btn alt" href="tel:${esc(e.phone.replace(/[^\d+]/g, ""))}">Call</a><a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/${wa}">WhatsApp</a><button class="btn bad" type="button" data-del="enquiries" data-id="${esc(e.id)}">Delete</button></div></div>`;
    }).join("") || empty("No enquiries yet.")}</div>`,
    settings: () => `<form class="panel" id="setForm"><h2>Shop details</h2><div class="form">
      ${inp("shop_name", "Shop name", S.shop_name, 'required maxlength="80"', "", "half")}${inp("shop_name_hi", "Shop name in Hindi", S.shop_name_hi, 'required maxlength="80"', "", "half")}
      ${inp("phone", "Phone", S.phone, 'type="tel"')}${inp("whatsapp", "WhatsApp number", S.whatsapp, 'pattern="[0-9]{10,15}" title="Digits only, with 91 in front"', "Digits only, starting with 91")}${inp("email", "Email", S.email, 'type="email"')}
      ${inp("address", "Address", S.address, "", "", "full")}${inp("landmark", "Landmark", S.landmark, "", "", "half")}${inp("hours", "Opening hours", S.hours, "", "", "half")}
      ${inp("maps_url", "Google Maps link", S.maps_url, 'type="url" pattern="https://.*"', "", "full")}${inp("instagram_url", "Instagram link", S.instagram_url, 'type="url" pattern="https://.*"', "", "half")}${inp("facebook_url", "Facebook link", S.facebook_url, 'type="url" pattern="https://.*"', "", "half")}
      ${inp("announcement", "Message bar at the top of the website", S.announcement, 'maxlength="160"', "Leave empty to hide", "full")}
      ${inp("gst_percent", "GST (%)", S.gst_percent ?? 3, dec("0.01", 'max="30" required'))}<div class="checks full">${chk("show_prices", "Show prices on the website", S.show_prices)}</div></div><div><button class="btn">Save details</button></div></form>
      ${DB.live ? `<form class="panel" id="pwForm"><h3>Change password</h3><div class="form">${inp("pw", "New password", "", 'type="password" minlength="10" required autocomplete="new-password"', "At least 10 characters")}</div><div><button class="btn alt">Change password</button></div></form>` : ""}`
  };

  function render() {
    const fresh = data.enquiries.filter(e => e.status === "new").length;
    $("tabs").innerHTML = TABS.map(([k, n]) => `<button type="button" data-tab="${k}"${k === tab ? ' aria-current="page"' : ""}>${n}${k === "enquiries" && fresh ? `<i>${fresh}</i>` : ""}</button>`).join("");
    view.innerHTML = SCREENS[tab]();
  }
  async function load() {
    const names = ["products", "categories", "offers", "gallery", "enquiries"];
    const [s, ...rows] = await Promise.all([DB.settings(), ...names.map(n => DB.list(n))]);
    S = s; names.forEach((n, i) => (data[n] = rows[i]));
    render();
  }

  // ---------------------------------------------------------------- events
  document.addEventListener("click", ev => {
    const t = ev.target.closest("button");
    if (!t) return;
    const d = t.dataset;
    if (d.tab) { tab = d.tab; render(); scrollTo(0, 0); }
    else if (d.add) FORMS[d.add]();
    else if (d.edit) FORMS[d.edit](data[d.edit].find(r => r.id === d.id));
    else if (d.flip) run(t, async () => { const r = data[d.flip].find(x => x.id === d.id); await DB.update(d.flip, d.id, { is_active: !r.is_active }); await load(); });
    else if (d.del) {
      const r = data[d.del].find(x => x.id === d.id);
      confirmDelete(r.name || r.title || r.caption || "this photo", async () => { await DB.remove(d.del, d.id); await cleanup(r.images || [r.image]); });
    } else if (t.id === "bulk") bulkForm();
    else if (t.id === "reset") { DB.resetPreview(); run(t, load); }
    else if (t.id === "logout") run(t, async () => { await DB.auth.signOut(); location.href = DB.live ? "admin.html" : "./"; });
  });
  view.addEventListener("input", ev => {
    if (ev.target.id !== "find" && ev.target.id !== "findCat") return;
    find = $("find").value; findCat = $("findCat").value;
    const id = ev.target.id, pos = ev.target.selectionStart;
    render();
    $(id).focus();
    if (id === "find") $(id).setSelectionRange(pos, pos);
  });
  view.addEventListener("change", ev => {
    const id = ev.target.dataset.status;
    if (id) run(ev.target, async () => { await DB.update("enquiries", id, { status: ev.target.value }); toast("Saved"); await load(); });
  });
  view.addEventListener("submit", ev => {
    ev.preventDefault();
    const form = ev.target, f = form.elements, btn = form.querySelector("button.btn");
    run(btn, async () => {
      if (form.id === "pwForm") { await DB.auth.changePassword(f.pw.value); form.reset(); return toast("Password changed"); }
      const patch = {};
      if (form.id === "rateForm") {
        for (const k of ["rate_24k", "rate_22k", "rate_18k", "rate_14k", "rate_silver"]) patch[k] = num(f[k].value) || null;
        patch.rates_updated_at = new Date().toISOString();
      } else {
        for (const k of ["shop_name", "shop_name_hi", "phone", "whatsapp", "email", "address", "landmark", "hours", "maps_url", "instagram_url", "facebook_url", "announcement"]) patch[k] = val(f[k].value);
        patch.gst_percent = num(f.gst_percent.value); patch.show_prices = f.show_prices.checked;
      }
      await DB.update("settings", 1, patch);
      toast("Saved"); await load();
    });
  });

  // ---------------------------------------------------------------- start
  async function start() {
    const ok = await DB.auth.isAdmin();
    $("login").hidden = ok; $("app").hidden = !ok;
    if (ok) { $("previewWarn").hidden = DB.live; await load(); }
    return ok;
  }
  $("login").addEventListener("submit", async ev => {
    ev.preventDefault();
    const f = ev.target.elements, btn = ev.target.querySelector(".btn");
    btn.disabled = true; $("loginErr").textContent = "";
    try {
      await DB.auth.signIn(f.email.value.trim(), f.password.value);
      if (!await start()) { await DB.auth.signOut(); $("loginErr").textContent = "This account is not an owner of the shop."; }
    } catch (e) { $("loginErr").textContent = e.message; }
    finally { btn.disabled = false; }
  });
  try { await start(); } catch (e) { console.error(e); $("login").hidden = false; $("loginErr").textContent = e.message; }
})();
