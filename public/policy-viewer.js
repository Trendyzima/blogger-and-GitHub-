(() => {
  "use strict";
  const slug = document.body.dataset.policySlug;
  const apiOrigin = "https://api.blueski.top";
  const allowedClasses = new Set(["muted", "notice", "important", "pill"]);
  const allowedTags = new Set([
    "article", "p", "h1", "h2", "h3", "h4", "ul", "ol", "li", "a",
    "strong", "b", "em", "i", "code", "pre", "blockquote", "table",
    "thead", "tbody", "tr", "th", "td", "hr", "br", "small", "span", "div"
  ]);

  function appendSafe(parent, source) {
    for (const node of Array.from(source.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        parent.appendChild(document.createTextNode(node.nodeValue || ""));
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = node.tagName.toLowerCase();
      if (!allowedTags.has(tag)) {
        appendSafe(parent, node);
        continue;
      }
      const clean = document.createElement(tag);
      const safeClasses = (node.getAttribute("class") || "").split(/\\s+/).filter(value => allowedClasses.has(value));
      if (safeClasses.length) clean.className = safeClasses.join(" ");
      if (tag === "a") {
        const rawHref = node.getAttribute("href") || "";
        try {
          const url = new URL(rawHref, window.location.origin);
          if (url.protocol !== "https:" && url.protocol !== "mailto:") {
            appendSafe(parent, node);
            continue;
          }
          clean.setAttribute("href", url.href);
          clean.setAttribute("rel", "noopener noreferrer");
          if (url.protocol === "https:") clean.setAttribute("target", "_blank");
        } catch {
          appendSafe(parent, node);
          continue;
        }
      }
      parent.appendChild(clean);
      appendSafe(clean, node);
    }
  }

  function showFailure(message, host) {
    host.replaceChildren();
    const heading = document.createElement("h2");
    heading.textContent = "Policy temporarily unavailable";
    const detail = document.createElement("p");
    detail.textContent = message || "We could not load the current policy document.";
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "policy-retry";
    retry.textContent = "Try again";
    retry.addEventListener("click", () => void load());
    host.append(heading, detail, retry);
  }

  async function load() {
    const host = document.getElementById("policy-content");
    const status = document.createElement("p");
    status.className = "policy-status";
    status.setAttribute("role", "status");
    status.textContent = "Loading the current policy…";
    host.replaceChildren(status);
    if (!slug || !["privacy", "terms", "blogger-media-policy"].includes(slug)) {
      showFailure("This policy address is not recognized.", host);
      return;
    }
    try {
      const response = await fetch(apiOrigin + "/api/legal-documents/" + encodeURIComponent(slug), {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        headers: { accept: "application/json" },
        cache: "no-cache"
      });
      if (!response.ok) throw new Error(response.status === 404 ? "This policy document has not been published." : "The policy service returned HTTP " + response.status + ".");
      const data = await response.json();
      if (data.slug !== slug || typeof data.contentHtml !== "string" || !data.contentHtml.trim()) {
        throw new Error("The policy service returned an invalid document.");
      }
      const parsed = new DOMParser().parseFromString(data.contentHtml, "text/html");
      const safe = document.createElement("article");
      safe.className = "policy-document";
      appendSafe(safe, parsed.body);
      const date = document.createElement("p");
      date.className = "policy-version";
      date.textContent = "Effective / reviewed: " + String(data.effectiveDate || "Date not supplied") + " · Version " + String(data.version || "current");
      host.replaceChildren(date, safe);
      document.title = String(data.title || "Policy") + " | Testagram Social";
      const heading = safe.querySelector("h1");
      if (heading) heading.setAttribute("tabindex", "-1");
    } catch (error) {
      showFailure(error instanceof Error ? error.message : "The policy service is unavailable.", host);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => void load(), { once: true });
  else void load();
})();