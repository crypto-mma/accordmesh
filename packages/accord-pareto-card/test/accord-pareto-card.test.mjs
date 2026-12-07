import assert from "node:assert/strict";
import test from "node:test";
import { buildParetoPlotGeometry } from "../src/accord-pareto-card.js";

test("buildParetoPlotGeometry projects frontier, dominated, and infeasible bundles cleanly", () => {
  const sample = {
    recommended: { bundleId: "b1" },
    frontier: [
      { bundleId: "b1", label: "Courtyard + Harvest + Clarity", totalCost: 3420, minFreeCancelDays: 10, couplingSurcharge: 0, tags: ["Nash Bargaining Winner"], objectives: { cost: 0.6, flexibility: 0.8, fit: 0.95, eco: 0.92 } },
      { bundleId: "b2", label: "Timber + Bento + Core", totalCost: 3180, minFreeCancelDays: 3, couplingSurcharge: 420, tags: ["Lowest Cost"], objectives: { cost: 0.82, flexibility: 0.3, fit: 0.78, eco: 0.75 } },
    ],
    dominated: [
      { bundleId: "b3", label: "Atrium + Bento + Clarity", totalCost: 3560, minFreeCancelDays: 5, couplingSurcharge: 0, objectives: { cost: 0.5, flexibility: 0.4, fit: 0.85, eco: 0.8 } },
    ],
    infeasible: [
      { bundleId: "b4", label: "Atrium + Chef + Broadcast", totalCost: 4320, minFreeCancelDays: 7, couplingSurcharge: 0, objectives: { cost: 0.1, flexibility: 0.6, fit: 0.98, eco: 0.9 } },
    ],
  };

  const geom = buildParetoPlotGeometry(sample);
  assert.equal(geom.frontierPoints.length, 2);
  assert.equal(geom.dominatedPoints.length, 1);
  assert.equal(geom.infeasiblePoints.length, 1);
  assert.ok(geom.frontierPoints[0].totalCost < geom.frontierPoints[1].totalCost, "Frontier points sorted left-to-right by cost");
  assert.ok(geom.frontierPoints[0].x < geom.frontierPoints[1].x);
  assert.ok(geom.skylinePoints.length >= 2);
  for (let i = 1; i < geom.skylinePoints.length; i += 1) {
    assert.ok(geom.skylinePoints[i].y < geom.skylinePoints[i - 1].y, "2D skyline polyline must rise monotonically with cost (no downward zigzag)");
  }
  assert.ok(geom.polylinePoints.includes(" "));
});
