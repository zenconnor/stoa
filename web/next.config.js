/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Bundle a minimal, self-contained server for the `stoa` CLI / npm package.
  output: "standalone",
};

module.exports = nextConfig;
