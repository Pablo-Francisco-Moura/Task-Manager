import type { TypeThemeColors } from "@/types";

// Logo vetorial desenhada com as cores do tema: quadrado com degradê da cor principal para
// a de destaque, balão branco (conversa) e um check (tarefa) no mesmo degradê. A mesma
// geometria é usada no componente BrandIcon e no ícone da aba (data URL com as cores em hex).
export const BRAND_ICON_VIEWBOX = 64;
export const BRAND_ICON_TILE_RADIUS = 16;
export const BRAND_ICON_BUBBLE_PATH =
  "M18 14H46A8 8 0 0 1 54 22V38A8 8 0 0 1 46 46H30.5L21.9 52.9A1.4 1.4 0 0 1 19.6 51.8V46H18A8 8 0 0 1 10 38V22A8 8 0 0 1 18 14Z";
export const BRAND_ICON_CHECK_PATH = "M21.5 30.5L28.5 37L42.5 23";

function assertHex(hex: string) {
  if (!/^#[\da-f]{6}$/i.test(hex)) {
    throw new Error(`Invalid brand icon color: ${hex}`);
  }
}

export function buildBrandIconSvg(brand: string, accent: string) {
  assertHex(brand);
  assertHex(accent);
  const size = BRAND_ICON_VIEWBOX;

  const tile = `<rect width="${size}" height="${size}" rx="${BRAND_ICON_TILE_RADIUS}"`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">`,
    "<defs>",
    `<linearGradient id="g" x1="0" y1="0" x2="${size}" y2="${size}" gradientUnits="userSpaceOnUse">`,
    `<stop offset="0" stop-color="${brand}"/><stop offset="1" stop-color="${accent}"/>`,
    "</linearGradient>",
    `<linearGradient id="s" x1="0" y1="0" x2="0" y2="${size}" gradientUnits="userSpaceOnUse">`,
    '<stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>',
    "</linearGradient>",
    "</defs>",
    `${tile} fill="url(#g)"/>`,
    `${tile} fill="url(#s)"/>`,
    `<path d="${BRAND_ICON_BUBBLE_PATH}" fill="#000" fill-opacity=".18" transform="translate(0 2)"/>`,
    `<path d="${BRAND_ICON_BUBBLE_PATH}" fill="#fff"/>`,
    `<path d="${BRAND_ICON_CHECK_PATH}" fill="none" stroke="url(#g)" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    "</svg>",
  ].join("");
}

export function buildBrandIconDataUrl(brand: string, accent: string) {
  return `data:image/svg+xml,${encodeURIComponent(buildBrandIconSvg(brand, accent))}`;
}

export function updateBrandIconFavicon(colors: Pick<TypeThemeColors, "brand" | "accent">) {
  let href: string;
  try {
    href = buildBrandIconDataUrl(colors.brand, colors.accent);
  } catch (error) {
    console.error("Failed to build the brand icon.", error);

    return;
  }
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]');
  links.forEach((link) => {
    link.type = "image/svg+xml";
    link.href = href;
  });
}
