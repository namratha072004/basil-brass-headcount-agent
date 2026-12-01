/** @type {import('next').NextConfig} */
const nextConfig = {
  // pg and pglite must not be bundled by webpack/turbopack
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // the Reply Reader prompt is read from prompts/ at runtime: make sure it ships with the serverless functions
  outputFileTracingIncludes: { "/**": ["./prompts/**/*", "./samples/**/*"] },
};
export default nextConfig;
