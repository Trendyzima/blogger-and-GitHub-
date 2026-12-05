"""Publish one explicitly dispatched post to the configured Blogger blog."""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def request(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Blogger API returned HTTP {exc.code}: {detail[:1200]}") from exc


def env_value(name):
    """Return a credential/config value without copy-paste whitespace."""
    return os.environ.get(name, "").strip()


def main():
    required = ["BLOGGER_BLOG_ID", "BLOGGER_CLIENT_ID", "BLOGGER_CLIENT_SECRET", "BLOGGER_REFRESH_TOKEN", "POST_TITLE", "POST_CONTENT"]
    missing = [key for key in required if not env_value(key)]
    if missing:
        raise RuntimeError("Missing required environment variables: " + ", ".join(missing))

    token_data = urllib.parse.urlencode({
        "client_id": env_value("BLOGGER_CLIENT_ID"),
        "client_secret": env_value("BLOGGER_CLIENT_SECRET"),
        "refresh_token": env_value("BLOGGER_REFRESH_TOKEN"),
        "grant_type": "refresh_token",
    }).encode()
    token = request("https://oauth2.googleapis.com/token", token_data, {"Content-Type": "application/x-www-form-urlencoded"})
    access_token = token.get("access_token")
    if not access_token:
        raise RuntimeError("Google OAuth did not return an access token.")

    labels = [label.strip() for label in os.getenv("POST_LABELS", "").split(",") if label.strip()]
    body = {
        "kind": "blogger#post",
        "title": env_value("POST_TITLE"),
        "content": os.environ["POST_CONTENT"],
        "labels": labels,
    }
    draft = os.getenv("POST_DRAFT", "true").lower() == "true"
    blog_id = urllib.parse.quote(env_value("BLOGGER_BLOG_ID"), safe="")
    url = f"https://www.googleapis.com/blogger/v3/blogs/{blog_id}/posts"
    if draft:
        url += "?isDraft=true"
    result = request(url, json.dumps(body).encode(), {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json",
    })
    print(json.dumps({
        "id": result.get("id"),
        "title": result.get("title"),
        "url": result.get("url"),
        "status": "draft" if draft else "published",
    }, indent=2))
    if not result.get("id"):
        raise RuntimeError("Blogger response did not contain a post ID; publication cannot be confirmed.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
