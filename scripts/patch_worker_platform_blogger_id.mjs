import { pathToFileURL } from "node:url";

export function buildPlatformBloggerBindingPatch(settings) {
  if (!settings || settings.success !== true || !Array.isArray(settings.result?.bindings)) {
    throw new Error("Cloudflare Worker settings response is incomplete; refusing to modify bindings.");
  }
  const bindings = settings.result.bindings;
  const stale = bindings.filter((binding) => binding?.name === "BLOGGER_BLOG_ID" && binding?.type === "plain_text");
  if (stale.length === 0) return { changed: false, bindings };
  return {
    changed: true,
    removed: stale.length,
    bindings: bindings.filter((binding) => !(binding?.name === "BLOGGER_BLOG_ID" && binding?.type === "plain_text")),
  };
}

function appendFormValue(form, key, value) {
  if (value === undefined) return;
  if (value === null) throw new TypeError(`Cannot encode null Worker setting at ${key}.`);
  if (Array.isArray(value)) {
    for (const entry of value) appendFormValue(form, `${key}[]`, entry);
    return;
  }
  if (typeof value === "object") {
    for (const [name, child] of Object.entries(value)) appendFormValue(form, `${key}[${name}]`, child);
    return;
  }
  form.append(key, String(value));
}

export async function patchStalePlatformBloggerBinding({
  settings,
  accountId,
  service,
  apiToken,
  fetcher = fetch,
}) {
  const patch = buildPlatformBloggerBindingPatch(settings);
  if (!patch.changed) return { changed: false, preservedBindings: patch.bindings.length };
  if (!/^[a-f0-9]{32}$/i.test(String(accountId || ""))) throw new Error("Cloudflare account ID is malformed.");
  if (!String(service || "").trim()) throw new Error("Cloudflare Worker service name is missing.");
  if (!String(apiToken || "").trim()) throw new Error("Cloudflare API token is missing.");

  const form = new FormData();
  appendFormValue(form, "settings", { bindings: patch.bindings });
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${encodeURIComponent(service)}/settings`;
  const response = await fetcher(url, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${apiToken}` },
    body: form,
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Cloudflare Worker settings PATCH returned a non-JSON response.");
  }
  if (!response.ok || payload?.success !== true) {
    const code = payload?.errors?.[0]?.code ?? response.status;
    throw new Error(`Cloudflare refused the stale Blogger ID binding update (code ${code}).`);
  }
  return { changed: true, removed: patch.removed, preservedBindings: patch.bindings.length };
}

async function main() {
  const settings = JSON.parse(process.env.WORKER_SETTINGS_JSON || "null");
  const result = await patchStalePlatformBloggerBinding({
    settings,
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    service: process.env.WORKER_SERVICE_NAME,
    apiToken: process.env.CLOUDFLARE_API_TOKEN,
  });
  if (result.changed) {
    console.log(`Removed ${result.removed} stale plain-text BLOGGER_BLOG_ID binding(s); preserved ${result.preservedBindings} other Worker bindings.`);
  } else {
    console.log("No stale plain-text BLOGGER_BLOG_ID binding was present; all Worker bindings were preserved.");
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await main();
}
