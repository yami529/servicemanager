import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  // xlsx-chart loads its .xlsx templates at runtime via fs.readFile(__dirname + "/../template/...").
  // Bundling it rewrites __dirname to a virtual path that doesn't exist on disk, causing ENOENT
  // in production. Keep it external so it's required natively and __dirname stays real.
  serverExternalPackages: ["xlsx-chart"],

  // The template filename is chosen dynamically from the chart type at runtime, so Next's
  // static output file tracer can't discover all of them and drops most from the standalone
  // build (only the ones it happens to statically catch survive, e.g. pie.xlsx gets dropped).
  // Force the whole template directory into every trace.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/xlsx-chart/template/**/*"],
  },

  // Allow custom domain for development resources (HMR, etc.)
  // Moved to root to see if it's recognized here
  allowedDevOrigins: ['mobile-banking-v2.abakula.com'],

  // Allow Cloudflare Web Analytics (Insights) when using tunnel
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com",
              "connect-src 'self' https://cloudflareinsights.com",
              "img-src 'self' data: https: blob:",
              "style-src 'self' 'unsafe-inline' https://unpkg.com",
              "font-src 'self' data:",
            ].join('; ')
          },
        ],
      },
    ];
  },
};

export default nextConfig;
