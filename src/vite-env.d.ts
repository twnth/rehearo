/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_OPENAI_API_KEY?: string;
  readonly VITE_OPENAI_GPT_API_KEY?: string;
  readonly VITE_OPENAI_TTS_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
