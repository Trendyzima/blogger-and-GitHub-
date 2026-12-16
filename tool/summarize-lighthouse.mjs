import { readFileSync } from "node:fs";

const [coldPath, primePath, warmPath] = process.argv.slice(2);
if (!coldPath || !primePath || !warmPath) {
  throw new Error("Usage: node tool/summarize-lighthouse.mjs <cold-report.json> <prime-report.json> <warm-report.json>");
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
const prime = readReport(primePath);
const warm = readReport(warmPath);
const delta = (before, after) => before !== null && after !== null
  ? Math.round((after - before) * 100) / 100
  : null;
console.log(JSON.stringify({
  mode: "simulated mobile",
  cold,
  prime,
  warm,
  warmMinusCold: {
    largestContentfulPaintMs: delta(cold.largestContentfulPaintMs, warm.largestContentfulPaintMs),
    transferredBytes: warm.transferredBytes - cold.transferredBytes
  },
  warmMinusPrime: {
    largestContentfulPaintMs: delta(prime.largestContentfulPaintMs, warm.largestContentfulPaintMs),
    transferredBytes: warm.transferredBytes - prime.transferredBytes
  }
}, null, 2));
