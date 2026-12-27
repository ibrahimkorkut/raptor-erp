import path from 'path';
import type { NextConfig } from 'next';

const isStaticExport = process.env.NEXT_PUBLIC_STATIC_DEMO === 'true';
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

const nextConfig: NextConfig = {
  output: isStaticExport ? 'export' : 'standalone',
  ...(isStaticExport
    ? {
        basePath: basePath || undefined,
        assetPrefix: basePath || undefined,
        trailingSlash: true,
      }
    : {
        outputFileTracingRoot: path.join(__dirname, '../../'),
      }),
  transpilePackages: ['@raptor/shared'],
  images: { unoptimized: true },
};

export default nextConfig;
