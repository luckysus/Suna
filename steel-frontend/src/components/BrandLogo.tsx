interface BrandLogoProps {
  size?: number;
  className?: string;
}

/** SteelAgent orbital stacked-S brand mark (#5). */
export function BrandLogo({ size = 32, className }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="11 15 78 66"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M 22 65 C 8 56, 15 34, 46 23 C 74 14, 93 26, 80 41"
        fill="none"
        stroke="currentColor"
        strokeWidth={5}
        strokeLinecap="round"
        opacity={0.82}
      />
      <circle cx="80" cy="24" r="6.5" fill="currentColor" />
      <g fill="currentColor">
        <path d="M 34 26 H 66 L 60 36 H 28 Z" />
        <path d="M 26 40 H 52 L 46 50 H 20 Z" />
        <path d="M 48 54 H 78 L 72 64 H 42 Z" />
        <path d="M 28 68 H 70 L 64 78 H 22 Z" />
      </g>
    </svg>
  );
}
