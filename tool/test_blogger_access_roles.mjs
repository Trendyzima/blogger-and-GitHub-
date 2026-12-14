import test from "node:test";
import assert from "node:assert/strict";
import { isWritableBloggerRole } from "../worker/blogger-access.ts";

test("only Blogger administrators and authors are writable creator destinations", () => {
  for (const role of ["ADMIN", "AUTHOR", "admin", " author "]) {
    assert.equal(isWritableBloggerRole(role), true, role);
  }
  for (const role of ["READER", "reader", "", null, undefined, "OWNER", "EDITOR", "unknown"]) {
    assert.equal(isWritableBloggerRole(role), false, String(role));
  }
});
