/**
 * Blogger's users/self/blogs endpoint includes blogs a Google account can only
 * read. Testagram must only register destinations the account can publish to.
 */
export function isWritableBloggerRole(role: unknown): boolean {
  const normalized = String(role ?? "").trim().toUpperCase();
  return normalized === "ADMIN" || normalized === "AUTHOR";
}
 

/**
 * Blogger's own API returns legitimate blog URLs with either http or https.
 * Accept both, reject unsafe schemes/credentials, and upgrade Blogger-owned
 * domains to HTTPS where Blogger supports its canonical secure host.
 */
export function normalizeBloggerBlogUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value.trim());
    if ((url.protocol !== "http:" && url.protocol !== "https:") ||
        !url.hostname || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const bloggerHosted = host === "blogger.com" || host.endsWith(".blogger.com") ||
      host === "blogspot.com" || host.endsWith(".blogspot.com");
    if (url.protocol === "http:" && bloggerHosted) url.protocol = "https:";
    return url.toString();
  } catch {
    return null;
  }
}


/** Do not revoke previously verified Blogger links when a discovery pass unexpectedly returns an empty set. */
export function shouldPreserveExistingBloggerLinks(discoveredCount: number, existingLinkedBlogCount: number): boolean {
  return discoveredCount === 0 && existingLinkedBlogCount > 0;
}

/** Collect every cursor page from an account discovery API, rejecting loops and runaway pagination. */
export async function collectBloggerPages<T>(fetchPage:(pageToken:string)=>Promise<{items:T[];nextPageToken?:string}>,maxPages=100):Promise<T[]>{
 const items:T[]=[],seen=new Set<string>();let token="";
 for(let page=0;page<maxPages;page++){
  const result=await fetchPage(token);if(!result||!Array.isArray(result.items))throw Error("blog_list_invalid");items.push(...result.items);
  const next=String(result.nextPageToken||"").trim();if(!next)return items;if(seen.has(next))throw Error("blog_list_pagination_loop");seen.add(next);token=next;
 }
 throw Error("blog_list_page_limit_exceeded");
}



/** Normalize both Blogger blogs.list response representations into Blog resources. */
export function normalizeBloggerBlogListPage<T extends { id?: string; role?: string }>(
  payload: {
    items?: T[];
    blogUserInfos?: Array<{ blog?: T; blog_user_info?: { blogId?: string; role?: string; hasAdminAccess?: boolean } }>;
    nextPageToken?: string;
  },
): { items: T[]; blogUserInfos: NonNullable<typeof payload.blogUserInfos>; nextPageToken?: string } {
  const userInfos = Array.isArray(payload.blogUserInfos) ? payload.blogUserInfos : [];
  const nestedBlogs = userInfos.map(info => info?.blog).filter((blog): blog is T => !!blog);
  // Merge both representations instead of treating them as mutually exclusive:
  // some responses may populate only one collection or return a partial overlap.
  const candidates = [...(Array.isArray(payload.items) ? payload.items : []), ...nestedBlogs];
  const seen = new Set<string>();
  const items = candidates.filter(blog => {
    const id = String(blog?.id || "").trim();
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { items, blogUserInfos: userInfos, nextPageToken: payload.nextPageToken };
}

/** Attach the caller's role from Blogger's documented fetchUserInfo payload. */
export function applyBloggerUserInfoRoles<T extends { id?: string; role?: string }>(
  blogs: T[],
  blogUserInfos: Array<{
    blog?: { id?: string };
    blog_user_info?: { blogId?: string; role?: string; hasAdminAccess?: boolean };
  }> = [],
): Array<T & { role: string }> {
  const roles = new Map<string, string>();
  for (const info of blogUserInfos) {
    const blogId = String(info?.blog_user_info?.blogId || info?.blog?.id || "").trim();
    const role = String(
      info?.blog_user_info?.role ||
      (info?.blog_user_info?.hasAdminAccess === true ? "ADMIN" : ""),
    ).trim().toUpperCase();
    if (blogId && role) roles.set(blogId, role);
  }
  return blogs.map((blog) => {
    const explicitRole = roles.get(String(blog.id || "")) || String(blog.role || "").trim().toUpperCase();
    // Blogger users.blogs.list (without a READER role filter) returns items
    // only for blogs where this Google user has ADMIN or AUTHOR rights.
    // Some valid responses omit blogUserInfos/role metadata. Do not discard
    // those writable Blog resources merely because the optional detail array
    // is absent; preserve an explicit READER role if Google supplied one.
    return {
      ...blog,
      role: explicitRole || "AUTHOR",
    };
  });
}


/** Retry an authenticated Blogger read once after HTTP 401 using a caller-supplied refresh flow. */
export async function retryBloggerRequestAfterUnauthorized(
  request: (token: string) => Promise<Response>,
  initialToken: string,
  refresh: () => Promise<string>,
): Promise<{ response: Response; token: string }> {
  let response = await request(initialToken);
  if (response.status !== 401) return { response, token: initialToken };
  await response.body?.cancel();
  const token = await refresh();
  response = await request(token);
  return { response, token };
}
