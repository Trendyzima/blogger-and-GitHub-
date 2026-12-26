import { pathToFileURL } from "node:url";

export function buildPlatformBloggerBindingPatch(settings) {
  if (!settings || settings.success !== true || !Array.isArray(settings.result?.bindings)) {
    throw new Error("Cloudflare Worker settings response is incomplete; refusing to modify bindings.");
  }
  const bindings = settings.result.bindings;
  const stale = bindings.filter((binding) => binding?.name === "BLOGGER_BLOG_ID" && binding?.type === "plain_text");
  if (stale.length === 0) return { changed: false, bindings };
  // Secret values are intentionally redacted by Cloudflare's settings read.
  // Inherit them from the latest deployed version instead of resending an empty
  // secret_text binding or attempting to read/reconstruct secret material.
  const preserved = bindings
    .filter((binding) => !(binding?.name === "BLOGGER_BLOG_ID" && binding?.type === "plain_text"))
    .map((binding) => binding?.type === "secret_text"
      ? { name: binding.name, type: "inherit", version_id: "latest" }
      : binding);
  return { changed: true, removed: stale.length, bindings: preserved };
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
  // The legacy settings endpoint expects one multipart field named "settings"
  // whose value is the JSON settings object, not PHP-style nested form fields.
  form.append("settings", JSON.stringify({ bindings: patch.bindings }));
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
