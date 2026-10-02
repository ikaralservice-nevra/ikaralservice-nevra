import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Root tracing harus root project agar output standalone memiliki struktur
  // runtime Next.js yang lengkap. Data bisnis/sesi WhatsApp tetap berada di
  // luar hasil build sehingga tidak ikut disalin ke image/deployment.
  outputFileTracingRoot: __dirname,
  outputFileTracingExcludes: {
    "/*": ["./.data/**/*"],
  },
  experimental: {
    // Batasi worker/paralelisme build agar tidak OOM di VPS produksi (15GB).
    cpus: 1,
  },
  serverExternalPackages: [
    "node:sqlite",
    "@whiskeysockets/baileys",
    "libsignal",
    "qrcode",
    "sharp",
    "pdfkit",
    "detect-libc",
  ],
  webpack: (config, { isServer }) => {
    if (isServer) {
      // instrumentation.ts di-compile oleh webpack compiler tersendiri yang
      // kadang TIDAK menerapkan serverExternalPackages → paket native/transitif
      // (sharp, baileys + dep-nya) ikut dibundel lalu gagal (child_process dll).
      // Paksa tetap eksternal agar dimuat sebagai require() runtime biasa.
      const forcedExternal = [
        "sharp",
        "detect-libc",
        "@whiskeysockets/baileys",
        "libsignal",
        "link-preview-js",
        "audio-decode",
        "pdfkit",
        "qrcode",
      ];
      const existing = Array.isArray(config.externals)
        ? config.externals
        : config.externals
          ? [config.externals]
          : [];
      config.externals = [
        ...existing,
        // Eksternalkan SEMUA builtin node:* (crypto, fs, path, child_process,
        // sqlite, os, dsb.) yang dipakai kode server — hindari bundling.
        ({ request }: { request?: string }, callback: (err?: Error | null, result?: string) => void) => {
          if (request && request.startsWith("node:")) {
            return callback(null, `commonjs ${request}`);
          }
          callback();
        },
        ...forcedExternal,
      ];
    }
    return config;
  },
};

export default nextConfig;