import type { TypeThemeColors } from "@/types";

// Logo vetorial desenhada com as cores do tema: quadrado com degradê da cor principal para
// a de destaque, balão branco (conversa) e um check (tarefa) no mesmo degradê. A mesma
// geometria é usada no componente BrandIcon e no ícone da aba (data URL com as cores em hex).
export const BRAND_ICON_VIEWBOX = 64;
export const BRAND_ICON_TILE_RADIUS = 16;
export const BRAND_ICON_BUBBLE_PATH =
  "M18 14H46A8 8 0 0 1 54 22V38A8 8 0 0 1 46 46H30.5L21.9 52.9A1.4 1.4 0 0 1 19.6 51.8V46H18A8 8 0 0 1 10 38V22A8 8 0 0 1 18 14Z";
export const BRAND_ICON_CHECK_PATH = "M21.5 30.5L28.5 37L42.5 23";
// Cada cor ocupa sua ponta pura e a mistura fica só no meio, para as duas aparecerem. Os
// pontos do meio são misturas em OKLCH (CSS color-mix no componente, cálculo abaixo no
// ícone da aba): a mistura direta em RGB de cores opostas passa pelo cinza.
export const BRAND_ICON_STOPS = [0.22, 0.78] as const;
export const BRAND_ICON_MIX_STEPS = [0.25, 0.5, 0.75] as const;

export function brandIconStopOffset(step: number) {
  const [start, end] = BRAND_ICON_STOPS;

  return Number((start + (end - start) * step).toFixed(3));
}

type TypeOklch = { l: number; c: number; h: number };

function toLinear(channel: number) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function fromLinear(channel: number) {
  const value = channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;

  return Math.min(1, Math.max(0, value));
}

function hexToOklch(hex: string): TypeOklch {
  const [r, g, b] = [1, 3, 5].map((index) => toLinear(Number.parseInt(hex.slice(index, index + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lightness = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  return { l: lightness, c: Math.hypot(a, bb), h: (Math.atan2(bb, a) * 180) / Math.PI };
}

function oklchToHex({ l: lightness, c, h }: TypeOklch) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];

  return `#${rgb.map((channel) => Math.round(fromLinear(channel) * 255).toString(16).padStart(2, "0")).join("")}`;
}

// Mistura em OKLCH pelo menor caminho de matiz, como color-mix(in oklch, ...) do CSS.
export function mixOklch(from: string, to: string, amount: number) {
  assertHex(from);
  assertHex(to);
  const start = hexToOklch(from);
  const end = hexToOklch(to);
  const hueDelta = ((end.h - start.h + 540) % 360) - 180;

  return oklchToHex({
    l: start.l + (end.l - start.l) * amount,
    c: start.c + (end.c - start.c) * amount,
    h: start.h + hueDelta * amount,
  });
}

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
    `<stop offset="${BRAND_ICON_STOPS[0]}" stop-color="${brand}"/>`,
    ...BRAND_ICON_MIX_STEPS.map(
      (step) => `<stop offset="${brandIconStopOffset(step)}" stop-color="${mixOklch(brand, accent, step)}"/>`,
    ),
    `<stop offset="${BRAND_ICON_STOPS[1]}" stop-color="${accent}"/>`,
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
