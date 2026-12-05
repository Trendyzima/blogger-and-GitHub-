import { defineConfig } from "vite";

export default defineConfig({
  // Flixnet is served from its own custom domain, not a repository sub-path.
  base: "/",
});
