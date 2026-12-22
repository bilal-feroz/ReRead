import path from "node:path";

import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  turbopack: { root: path.resolve(import.meta.dirname) },
  poweredByHeader: false,
  // Read from disk while a request is answered, so a hosted build has to take them along.
  outputFileTracingIncludes: { "/api/*": ["./public/data/reference.*"] },
};

export default config;
