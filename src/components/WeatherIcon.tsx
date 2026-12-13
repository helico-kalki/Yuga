/**
 * Weather icons.
 *
 * The icons are drawn, not typed: every one is a small SVG with its own
 * colours, so the sun is gold, rain is blue and snow is pale blue on every
 * system. Emojis looked different on each platform and could not be tinted.
 */
import type { ReactNode } from 'react';
import type { WeatherIconKind } from '../lib/weather';

const SUN = '#F2B13C';
const SUN_LIGHT = '#FFD37A';
const CLOUD = '#9BA6B4';
const CLOUD_DARK = '#6F7C8C';
const RAIN = '#4E93DC';
const RAIN_DEEP = '#2F6FBF';
const SNOW = '#8FCBEE';
const FOG = '#A3AEBB';
const BOLT = '#E8B93F';
const MOON = '#C9D3E4';

const CLOUD_PATH =
  'M6.6 17.9h10.6a3.2 3.2 0 0 0 .2-6.4 4.9 4.9 0 0 0-9.4-1.4 3.9 3.9 0 0 0-1.4 7.8Z';

const drops = (xs: number[], from: number, color: string, width = 1.7, length = 2.6) =>
  xs.map((x, index) => (
    <path
      key={`${x}-${index}`}
      d={`M${x} ${from}v${length}`}
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
    />
  ));

export function WeatherIcon({
  kind,
  size = 20,
  className,
}: {
  kind: WeatherIconKind;
  size?: number;
  className?: string;
}) {
  const sun = (cx: number, cy: number, r: number) => (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={SUN} />
      {Array.from({ length: 8 }, (_, index) => {
        const angle = (index * Math.PI) / 4;
        const inner = r + 1.5;
        const outer = r + 3.6;
        return (
          <path
            key={index}
            d={`M${cx + Math.cos(angle) * inner} ${cy + Math.sin(angle) * inner}L${
              cx + Math.cos(angle) * outer
            } ${cy + Math.sin(angle) * outer}`}
            stroke={SUN_LIGHT}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );

  let body: ReactNode;
  switch (kind) {
    case 'clear':
      body = sun(12, 12, 5);
      break;
    case 'clear-night':
      body = (
        <g>
          <path
            d="M14.6 5.4a7 7 0 1 0 4 9.6 5.6 5.6 0 0 1-4-9.6Z"
            fill={MOON}
          />
        </g>
      );
      break;
    case 'mostly':
      body = (
        <g>
          {sun(8.6, 8.4, 3.6)}
          <path d={CLOUD_PATH} fill={CLOUD} transform="translate(2.4 3.2) scale(0.92)" />
        </g>
      );
      break;
    case 'cloudy':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD_DARK} transform="translate(2 1.6) scale(0.82)" />
          <path d={CLOUD_PATH} fill={CLOUD} transform="translate(0 2)" />
        </g>
      );
      break;
    case 'fog':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD} transform="translate(0 -1.2)" />
          {[19.2, 21.6].map((y) => (
            <path
              key={y}
              d={`M7 ${y}h10`}
              stroke={FOG}
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          ))}
        </g>
      );
      break;
    case 'drizzle':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD} transform="translate(0 -1.4)" />
          {drops([9.6, 13.6], 18.4, RAIN, 1.5, 1.8)}
        </g>
      );
      break;
    case 'rain':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD_DARK} transform="translate(0 -1.6)" />
          {drops([9.2, 12.6, 16], 18, RAIN)}
        </g>
      );
      break;
    case 'heavy-rain':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD_DARK} transform="translate(0 -2)" />
          {drops([8.6, 11.6, 14.6, 17.6], 17.6, RAIN_DEEP, 2.1, 3.2)}
        </g>
      );
      break;
    case 'snow':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD} transform="translate(0 -1.6)" />
          {[8.8, 12, 15.2].map((x, index) => (
            <g key={x} stroke={SNOW} strokeWidth={1.4} strokeLinecap="round">
              <path d={`M${x} 18.4v2.6`} />
              <path d={`M${x - 1.1} ${19 + index * 0.2}l2.2 1`} />
            </g>
          ))}
        </g>
      );
      break;
    case 'shower':
      body = (
        <g>
          {sun(8, 7.6, 3.2)}
          <path d={CLOUD_PATH} fill={CLOUD_DARK} transform="translate(1.6 2) scale(0.92)" />
          {drops([12.6, 15.8], 18.4, RAIN, 1.6, 2.2)}
        </g>
      );
      break;
    case 'storm':
      body = (
        <g>
          <path d={CLOUD_PATH} fill={CLOUD_DARK} transform="translate(0 -1.8)" />
          <path d="M13.2 16.6h3.1l-2.2 3h2.1l-4.2 4.4 1.1-3.4h-2.2Z" fill={BOLT} />
          {drops([9, 16.6], 17.4, RAIN, 1.5, 1.8)}
        </g>
      );
      break;
    default:
      body = <path d={CLOUD_PATH} fill={CLOUD} />;
  }

  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      {body}
    </svg>
  );
}
