import type { SVGProps } from 'react';

export type AstronomyIconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

const baseProps = (size: number, props: SVGProps<SVGSVGElement>): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  ...props,
});

/** Subtly asymmetrical looped-square astrolabe brand mark with center dot */
export function BrandMarkIcon({ size = 20, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="10" strokeOpacity="0.28" strokeWidth="1" />
      <g transform="rotate(-7 12 12)">
        <path d="M9.8 9.6 L14.2 9.6 C18.2 9.6 20.1 6.1 18.3 4.3 C16.5 2.5 14.2 5.2 14.2 9.6 L14.2 14.4 C14.2 17.3 16.7 18.3 17.6 16.9 C18.5 15.5 16.9 14.4 14.2 14.4 L9.8 14.4 C5.8 14.4 3.9 17.9 5.7 19.7 C7.5 21.5 9.8 18.8 9.8 14.4 L9.8 9.6 C9.8 6.7 7.3 5.7 6.4 7.1 C5.5 8.5 7.1 9.6 9.8 9.6 Z" />
      </g>
      <circle cx="12" cy="12" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 01. Celestial Sphere with tilted ecliptic & meridian */
export function SphereIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="8.5" />
      <ellipse cx="12" cy="12" rx="8.5" ry="3.2" strokeOpacity="0.55" />
      <ellipse cx="12" cy="12" rx="8.5" ry="3.2" transform="rotate(-23.5 12 12)" />
      <line x1="12" y1="2.2" x2="12" y2="21.8" strokeOpacity="0.4" />
    </svg>
  );
}

/** 02. Earth Map / Globe with prime meridian & equator */
export function EarthMapIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="8.5" />
      <ellipse cx="12" cy="12" rx="4.2" ry="8.5" strokeOpacity="0.65" />
      <line x1="3.5" y1="12" x2="20.5" y2="12" strokeOpacity="0.65" />
      <circle cx="15.2" cy="8.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 03. Observer First-Person Horizon & Altitude Arc */
export function ObserverHorizonIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <line x1="3" y1="18" x2="21" y2="18" />
      <path d="M5 18 L18 7.5" />
      <path d="M12.5 18 A7.5 7.5 0 0 0 10.8 13.3" strokeOpacity="0.65" />
      <circle cx="18.4" cy="7.1" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 04. Vertical Gnomon & Ground Shadow */
export function GnomonIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <ellipse cx="12" cy="18" rx="8.5" ry="2.6" strokeOpacity="0.55" />
      <line x1="10" y1="18" x2="10" y2="6.5" strokeWidth="1.8" />
      <line x1="10" y1="18" x2="17.8" y2="18" />
      <line x1="10" y1="6.5" x2="17.8" y2="18" strokeDasharray="2 2" strokeOpacity="0.6" />
      <circle cx="6.2" cy="5.2" r="1.4" />
    </svg>
  );
}

/** 05. Analemma / Experiments Figure-8 Curve */
export function AnalemmaIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <line x1="12" y1="3" x2="12" y2="21" strokeOpacity="0.35" />
      <line x1="5" y1="12" x2="19" y2="12" strokeOpacity="0.35" />
      <path d="M12 4.5 C15 4.5 15 8.8 12 11.2 C9 13.6 8.2 19.5 12 19.5 C15.8 19.5 15 13.6 12 11.2 C9 8.8 9 4.5 12 4.5 Z" />
    </svg>
  );
}

/** 06. Solar & Lunar Eclipse Disks */
export function EclipseIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="7" />
      <path d="M14.2 5.4 A6.5 6.5 0 0 0 14.2 18.6 A6.8 6.8 0 0 1 14.2 5.4 Z" fill="currentColor" fillOpacity="0.18" />
      <line x1="12" y1="2.2" x2="12" y2="3.6" strokeOpacity="0.55" />
      <line x1="12" y1="20.4" x2="12" y2="21.8" strokeOpacity="0.55" />
      <line x1="2.2" y1="12" x2="3.6" y2="12" strokeOpacity="0.55" />
      <line x1="20.4" y1="12" x2="21.8" y2="12" strokeOpacity="0.55" />
    </svg>
  );
}

/** 07. P-Z-X Spherical Astronomical Triangle */
export function PzxTriangleIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="9" strokeOpacity="0.3" />
      <path d="M12 5 Q8.5 11 7.2 16.5 Q12 14.5 17 16.5 Q15.5 11 12 5 Z" />
      <circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="7.2" cy="16.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="17" cy="16.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** 08. Olympiad Compass / Course Companion */
export function OlympiadCompassIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="8.5" />
      <polygon points="12,6.2 14,12 12,17.8 10,12" />
      <line x1="12" y1="2" x2="12" y2="3.5" />
      <line x1="12" y1="20.5" x2="12" y2="22" />
      <line x1="2" y1="12" x2="3.5" y2="12" />
      <line x1="20.5" y1="12" x2="22" y2="12" />
    </svg>
  );
}

/** 09. Artificial Satellite & Inclined Orbit */
export function SatelliteIcon({ size = 18, ...props }: AstronomyIconProps) {
  return (
    <svg {...baseProps(size, props)}>
      <circle cx="12" cy="12" r="5.5" strokeOpacity="0.55" />
      <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-28 12 12)" />
      <circle cx="18.6" cy="7.8" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}