/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FLIXNET_API_URL?: string;
  readonly VITE_BLOGGER_BLOG_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
