// Pure provider metadata — safe to import from client components.
// No Node/DB dependencies in this module.

export type AiProviderId = "deepseek" | "openai" | "gemini" | "openclaw";

export interface VisionImage {
  data: string; // base64 without data: prefix (or with, handled below)
  mediaType: string; // e.g. image/jpeg
}

export interface ProviderMeta {
  id: AiProviderId;
  label: string;
  supportsVision: boolean;
  models: string[];
}

export const PROVIDERS: ProviderMeta[] = [
  {
    id: "deepseek",
    label: "DeepSeek",
    supportsVision: true,
    // vision model: deepseek-v4-flash-vision-exp (menerima field image)
    models: [
      "deepseek-chat",
      "deepseek-reasoner",
      "deepseek-flash",
      "deepseek-v4-flash",
      "deepseek-v4-pro",
      "deepseek-v4-flash-vision-exp",
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    supportsVision: true,
    models: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-nano", "gpt-5-mini", "gpt-5-nano", "gpt-5.6-luna", "gpt-6-luna"],
  },
  {
    id: "gemini",
    label: "Gemini",
    supportsVision: true,
    // 31 Agu 2026: 2.5-flash-lite sudah TIDAK tersedia utk user baru (error
    // "no longer available to new users") — pakai seri 3.x.
    models: [
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-3.7-flash",
    ],
  },
  {
    id: "openclaw",
    label: "OpenClaw Agent",
    supportsVision: false,
    // model = agentId OpenClaw yang dipasang sebagai mesin penggerak
    models: ["ikaral-wa-engine"],
  },
];

export const PROVIDER_BY_ID: Record<AiProviderId, ProviderMeta> = {
  deepseek: PROVIDERS[0],
  openai: PROVIDERS[1],
  gemini: PROVIDERS[2],
  openclaw: PROVIDERS[3],
};

export function isProviderId(value: string): value is AiProviderId {
  return value === "deepseek" || value === "openai" || value === "gemini" || value === "openclaw";
}

export function providerSupportsVision(provider: string): boolean {
  return isProviderId(provider) && PROVIDER_BY_ID[provider].supportsVision;
}

export function providerModels(provider: string): string[] {
  return isProviderId(provider) ? PROVIDER_BY_ID[provider].models : [];
}
