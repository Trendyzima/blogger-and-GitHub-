import { readFileSync } from "node:fs";

const [coldPath, warmPath] = process.argv.slice(2);
if (!coldPath || !warmPath) {
  throw new Error("Usage: node tool/summarize-lighthouse.mjs <cold-report.json> <warm-report.json>");
}

function readReport(path) {
  const report = JSON.parse(readFileSync(path, "utf8"));
  const audits = report.audits || {};
  const requests = audits["network-requests"]?.details?.items || [];
  const metric = id => {
    const value = audits[id]?.numericValue;
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  };
  return {
    url: report.finalUrl || report.requestedUrl || "https://testagram.site/",
    performanceScore: Number.isFinite(report.categories?.performance?.score)
      ? Math.round(report.categories.performance.score * 100)
      : null,
    firstContentfulPaintMs: metric("first-contentful-paint"),
    largestContentfulPaintMs: metric("largest-contentful-paint"),
    speedIndexMs: metric("speed-index"),
    totalBlockingTimeMs: metric("total-blocking-time"),
    cumulativeLayoutShift: metric("cumulative-layout-shift"),
    requestCount: requests.length,
    transferredBytes: requests.reduce((sum, item) => sum + Math.max(0, Number(item.transferSize) || 0), 0)
  };
}

const cold = readReport(coldPath);
const warm = readReport(warmPath);
const comparison = {
  largestContentfulPaintMs: cold.largestContentfulPaintMs !== null && warm.largestContentfulPaintMs !== null
    ? Math.round((warm.largestContentfulPaintMs - cold.largestContentfulPaintMs) * 100) / 100
    : null,
  transferredBytes: warm.transferredBytes - cold.transferredBytes
};
console.log(JSON.stringify({ mode: "simulated mobile", cold, warm, warmMinusCold: comparison }, null, 2));
