// Live price chart beside the calculator. Data: CoinGecko, PAX Gold (1 token = 1 oz gold) and
// Kinesis Silver (1 token = 1 oz silver), priced in INR, plus HP_CONFIG.marketPremium for import duty.
(() => {
  const box = document.getElementById("pchart");
  if (!box) return;
  const OZ = 31.1034768, TTL = 10 * 60000;
  const premium = 1 + (Number((window.HP_CONFIG || {}).marketPremium ?? 6) / 100);
  const METALS = {
    gold: { coin: "pax-gold", unit: "10g", grams: 10, name: "Gold 24K" },
    silver: { coin: "kinesis-silver", unit: "kg", grams: 1000, name: "Silver" }
  };
  const RANGES = { 7: "7 days", 30: "1 month", 90: "3 months", 365: "1 year" };
  let metal = "gold", days = 30, pts = [], hover = -1, started = false;

  box.innerHTML = `
    <div class="pc-ctl">
      <div class="pc-seg" role="group" aria-label="Metal">${Object.entries(METALS).map(([k, m]) =>
        `<button type="button" data-metal="${k}" aria-pressed="${k === metal}">${m.name}</button>`).join("")}</div>
      <div class="pc-seg" role="group" aria-label="Time range">${Object.entries(RANGES).map(([d, n]) =>
        `<button type="button" data-days="${d}" aria-pressed="${+d === days}" aria-label="${n}">${{ 7: "7D", 30: "1M", 90: "3M", 365: "1Y" }[d]}</button>`).join("")}</div>
    </div>
    <div class="pc-head"><b id="pcNow">…</b><span id="pcMove"></span></div>
    <div class="pc-plot"><svg id="pcSvg" tabindex="0" role="img" aria-label="Price chart"></svg><div class="pc-tip" id="pcTip" hidden></div></div>
    <p class="pc-note muted" id="pcNote">Market price, approx., before making and GST.</p>
    <details class="pc-table"><summary>See the numbers</summary><table><thead><tr><th>Date</th><th>Price</th></tr></thead><tbody id="pcRows"></tbody></table></details>`;
  const $ = id => document.getElementById(id);
  const svg = $("pcSvg"), tip = $("pcTip");
  const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
  const short = n => n >= 1e5 ? "₹" + (n / 1e5).toFixed(n >= 1e6 ? 1 : 2) + "L" : inr(n);
  const when = (t, withTime) => new Date(t).toLocaleString("en-IN", withTime
    ? { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", year: days > 90 ? "2-digit" : undefined });

  async function fetchSeries() {
    const m = METALS[metal], key = `hp-chart-${metal}-${days}`;
    try {
      const c = JSON.parse(sessionStorage.getItem(key));
      if (c && Date.now() - c.at < TTL) return c.pts;
    } catch { /* storage blocked */ }
    const r = await fetch(`https://api.coingecko.com/api/v3/coins/${m.coin}/market_chart?vs_currency=inr&days=${days}`);
    if (!r.ok) throw new Error(r.status === 429 ? "busy" : "http " + r.status);
    const raw = (await r.json()).prices || [];
    // Keep at most ~240 points so hover stays smooth.
    const step = Math.max(1, Math.ceil(raw.length / 240));
    const out = raw.filter((_, i) => i % step === 0 || i === raw.length - 1).map(([t, v]) => [t, v / OZ * premium * m.grams]);
    if (out.length < 2) throw new Error("no data");
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), pts: out })); } catch { /* storage blocked */ }
    return out;
  }

  async function load() {
    box.classList.add("pc-loading");
    $("pcNote").textContent = "Loading live prices…";
    try {
      pts = await fetchSeries(); hover = -1;
      $("pcNote").textContent = "Market price, approx., before making and GST. Source: CoinGecko (gold- and silver-backed tokens).";
    } catch (e) {
      pts = [];
      $("pcNote").innerHTML = (e.message === "busy" ? "Too many requests, try again in a minute. " : "Live chart is unavailable right now. ") +
        `<button type="button" class="pc-retry">Retry</button>`;
    }
    box.classList.remove("pc-loading");
    draw();
  }

  function draw() {
    const m = METALS[metal];
    if (!pts.length) { svg.innerHTML = ""; $("pcNow").textContent = "—"; $("pcMove").textContent = ""; $("pcRows").innerHTML = ""; return; }
    const W = Math.max(280, svg.clientWidth || box.clientWidth), H = 230, P = { t: 14, r: 58, b: 26, l: 6 };
    const ts = pts.map(p => p[0]), vs = pts.map(p => p[1]);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const padY = (hi - lo) * 0.12 || hi * 0.01; lo -= padY; hi += padY;
    const x = t => P.l + (t - ts[0]) / (ts.at(-1) - ts[0]) * (W - P.l - P.r);
    const y = v => P.t + (hi - v) / (hi - lo) * (H - P.t - P.b);

    // Recessive grid: 4 horizontal lines with labels on the right.
    let grid = "";
    for (let i = 0; i <= 3; i++) {
      const v = lo + (hi - lo) * (i + 0.5) / 4, yy = y(v).toFixed(1);
      grid += `<line class="pc-grid" x1="${P.l}" x2="${W - P.r}" y1="${yy}" y2="${yy}"/><text class="pc-ax" x="${W - P.r + 8}" y="${yy}" dy=".35em">${short(v)}</text>`;
    }
    let xl = "";
    for (let i = 0; i < 4; i++) {
      const t = ts[0] + (ts.at(-1) - ts[0]) * (i + 0.5) / 4;
      xl += `<text class="pc-ax" x="${x(t).toFixed(1)}" y="${H - 6}" text-anchor="middle">${when(t, false)}</text>`;
    }
    const line = pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1)).join("");
    const area = `${line}L${x(ts.at(-1)).toFixed(1)},${H - P.b}L${x(ts[0]).toFixed(1)},${H - P.b}Z`;
    const i = hover >= 0 ? hover : pts.length - 1, [ht, hv] = pts[i];
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("height", H);
    svg.innerHTML = `<defs><linearGradient id="pcFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8436a" stop-opacity=".16"/><stop offset="1" stop-color="#b8436a" stop-opacity="0"/></linearGradient></defs>
      ${grid}<line class="pc-base" x1="${P.l}" x2="${W - P.r}" y1="${H - P.b}" y2="${H - P.b}"/>${xl}
      <path d="${area}" fill="url(#pcFill)"/><path class="pc-line" d="${line}"/>
      ${hover >= 0 ? `<line class="pc-cross" x1="${x(ht).toFixed(1)}" x2="${x(ht).toFixed(1)}" y1="${P.t}" y2="${H - P.b}"/>` : ""}
      <circle class="pc-dot" cx="${x(ht).toFixed(1)}" cy="${y(hv).toFixed(1)}" r="5"/>`;

    // Headline: the hovered or latest price, and the change over the range.
    const first = vs[0], last = vs.at(-1), d = last - first, pct = d / first * 100;
    $("pcNow").textContent = `${inr(hv)} / ${m.unit}`;
    $("pcMove").className = d >= 0 ? "pc-up" : "pc-down";
    $("pcMove").textContent = `${d >= 0 ? "▲" : "▼"} ${inr(Math.abs(d))} (${Math.abs(pct).toFixed(2)}%) in ${RANGES[days]}`;
    svg.setAttribute("aria-label", `${m.name} price per ${m.unit} over ${RANGES[days]}: from ${inr(first)} to ${inr(last)}, ${d >= 0 ? "up" : "down"} ${Math.abs(pct).toFixed(1)}%. Use left and right arrow keys to read values.`);

    if (hover >= 0) {
      tip.hidden = false;
      tip.innerHTML = `<small>${when(ht, days <= 90)}</small><b>${inr(hv)}</b>`;
      const px = x(ht) / W * svg.clientWidth;
      tip.style.left = Math.min(Math.max(px, 60), svg.clientWidth - 60) + "px";
      tip.style.top = (y(hv) / H * svg.clientHeight - 12) + "px";
    } else tip.hidden = true;

    // Table view: one row per day (last price of the day), newest first, up to 31 rows.
    const byDay = new Map();
    pts.forEach(([t, v]) => byDay.set(new Date(t).toDateString(), [t, v]));
    $("pcRows").innerHTML = [...byDay.values()].reverse().slice(0, 31)
      .map(([t, v]) => `<tr><td>${new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</td><td>${inr(v)} / ${m.unit}</td></tr>`).join("");
    draw.x = x; draw.W = W;
  }

  function pick(ev) {
    if (!pts.length || !draw.x) return;
    const r = svg.getBoundingClientRect(), vx = (ev.clientX - r.left) / r.width * draw.W;
    let best = 0, bd = Infinity;
    pts.forEach((p, i) => { const dd = Math.abs(draw.x(p[0]) - vx); if (dd < bd) { bd = dd; best = i; } });
    if (best !== hover) { hover = best; draw(); }
  }
  svg.addEventListener("pointermove", pick);
  svg.addEventListener("pointerdown", pick);
  svg.addEventListener("pointerleave", () => { hover = -1; draw(); });
  svg.addEventListener("keydown", ev => {
    if (!pts.length || !["ArrowLeft", "ArrowRight", "Home", "End", "Escape"].includes(ev.key)) return;
    ev.preventDefault();
    const cur = hover >= 0 ? hover : pts.length - 1;
    hover = ev.key === "Escape" ? -1 : ev.key === "Home" ? 0 : ev.key === "End" ? pts.length - 1
      : Math.min(pts.length - 1, Math.max(0, cur + (ev.key === "ArrowLeft" ? -1 : 1)));
    draw();
  });
  svg.addEventListener("blur", () => { hover = -1; draw(); });

  box.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.classList.contains("pc-retry")) return load();
    if (b.dataset.metal) metal = b.dataset.metal;
    else if (b.dataset.days) days = +b.dataset.days;
    else return;
    box.querySelectorAll("[data-metal]").forEach(x => x.setAttribute("aria-pressed", x.dataset.metal === metal));
    box.querySelectorAll("[data-days]").forEach(x => x.setAttribute("aria-pressed", +x.dataset.days === days));
    load();
  });

  new ResizeObserver(() => { if (pts.length) draw(); }).observe(box);
  // Only ask for data when the chart scrolls near the screen.
  new IntersectionObserver((es, io) => {
    if (es.some(e => e.isIntersecting) && !started) { started = true; io.disconnect(); load(); }
  }, { rootMargin: "300px" }).observe(box);
})();
