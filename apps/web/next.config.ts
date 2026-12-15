import type { NextConfig } from "next";
const config: NextConfig = {
  output: "export",
  distDir: process.env.POM_NEXT_DIST_DIR ?? ".next",
  trailingSlash: true,
  transpilePackages: ["@pom/shared"],
  images: { unoptimized: true },
};
export default config;
