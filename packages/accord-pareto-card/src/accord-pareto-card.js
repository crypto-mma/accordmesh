// Drop-in 2-line <accord-pareto-card> Web Component for the Open Agentic Web.
// Usage:
//   <script type="module" src="./accord-pareto-card.js"></script>
//   <accord-pareto-card></accord-pareto-card>

const SVG_NS = "http://www.w3.org/2000/svg";

export function buildParetoPlotGeometry(result, { width = 560, height = 270, pad = 44 } = {}) {
  const frontier = Array.isArray(result?.frontier) ? result.frontier : [];
  const dominated = Array.isArray(result?.dominated) ? result.dominated : [];
  const infeasible = Array.isArray(result?.infeasible) ? result.infeasible : [];
  const allPoints = [...frontier, ...dominated, ...infeasible];

  const costs = allPoints.map((b) => Number(b.totalCost || 0)).filter((n) => n > 0);
  const minCost = costs.length ? Math.min(...costs) - 120 : 2500;
  const maxCost = costs.length ? Math.max(...costs) + 120 : 4500;
  const costSpan = Math.max(100, maxCost - minCost);

  const plotW = width - pad * 2;
  const plotH = height - pad * 1.85;

  const project = (bundle, status) => {
    // Lower cost is further right (better) or left? Putting Cost on X-axis left-to-right (lower cost = left, higher flex = up) is standard & immediately intuitive.
    const xRatio = (Number(bundle.totalCost || minCost) - minCost) / costSpan;
    const yRatio = Number(bundle.objectives?.flexibility ?? 0.5);
    const x = Math.round((pad + xRatio * plotW) * 10) / 10;
    const y = Math.round((pad * 0.7 + (1 - yRatio) * plotH) * 10) / 10;
    const eco = Number(bundle.objectives?.eco ?? 0.75);
    const fit = Number(bundle.objectives?.fit ?? 0.8);
    const r = status === "frontier" ? Math.round((6 + eco * 6) * 10) / 10 : 4.5;
    return {
      bundleId: bundle.bundleId,
      label: bundle.label,
      totalCost: bundle.totalCost,
      couplingSurcharge: bundle.couplingSurcharge || 0,
      minFreeCancelDays: bundle.minFreeCancelDays || 0,
      flexibilityPct: Math.round(yRatio * 100),
      fitPct: Math.round(fit * 100),
      ecoPct: Math.round(eco * 100),
      tags: Array.isArray(bundle.tags) ? bundle.tags : [],
      status,
      x,
      y,
      r,
    };
  };

  const frontierPoints = frontier.map((b) => project(b, "frontier")).sort((a, b) => (a.x - b.x) || (a.y - b.y));
  const dominatedPoints = dominated.map((b) => project(b, "dominated"));
  const infeasiblePoints = infeasible.map((b) => project(b, "infeasible"));

  // Build the 2D Cost×Flexibility upper skyline envelope (monotonically improving flexibility as cost rises, no downward zigzag).
  const skylinePoints = [];
  let bestY = Infinity;
  for (const pt of frontierPoints) {
    if (pt.y < bestY - 0.5) {
      skylinePoints.push(pt);
      bestY = pt.y;
    }
  }

  return {
    width,
    height,
    pad,
    minCost: Math.round(minCost),
    maxCost: Math.round(maxCost),
    frontierPoints,
    skylinePoints,
    dominatedPoints,
    infeasiblePoints,
    polylinePoints: skylinePoints.map((p) => `${p.x},${p.y}`).join(" "),
  };
}

const BaseElement = typeof HTMLElement !== "undefined" ? HTMLElement : class {};

export class AccordParetoCard extends BaseElement {
  static observedAttributes = ["data-title", "selected-id"];

  constructor() {
    super();
    this._result = null;
    this._selectedId = null;
    if (typeof this.attachShadow === "function") {
      this._shadow = this.attachShadow({ mode: "open" });
    }
  }

  set result(value) {
    this._result = value;
    if (!this._selectedId || !(value?.frontier || []).some((b) => b.bundleId === this._selectedId)) {
      this._selectedId = value?.recommended?.bundleId || value?.frontier?.[0]?.bundleId || null;
    }
    this.render();
  }

  get result() {
    return this._result;
  }

  set selectedId(value) {
    this._selectedId = value;
    this.render();
  }

  get selectedId() {
    return this._selectedId;
  }

  connectedCallback() {
    this.render();
  }

  attributeChangedCallback(name, _oldVal, newVal) {
    if (name === "selected-id") {
      this._selectedId = newVal;
    }
    this.render();
  }

  selectBundle(bundleId) {
    this._selectedId = bundleId;
    this.render();
    const bundle = (this._result?.frontier || []).find((b) => b.bundleId === bundleId) || null;
    if (typeof this.dispatchEvent === "function" && typeof CustomEvent !== "undefined") {
      this.dispatchEvent(new CustomEvent("accord-select-bundle", {
        bubbles: true,
        composed: true,
        detail: { bundleId, bundle },
      }));
    }
  }

  render() {
    if (!this._shadow) {
      return;
    }
    const title = this.getAttribute("data-title") || "4-Objective Pareto Frontier";
    const result = this._result;

    this._shadow.replaceChildren();
    const style = document.createElement("style");
    style.textContent = `
      *,
      *::before,
      *::after {
        box-sizing: border-box;
      }
      :host {
        display: block;
        max-width: 100%;
        min-width: 0;
        font-family: "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #131b2e;
      }
      .card {
        background: #ffffff;
        border: 1px solid #c3c6d7;
        border-radius: 12px;
        padding: 16px;
        max-width: 100%;
        min-width: 0;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04), 0 4px 12px rgba(15, 23, 42, 0.03);
      }
      .head {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 12px;
        margin-bottom: 10px;
      }
      .head h3 {
        margin: 0;
        font-size: 15px;
        font-weight: 600;
        letter-spacing: -0.005em;
        color: #131b2e;
      }
      .meta {
        font-size: 12px;
        color: #434655;
        font-variant-numeric: tabular-nums;
      }
      .plot-wrap {
        background: #f2f3ff;
        border: 1px solid #c3c6d7;
        border-radius: 10px;
        padding: 8px;
        margin-bottom: 12px;
        max-width: 100%;
        min-width: 0;
      }
      .plot-scroll {
        width: 100%;
        max-width: 100%;
        overflow-x: auto;
        -webkit-overflow-scrolling: touch;
      }
      svg {
        width: 100%;
        height: auto;
        display: block;
      }
      .legend {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        font-size: 11px;
        color: #434655;
        margin-top: 6px;
        padding: 0 4px;
      }
      .dot {
        display: inline-block;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        margin-right: 4px;
        vertical-align: -1px;
      }
      .bundles {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
      }
      .bundle-btn {
        text-align: left;
        background: #ffffff;
        border: 1px solid #c3c6d7;
        border-radius: 10px;
        padding: 11px 12px;
        cursor: pointer;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
        font: inherit;
        color: inherit;
        min-width: 0;
      }
      .bundle-btn:hover {
        border-color: #2563eb;
      }
      .bundle-btn.selected {
        border-color: #006c4a;
        background: #faf8ff;
        box-shadow: 0 0 0 1px rgba(0, 108, 74, 0.25), 0 4px 12px rgba(0, 108, 74, 0.08);
      }
      .b-top {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 6px;
      }
      .b-price {
        font-size: 16px;
        font-weight: 700;
        color: #131b2e;
        font-variant-numeric: tabular-nums;
      }
      .b-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin: 6px 0;
      }
      .tag {
        font-size: 10px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 999px;
        background: #dbe1ff;
        color: #00174b;
      }
      .tag.nash {
        background: #82f5c1;
        color: #00714e;
      }
      .b-name {
        font-size: 12.5px;
        font-weight: 600;
        color: #131b2e;
        line-height: 1.35;
      }
      .b-metrics {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 6px;
        margin-top: 8px;
        font-size: 11px;
        color: #434655;
        font-variant-numeric: tabular-nums;
      }
      .b-metrics span {
        white-space: nowrap;
      }
      .b-coupling {
        margin-top: 6px;
        font-size: 11px;
        color: #ba1a1a;
      }
      @media (max-width: 900px) {
        .bundles {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 560px) {
        .plot-scroll svg {
          min-width: 540px;
        }
        .bundles {
          grid-template-columns: 1fr;
          gap: 8px;
        }
        .bundle-btn { padding: 10px 12px; }
        .b-metrics { display: none; }
        .b-tags { margin: 4px 0; }
      }
      .empty {
        padding: 18px 16px;
        text-align: center;
        font-size: 13px;
        color: #434655;
        background: #f2f3ff;
        border: 1px solid #c3c6d7;
        border-radius: 10px;
      }
    `;

    const card = document.createElement("div");
    card.className = "card";

    const head = document.createElement("div");
    head.className = "head";
    const h3 = document.createElement("h3");
    h3.textContent = title;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = result
      ? `${result.summary.totalEvaluated} combos · ${result.summary.frontierCount} Pareto-optimal · ${result.summary.infeasibleCount} filtered`
      : "Pareto frontier ready";
    head.append(h3, meta);
    card.append(head);

    if (!result || !result.frontier?.length) {
      const empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "All 27 combinations are over your private budget cap. Raise Hard Budget Cap in Buyer Mandate to see feasible coalitions.";
      card.append(empty);
      this._shadow.append(style, card);
      return;
    }

    const geom = buildParetoPlotGeometry(result);
    const plotWrap = document.createElement("div");
    plotWrap.className = "plot-wrap";

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${geom.width} ${geom.height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Pareto frontier scatter plot of total bundle cost versus cancellation flexibility");

    const addEl = (tag, attrs) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      svg.append(el);
      return el;
    };

    // Grid & axes
    for (let i = 0; i <= 4; i += 1) {
      const y = geom.pad * 0.7 + ((geom.height - geom.pad * 1.85) * i) / 4;
      addEl("line", { x1: geom.pad, y1: y, x2: geom.width - geom.pad, y2: y, stroke: "#e2e8f0", "stroke-width": 1 });
    }
    addEl("line", { x1: geom.pad, y1: geom.height - geom.pad * 1.15, x2: geom.width - geom.pad, y2: geom.height - geom.pad * 1.15, stroke: "#94a3b8", "stroke-width": 1.2 });
    addEl("line", { x1: geom.pad, y1: geom.pad * 0.7, x2: geom.pad, y2: geom.height - geom.pad * 1.15, stroke: "#94a3b8", "stroke-width": 1.2 });

    const xLabel = addEl("text", { x: geom.width / 2, y: geom.height - 8, "text-anchor": "middle", fill: "#475569", "font-size": 12 });
    xLabel.textContent = `Total Coalition Cost USD ($${geom.minCost.toLocaleString()} → $${geom.maxCost.toLocaleString()}, lower is left)`;
    const yLabel = addEl("text", { x: 15, y: geom.height / 2, "text-anchor": "middle", fill: "#475569", "font-size": 12, transform: `rotate(-90 15 ${geom.height / 2})` });
    yLabel.textContent = "Flexibility";

    // Infeasible & dominated background dots
    for (const pt of geom.infeasiblePoints) {
      addEl("circle", { cx: pt.x, cy: pt.y, r: 3.5, fill: "#fca5a5", opacity: 0.65 });
    }
    for (const pt of geom.dominatedPoints) {
      addEl("circle", { cx: pt.x, cy: pt.y, r: 4.5, fill: "#cbd5e1", opacity: 0.9 });
    }

    // 2D upper skyline envelope polyline (Cost x Flexibility, no downward zigzag)
    if (geom.skylinePoints.length > 1) {
      addEl("polyline", {
        points: geom.polylinePoints,
        fill: "none",
        stroke: "#1d4ed8",
        "stroke-width": 2,
        "stroke-dasharray": "5 3",
      });
    }

    // Draw all frontier circles first so labels sit cleanly on top
    for (const pt of geom.frontierPoints) {
      const isSelected = pt.bundleId === this._selectedId;
      const isNash = pt.bundleId === result.recommended?.bundleId;
      const circle = addEl("circle", {
        cx: pt.x,
        cy: pt.y,
        r: isSelected ? pt.r + 2.5 : pt.r,
        fill: isNash ? "#1d4ed8" : "#0ea5e9",
        stroke: isSelected ? "#0f172a" : "#ffffff",
        "stroke-width": isSelected ? 2.5 : 1.5,
        style: "cursor: pointer;",
      });
      circle.addEventListener("click", () => this.selectBundle(pt.bundleId));
    }

    // Smart collision-avoidance label placement with white halo, prioritizing Nash Winner & tagged corners
    const labelPriority = [...geom.frontierPoints].sort((a, b) => {
      const score = (pt) => (pt.bundleId === result.recommended?.bundleId ? 4 : 0)
        + (pt.bundleId === this._selectedId ? 3 : 0)
        + (pt.tags.length > 0 ? 2 : 0)
        + (geom.skylinePoints.includes(pt) ? 1 : 0);
      return score(b) - score(a);
    });
    const placedBoxes = [];
    const collides = (lx, ly, w = 48, h = 14) => {
      if (lx - w / 2 < geom.pad - 4 || lx + w / 2 > geom.width - 8 || ly - h < 6 || ly > geom.height - geom.pad + 4) {
        return true;
      }
      // Avoid overlapping any placed label box
      if (placedBoxes.some((box) => Math.abs(box.x - lx) < (box.w + w) / 2 && Math.abs(box.y - ly) < (box.h + h) / 2)) {
        return true;
      }
      // Avoid overlapping any frontier circle marker
      const labelCenterY = ly - h / 2 + 2;
      return geom.frontierPoints.some((fp) => {
        const dx = Math.abs(fp.x - lx);
        const dy = Math.abs(fp.y - labelCenterY);
        return dx < w / 2 + fp.r + 2 && dy < h / 2 + fp.r + 2;
      });
    };

    for (const pt of labelPriority) {
      const isSelected = pt.bundleId === this._selectedId;
      const isNash = pt.bundleId === result.recommended?.bundleId;
      const isImportant = isNash || isSelected || pt.tags.length > 0 || geom.skylinePoints.includes(pt);
      const candidates = [
        [pt.x, pt.y - pt.r - 6],
        [pt.x, pt.y + pt.r + 15],
        [pt.x + 32, pt.y - pt.r - 3],
        [pt.x - 32, pt.y - pt.r - 3],
        [pt.x + 32, pt.y + pt.r + 14],
        [pt.x - 32, pt.y + pt.r + 14],
        [pt.x, pt.y - pt.r - 20],
        [pt.x, pt.y + pt.r + 28],
      ];
      let chosen = null;
      for (const [cx, cy] of candidates) {
        if (!collides(cx, cy)) {
          chosen = [cx, cy];
          break;
        }
      }
      if (!chosen && isImportant) {
        chosen = candidates[0];
      }
      if (!chosen) {
        continue;
      }
      placedBoxes.push({ x: chosen[0], y: chosen[1], w: 48, h: 14 });
      const lbl = addEl("text", {
        x: Math.round(chosen[0] * 10) / 10,
        y: Math.round(chosen[1] * 10) / 10,
        "text-anchor": "middle",
        fill: isSelected || isNash ? "#0f172a" : "#1e3a8a",
        "font-size": isNash ? 12 : 11,
        "font-weight": isNash || isSelected ? "800" : "600",
        "paint-order": "stroke",
        stroke: "#f8fafc",
        "stroke-width": 3.5,
        "stroke-linejoin": "round",
      });
      lbl.textContent = `$${pt.totalCost.toLocaleString()}`;
    }

    const legend = document.createElement("div");
    legend.className = "legend";
    const items = [
      { color: "#1d4ed8", label: "Best fit for you" },
      { color: "#0ea5e9", label: "Not beaten on every count (size = local score)" },
      { color: "#cbd5e1", label: "Dominated" },
      { color: "#fca5a5", label: "Infeasible / Over Private Ceiling" },
    ];
    for (const item of items) {
      const span = document.createElement("span");
      const dot = document.createElement("span");
      dot.className = "dot";
      dot.style.background = item.color;
      span.append(dot, document.createTextNode(item.label));
      legend.append(span);
    }
    const plotScroll = document.createElement("div");
    plotScroll.className = "plot-scroll";
    plotScroll.append(svg);
    plotWrap.append(plotScroll, legend);
    card.append(plotWrap);

    const bundlesGrid = document.createElement("div");
    bundlesGrid.className = "bundles";
    // The recommended combination first, then the rest by total cost.
    const ordered = [...result.frontier].sort((a, b) => (b.bundleId === result.recommended?.bundleId) - (a.bundleId === result.recommended?.bundleId) || a.totalCost - b.totalCost);
    for (const bundle of ordered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `bundle-btn${bundle.bundleId === this._selectedId ? " selected" : ""}`;
      btn.dataset.bundleId = bundle.bundleId;
      btn.addEventListener("click", () => this.selectBundle(bundle.bundleId));

      const top = document.createElement("div");
      top.className = "b-top";
      const price = document.createElement("span");
      price.className = "b-price";
      price.textContent = `$${bundle.totalCost.toLocaleString()}`;
      const cancel = document.createElement("span");
      cancel.className = "meta";
      cancel.textContent = `${bundle.minFreeCancelDays}-day free cancel window`;
      top.append(price, cancel);

      const tags = document.createElement("div");
      tags.className = "b-tags";
      for (const tagText of bundle.tags || []) {
        const tag = document.createElement("span");
        tag.className = tagText === "Recommended" ? "tag nash" : "tag";
        tag.textContent = tagText;
        tags.append(tag);
      }

      const name = document.createElement("div");
      name.className = "b-name";
      name.textContent = bundle.label;

      const metrics = document.createElement("div");
      metrics.className = "b-metrics";
      metrics.textContent = "";
      for (const [k, val] of [
        ["Cost", `${Math.round(bundle.objectives.cost * 100)}%`],
        ["Flex", `${Math.round(bundle.objectives.flexibility * 100)}%`],
        ["Fit", `${Math.round(bundle.objectives.fit * 100)}%`],
        ["Eco", `${Math.round(bundle.objectives.eco * 100)}%`],
      ]) {
        const cell = document.createElement("span");
        cell.textContent = `${k} ${val}`;
        metrics.append(cell);
      }

      btn.append(top, tags, name, metrics);
      if (bundle.couplingSurcharge > 0) {
        const coup = document.createElement("div");
        coup.className = "b-coupling";
        coup.textContent = `Includes +$${bundle.couplingSurcharge} in knock-on costs for this room`;
        btn.append(coup);
      }
      const countered = Object.values(bundle.components || {}).filter((c) => c?.counter);
      if (countered.length) {
        const cut = countered.reduce((sum, c) => sum + (c.counter.postedPriceUsd - c.counter.counterPriceUsd), 0);
        const note = document.createElement("div");
        note.className = "b-coupling";
        note.textContent = `After counter-offers: −$${cut} from ${countered.length} vendor${countered.length > 1 ? "s" : ""}`;
        btn.append(note);
      }
      bundlesGrid.append(btn);
    }

    card.append(bundlesGrid);
    this._shadow.append(style, card);
  }
}

if (typeof customElements !== "undefined" && !customElements.get("accord-pareto-card")) {
  customElements.define("accord-pareto-card", AccordParetoCard);
}
