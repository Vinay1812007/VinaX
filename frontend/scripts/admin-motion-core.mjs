// The owner console has no build step, so it loads Motion (formerly Framer
// Motion) as the library's own UMD build, copied into public/admin/vendor.
// This module builds the vendored file: a one-line header that names the
// version and licence, then the dist file byte for byte.
export function motionHeader(version) {
  return `/*! motion ${version} | MIT licence | https://motion.dev | vendored by scripts/admin-motion.mjs, do not edit */\n`;
}

export function buildVendoredMotion(version, dist) {
  return motionHeader(version) + dist;
}
