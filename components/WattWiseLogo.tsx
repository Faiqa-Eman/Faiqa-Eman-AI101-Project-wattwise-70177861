import React from "react";

interface WattWiseLogoProps {
  size?: "sm" | "md" | "lg";
  showTagline?: boolean;
  className?: string;
}

export function WattWiseLogo({
  size = "md",
  showTagline = false,
  className = "",
}: WattWiseLogoProps) {
  const iconDimensions =
    size === "sm" ? "h-9 w-9" : size === "lg" ? "h-12 w-12" : "h-10 w-10";
  const textSize =
    size === "sm"
      ? "text-lg"
      : size === "lg"
      ? "text-2xl"
      : "text-xl";

  return (
    <div
      className={`group inline-flex items-center gap-2.5 select-none ${className}`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        fill="none"
        aria-hidden="true"
        className={`${iconDimensions} shrink-0 transition-transform duration-200 group-hover:scale-105`}
      >
        {/* Electric Lime Sun Circle */}
        <circle
          cx="32"
          cy="32"
          r="22"
          fill="#D9FF3F"
          stroke="#0A0A0A"
          strokeWidth="2.4"
        />

        {/* Crisp Black Sun Rays */}
        <g stroke="#0A0A0A" strokeWidth="2.6" strokeLinecap="round">
          <line x1="32" y1="3.5" x2="32" y2="7.5" />
          <line x1="32" y1="56.5" x2="32" y2="60.5" />
          <line x1="3.5" y1="32" x2="7.5" y2="32" />
          <line x1="56.5" y1="32" x2="60.5" y2="32" />
          <line x1="11.8" y1="11.8" x2="14.7" y2="14.7" />
          <line x1="49.3" y1="49.3" x2="52.2" y2="52.2" />
          <line x1="52.2" y1="11.8" x2="49.3" y2="14.7" />
          <line x1="14.7" y1="49.3" x2="11.8" y2="52.2" />
        </g>

        {/* Bold Black Lightning Bolt */}
        <path
          d="M35.2 15.5L23.2 33.2H31.3L28.6 48.5L41.2 30.2H33.1L35.2 15.5Z"
          fill="#0A0A0A"
          stroke="#0A0A0A"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <span
          className={`font-display font-black uppercase tracking-[-0.03em] text-ww-text ${textSize}`}
        >
          WATTWISE
        </span>
        {showTagline && (
          <span className="mt-0.5 text-[11px] font-medium tracking-wide text-ww-secondary">
            Lahore Solar &amp; Bill AI
          </span>
        )}
      </div>
    </div>
  );
}
