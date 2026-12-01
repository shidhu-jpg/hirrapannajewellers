// One data API over two backends: Supabase when configured, this browser's storage otherwise.
(() => {
  const cfg = window.HP_CONFIG;
  const live = Boolean(cfg.supabaseUrl && cfg.supabaseKey);
  const sb = live ? supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;
  const KEY = "hp-preview-v2";

  const ORDER = {
    categories: [["sort_order", true], ["name", true]],
    products: [["sort_order", true], ["created_at", false]],
    offers: [["sort_order", true], ["created_at", false]],
    gallery: [["sort_order", true], ["created_at", false]],
    enquiries: [["created_at", false]]
  };

  // ---- preview backend
  const now = () => new Date().toISOString();
  function seed() {
    const cats = [
      ["Necklaces", "हार", "lt-s5"], ["Earrings", "झुमके", "lt-e3"], ["Rings", "अंगूठी", "lt-r5"],
      ["Bangles", "चूड़ी कंगन", "lt-b5"], ["Chains", "चेन", "lt-c2"], ["Bridal", "दुल्हन सेट", "hero"]
    ].map(([name, name_hi, img], i) => ({ id: "c" + i, name, name_hi, image: { url: `images/${img}.webp` }, sort_order: i * 10, is_active: true }));
    const products = [
      ["Panna drop necklace", 0, "lt-s5", "Silver", "Silver", 1, 1, 0], ["Pink stone halo ring", 2, "lt-r5", "Diamond", "18K", 1, 1, 0],
      ["Rose gold swirl earrings", 1, "lt-e3", "Gold", "18K", 1, 1, 0], ["Ruby bridal kada", 3, "lt-b5", "Gold", "22K", 1, 0, 1],
      ["Couple bands", 2, "lt-r4", "Gold", "22K", 1, 0, 0], ["Gold drop earrings", 1, "lt-e2", "Gold", "22K", 1, 0, 0],
      ["Layered necklace", 0, "lt-d4", "Diamond", "18K", 0, 1, 0], ["Carved bangles", 3, "lt-c1", "Gold", "22K", 0, 0, 1],
      ["Hira solitaire ring", 2, "lt-d7", "Diamond", "18K", 0, 0, 0], ["Ring pendant", 0, "lt-n4", "Gold", "22K", 0, 1, 0],
      ["Hira line bracelet", 3, "lt-br1", "Diamond", "18K", 0, 0, 0], ["Link chain", 4, "lt-c2", "Silver", "Silver", 0, 0, 0]
    ].map(([name, c, img, metal, purity, f, n, b], i) => ({
      id: "p" + i, category_id: "c" + c, name, code: null, description: null, metal, purity, weight_g: null, making_percent: 0,
      stone_charge: 0, fixed_price: null, images: [{ url: `images/${img}.webp` }], is_featured: !!f, is_new: !!n, is_bridal: !!b,
      is_hallmarked: false, in_stock: true, is_active: true, sort_order: i, created_at: now()
    }));
    return {
      settings: [{
        id: 1, shop_name: "Hira Panna Jewellers", shop_name_hi: "हीरा पन्ना ज्वेलर्स", phone: "+91 97080 47000", whatsapp: "919708047000",
        address: "Tal, Netajee Subhash Colony, Balua, Motihari, Bihar 845401", landmark: "Beside Pandey College", hours: "9 AM to 8 PM",
        maps_url: "https://maps.app.goo.gl/UCnwdRSdHo9WEgc4A", gst_percent: 3, show_prices: true
      }],
      categories: cats, products, offers: [], gallery: [], enquiries: []
    };
  }
  let mem = null;
  function local() {
    if (mem) return mem;
    try { mem = JSON.parse(localStorage.getItem(KEY)); } catch { /* blocked or corrupt storage */ }
    return (mem = mem || seed());
  }
  function commit(next) {
    try { localStorage.setItem(KEY, JSON.stringify(next)); }
    catch { throw new Error("Preview storage is full. Connect Supabase to upload more photos."); }
    mem = next;
  }
  function sortRows(table, rows) {
    return [...rows].sort((a, b) => {
      for (const [k, asc] of ORDER[table] || []) {
        if (a[k] === b[k]) continue;
        return ((a[k] ?? "") < (b[k] ?? "") ? -1 : 1) * (asc ? 1 : -1);
      }
      return 0;
    });
  }
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

  window.DB = {
    live,
    async list(table, { activeOnly = false } = {}) {
      if (!live) return sortRows(table, structuredClone(local()[table]).filter(r => !activeOnly || r.is_active));
      const out = []; // Supabase returns at most 1000 rows per request, so page through.
      for (let from = 0; ; from += 1000) {
        let q = sb.from(table).select("*");
        if (activeOnly) q = q.eq("is_active", true);
        for (const [k, ascending] of ORDER[table] || []) q = q.order(k, { ascending });
        const rows = check(await q.order("id").range(from, from + 999));
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    async settings() {
      if (!live) return structuredClone(local().settings[0]);
      return check(await sb.from("settings").select("*").eq("id", 1).maybeSingle()) || { id: 1, gst_percent: 3, show_prices: true };
    },
    async save(table, row) {
      if (live) {
        const q = row.id ? sb.from(table).upsert(row) : sb.from(table).insert(row);
        return check(await q.select().single());
      }
      const next = structuredClone(local()), rows = next[table];
      let i = rows.findIndex(r => r.id === row.id);
      if (i >= 0) rows[i] = { ...rows[i], ...row };
      else i = rows.push({ sort_order: 0, is_active: true, ...row, id: crypto.randomUUID(), created_at: now() }) - 1;
      commit(next);
      return structuredClone(rows[i]);
    },
    async update(table, id, patch) {
      if (live) return check(await sb.from(table).update(patch).eq("id", id).select().single());
      const next = structuredClone(local());
      Object.assign(next[table].find(r => r.id === id), patch);
      commit(next);
    },
    async remove(table, id) {
      if (live) return check(await sb.from(table).delete().eq("id", id).select("id").single());
      const next = structuredClone(local());
      next[table] = next[table].filter(r => r.id !== id);
      if (table === "categories") next.products.forEach(p => { if (p.category_id === id) p.category_id = null; });
      commit(next);
    },
    async enquire(row) {
      if (!live) return DB.save("enquiries", { ...row, status: "new" });
      const { error } = await sb.from("enquiries").insert(row); // no select: visitors cannot read enquiries
      if (error) throw new Error(error.message);
    },
    async upload(blob) {
      if (!live) return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res({ url: r.result });
        r.onerror = () => rej(r.error);
        r.readAsDataURL(blob);
      });
      const path = `${now().slice(0, 7)}/${crypto.randomUUID()}.${blob.type.split("/")[1]}`;
      check(await sb.storage.from(cfg.bucket).upload(path, blob, { contentType: blob.type, cacheControl: "31536000" }));
      return { url: sb.storage.from(cfg.bucket).getPublicUrl(path).data.publicUrl, path };
    },
    async deleteFiles(images) {
      const paths = images.map(i => i?.path).filter(Boolean);
      if (live && paths.length) check(await sb.storage.from(cfg.bucket).remove(paths));
    },
    resetPreview() { localStorage.removeItem(KEY); mem = null; },
    auth: {
      async isAdmin() {
        if (!live) return true;
        const { data } = await sb.auth.getSession();
        if (!data.session) return false;
        return check(await sb.from("admins").select("user_id").eq("user_id", data.session.user.id)).length > 0;
      },
      async signIn(email, password) { check(await sb.auth.signInWithPassword({ email, password })); },
      async changePassword(password) { check(await sb.auth.updateUser({ password })); },
      async signOut() { if (live) await sb.auth.signOut(); }
    }
  };

  // ---- shared helpers
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  window.esc = v => String(v ?? "").replace(/[&<>"']/g, c => ESC[c]);
  window.safeUrl = u => /^(https:\/\/|images\/|data:image\/)/.test(u || "") ? u : "";
  window.imgUrl = i => safeUrl(i?.url);
  window.rupees = n => "₹" + Math.round(n).toLocaleString("en-IN");
  window.rateFor = (s, purity) =>
    Number({ "24K": s.rate_24k, "22K": s.rate_22k, "18K": s.rate_18k, "14K": s.rate_14k, Silver: s.rate_silver }[purity]) || null;
  // Estimate = (weight x rate + making + stones) + GST. Null when anything needed is missing.
  window.priceOf = (p, s) => {
    if (!s.show_prices) return null;
    if (Number(p.fixed_price)) return { total: Number(p.fixed_price), fixed: true };
    const rate = rateFor(s, p.purity), w = Number(p.weight_g);
    if (!rate || !w) return null;
    const metal = w * rate, making = metal * (Number(p.making_percent) || 0) / 100, stone = Number(p.stone_charge) || 0;
    const gst = (metal + making + stone) * Number(s.gst_percent ?? 3) / 100;
    return { rate, metal, making, stone, gst, total: metal + making + stone + gst };
  };
})();
