/** @type {import('next').NextConfig} */
const nextConfig = {
  // pg and pglite must not be bundled by webpack/turbopack
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // the Reply Reader prompt is read from prompts/ at runtime: make sure it ships with the serverless functions
  outputFileTracingIncludes: { "/**": ["./prompts/**/*", "./samples/**/*"] },
};
// Security headers (testing guide: "check if someone can easily compromise data or gain access").
// Dashboard links carry a secret token, so the Referer header must never leak it, and pages must not be framed.
nextConfig.headers = async () => [{ source: "/(.*)", headers: [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
] }];
export default nextConfig;
