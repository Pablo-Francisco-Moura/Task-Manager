import { useId } from "react";
import { DEFAULT_COLOR_SETTINGS } from "@/constants";
import {
  BRAND_ICON_BUBBLE_PATH,
  BRAND_ICON_CHECK_PATH,
  BRAND_ICON_MIX_STEPS,
  BRAND_ICON_STOPS,
  BRAND_ICON_TILE_RADIUS,
  BRAND_ICON_VIEWBOX,
  brandIconStopOffset,
} from "@/utils/brandIcon";

interface IProps {
  size?: number;
  className?: string;
}

// Logo em SVG que segue as cores escolhidas em "Cores do sistema" (variáveis --brand e
// --accent), sem recolorir imagem: o degradê muda na hora em que as cores mudam.
export function BrandIcon({ size = 40, className }: IProps) {
  const id = useId().replace(/:/g, "");
  const gradient = `brand-icon-gradient-${id}`;
  const shine = `brand-icon-shine-${id}`;
  const box = BRAND_ICON_VIEWBOX;

  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox={`0 0 ${box} ${box}`}
      style={{ display: "block", flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2={box} y2={box} gradientUnits="userSpaceOnUse">
          <stop offset={BRAND_ICON_STOPS[0]} style={{ stopColor: `var(--brand, ${DEFAULT_COLOR_SETTINGS.brand})` }} />
          {BRAND_ICON_MIX_STEPS.map((step) => (
            <stop
              key={step}
              offset={brandIconStopOffset(step)}
              style={{
                stopColor: `color-mix(in oklch, var(--brand, ${DEFAULT_COLOR_SETTINGS.brand}) ${100 - step * 100}%, var(--accent, ${DEFAULT_COLOR_SETTINGS.accent}))`,
              }}
            />
          ))}
          <stop offset={BRAND_ICON_STOPS[1]} style={{ stopColor: `var(--accent, ${DEFAULT_COLOR_SETTINGS.accent})` }} />
        </linearGradient>
        <linearGradient id={shine} x1="0" y1="0" x2="0" y2={box} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity={0.22} />
          <stop offset="0.55" stopColor="#fff" stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect width={box} height={box} rx={BRAND_ICON_TILE_RADIUS} fill={`url(#${gradient})`} />
      <rect width={box} height={box} rx={BRAND_ICON_TILE_RADIUS} fill={`url(#${shine})`} />
      <path d={BRAND_ICON_BUBBLE_PATH} fill="#000" fillOpacity={0.18} transform="translate(0 2)" />
      <path d={BRAND_ICON_BUBBLE_PATH} fill="#fff" />
      <path
        d={BRAND_ICON_CHECK_PATH}
        fill="none"
        stroke={`url(#${gradient})`}
        strokeWidth={5.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
