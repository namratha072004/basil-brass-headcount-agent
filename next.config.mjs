/** @type {import('next').NextConfig} */
const nextConfig = {
  // pg and pglite must not be bundled by webpack/turbopack
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
};
export default nextConfig;
