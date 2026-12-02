// Moving price band in the header: live market gold/silver (₹ per gram) plus the shop's own rates when set.
// Market = world spot (gold-api.com) x USD->INR (open.er-api.com) + Indian import duty (HP_CONFIG.marketPremium, %).
(() => {
  const OZ = 31.1034768, REFRESH = 60000, KEY = "hp-ticker";
  const premium = 1 + (Number((window.HP_CONFIG || {}).marketPremium ?? 6) / 100);
  const box = document.getElementById("ticker"), track = document.getElementById("tickerTrack");
  if (!box || !track) return;

  let market = null, prev = null, shop = [];
  try { prev = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage blocked */ }

  const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function move(now, before) {
    if (!before || !now) return "";
    const pct = (now - before) / before * 100;
    if (Math.abs(pct) < 0.005) return `<i class="tk-flat">• 0.00%</i>`;
    return pct > 0 ? `<i class="tk-up">▲ ${pct.toFixed(2)}%</i>` : `<i class="tk-down">▼ ${Math.abs(pct).toFixed(2)}%</i>`;
  }

  function items() {
    const out = [];
    if (market) {
      const p = prev && prev.gold && prev.silver ? prev : null;
      const g = market.gold, s = market.silver;
      out.push(`<span class="tk-tag"><b class="tk-live"></b>Live market</span>`);
      out.push(`<span>Gold 24K <b>${inr(g)}/g</b> ${move(g, p && p.gold)}</span>`);
      out.push(`<span>Gold 22K (916) <b>${inr(g * 0.916)}/g</b> ${move(g, p && p.gold)}</span>`);
      out.push(`<span>Gold 18K <b>${inr(g * 0.75)}/g</b> ${move(g, p && p.gold)}</span>`);
      out.push(`<span>Gold 24K, 10g <b>${inr(g * 10)}</b></span>`);
      out.push(`<span>Silver <b>${inr(s)}/g</b> ${move(s, p && p.silver)}</span>`);
      out.push(`<span>Silver 1kg <b>${inr(s * 1000)}</b></span>`);
    }
    if (shop.length) {
      out.push(`<span class="tk-tag">Our rate today</span>`);
      shop.forEach(([n, v]) => out.push(`<span>${esc(n)} <b>${inr(v)}/g</b></span>`));
    }
    if (market) out.push(`<span class="tk-note">Market rate approx., before making and GST · updated ${
      new Date(market.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>`);
    return out;
  }

  function render() {
    const list = items();
    box.hidden = !list.length;
    if (!list.length) return;
    const row = list.join("");
    // Two copies so the loop is seamless; the second is for looks only.
    track.innerHTML = `<div class="tk-row">${row}</div><div class="tk-row" aria-hidden="true">${row}</div>`;
    track.style.setProperty("--tk-dur", Math.max(25, list.length * 5) + "s");
  }

  async function load() {
    try {
      const get = u => fetch(u, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
      const [xau, xag, fx] = await Promise.all([
        get("https://api.gold-api.com/price/XAU"), get("https://api.gold-api.com/price/XAG"), get("https://open.er-api.com/v6/latest/USD")
      ]);
      const usdInr = Number(fx.rates && fx.rates.INR);
      if (!(xau.price > 0 && xag.price > 0 && usdInr > 0)) throw new Error("bad data");
      const next = { gold: xau.price / OZ * usdInr * premium, silver: xag.price / OZ * usdInr * premium, at: Date.now() };
      // Arrows compare with the last price this visitor saw (within 2 days), else the previous refresh.
      if (market) prev = market;
      else if (!prev || Date.now() - prev.at > 2 * 864e5) prev = null;
      market = next;
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    } catch (e) { console.warn("Live rates unavailable", e); }
    render();
  }

  window.HPTicker = {
    shop(S) {
      shop = [["24K gold", S.rate_24k], ["22K gold (916)", S.rate_22k], ["18K gold", S.rate_18k], ["14K gold", S.rate_14k], ["Silver", S.rate_silver]]
        .filter(r => Number(r[1]) > 0).map(([n, v]) => [n, Number(v)]);
      render();
    }
  };

  // Slide the band away while scrolling down; bring it back when scrolling up or near the top.
  const top = box.closest(".top");
  let lastY = scrollY;
  addEventListener("scroll", () => {
    const yNow = scrollY;
    if (yNow < 60) top.classList.remove("tk-off");
    else if (yNow > lastY + 4) top.classList.add("tk-off");
    else if (yNow < lastY - 4) top.classList.remove("tk-off");
    if (Math.abs(yNow - lastY) > 4) lastY = yNow;
  }, { passive: true });

  load();
  setInterval(() => { if (!document.hidden) load(); }, REFRESH);
})();
