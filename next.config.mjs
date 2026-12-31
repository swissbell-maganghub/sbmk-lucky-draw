/** @type {import('next').NextConfig} */
const nextConfig = {
  // The live stage is the public entry point
  async redirects() {
    return [{ source: "/", destination: "/stage", permanent: false }];
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
