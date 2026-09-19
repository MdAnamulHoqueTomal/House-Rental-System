/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL: string | undefined;
  readonly VITE_APP_NAME: string | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
