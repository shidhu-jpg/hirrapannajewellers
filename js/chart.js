// Today's market price box beside the calculator. Data: CoinGecko, PAX Gold (1 token = 1 oz gold) and
// Kinesis Silver (1 token = 1 oz silver), priced in INR, plus HP_CONFIG.marketPremium for import duty.
(() => {
  const box = document.getElementById("pchart");
  if (!box) return;
  const OZ = 31.1034768, TTL = 10 * 60000;
  const premium = 1 + (Number((window.HP_CONFIG || {}).marketPremium ?? 6) / 100);
  const ROWS = [ // [label, metal, grams, purity]
    ["Gold 24K", "gold", 10, 1, "10g"], ["Gold 22K (916)", "gold", 10, 0.916, "10g"], ["Gold 18K", "gold", 10, 0.75, "10g"],
    ["Silver", "silver", 1000, 1, "kg"], ["Silver", "silver", 10, 1, "10g"]
  ];
  const COINS = { gold: "pax-gold", silver: "kinesis-silver" };
  let started = false;

  box.innerHTML = `
    <div class="pc-head"><b>Today's price</b><span class="muted" id="pcDate"></span></div>
    <table class="pc-table"><thead><tr><th>Metal</th><th>Price</th><th>Since yesterday</th></tr></thead><tbody id="pcRows"></tbody></table>
    <p class="pc-note muted" id="pcNote">Loading live prices…</p>`;
  const $ = id => document.getElementById(id);
  const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");

  // Latest price and yesterday's closing price, both as ₹ per gram (24K / pure silver).
  async function fetchToday(metal) {
    const key = "hp-today-" + metal;
    try {
      const c = JSON.parse(sessionStorage.getItem(key));
      if (c && Date.now() - c.at < TTL) return c;
    } catch { /* storage blocked */ }
    const r = await fetch(`https://api.coingecko.com/api/v3/coins/${COINS[metal]}/market_chart?vs_currency=inr&days=2`);
    if (!r.ok) throw new Error(r.status === 429 ? "busy" : "http " + r.status);
    const p = (await r.json()).prices || [];
    if (!p.length) throw new Error("no data");
    const midnight = new Date().setHours(0, 0, 0, 0), before = p.filter(x => x[0] < midnight);
    const out = { at: Date.now(), now: p.at(-1)[1] / OZ * premium, prev: before.length ? before.at(-1)[1] / OZ * premium : 0, t: p.at(-1)[0] };
    try { sessionStorage.setItem(key, JSON.stringify(out)); } catch { /* storage blocked */ }
    return out;
  }

  function change(now, prev) {
    if (!prev) return "—";
    const pct = (now - prev) / prev * 100;
    if (Math.abs(pct) < 0.005) return "0.00%";
    return `<span class="${pct > 0 ? "pc-up" : "pc-down"}">${pct > 0 ? "▲" : "▼"} ${Math.abs(pct).toFixed(2)}%</span>`;
  }

  async function load() {
    $("pcDate").textContent = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
    try {
      const [gold, silver] = await Promise.all([fetchToday("gold"), fetchToday("silver")]), d = { gold, silver };
      $("pcRows").innerHTML = ROWS.map(([name, m, grams, purity, unit]) =>
        `<tr><td>${name}</td><td><b>${inr(d[m].now * grams * purity)}</b> <small>/ ${unit}</small></td><td>${change(d[m].now, d[m].prev)}</td></tr>`).join("");
      $("pcNote").textContent = `Market price, approx., before making and GST. Updated ${
        new Date(Math.max(gold.t, silver.t)).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}.`;
    } catch (e) {
      $("pcNote").innerHTML = (e.message === "busy" ? "Too many requests, try again in a minute. " : "Live prices are unavailable right now. ") +
        `<button type="button" class="pc-retry">Retry</button>`;
    }
  }

  box.addEventListener("click", ev => { if (ev.target.closest(".pc-retry")) load(); });
  setInterval(() => { if (started && !document.hidden) load(); }, TTL);
  // Only ask for data when the box scrolls near the screen.
  new IntersectionObserver((es, io) => {
    if (es.some(e => e.isIntersecting) && !started) { started = true; io.disconnect(); load(); }
  }, { rootMargin: "300px" }).observe(box);
})();
