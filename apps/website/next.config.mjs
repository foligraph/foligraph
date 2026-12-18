/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export to out/: the website is plain files on any static server or bucket.
  output: 'export',
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
};

export default nextConfig;
