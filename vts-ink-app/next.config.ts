import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Photos uploaded from the owner dashboard live in Vercel Blob.
    remotePatterns: [{ protocol: "https", hostname: "*.public.blob.vercel-storage.com" }],
  },
  experimental: {
    serverActions: {
      // Dashboard uploads (photos are shrunk in the browser first; Vercel's cap is 4.5 MB).
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
