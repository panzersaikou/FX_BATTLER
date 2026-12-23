import type { Currency, TradeLink, TradeMeasure } from '@fx/contracts';
import land from './land.json';

// Simplified Natural Earth 1:110m land, public domain. Markers are illustrative regional anchors.
const anchors: Record<Currency, [number, number]> = {
  USD: [-99, 38],
  EUR: [4, 50],
  JPY: [139, 36],
  GBP: [-3, 54],
  CHF: [8, 47],
  CAD: [-106, 57],
  AUD: [134, -25],
  NZD: [172, -41],
  MXN: [-102, 23],
  CNY: [106, 35],
  INR: [79, 22],
  KRW: [127, 36],
  SGD: [104, 1],
  IDR: [117, -4],
  THB: [101, 16],
  MYR: [102, 5],
  PHP: [122, 12],
  VND: [107, 16],
  BRL: [-51, -10],
  CLP: [-71, -35],
  COP: [-74, 5],
  PEN: [-75, -10],
  ZAR: [25, -29],
  TRY: [35, 39],
  PLN: [20, 52],
  CZK: [15, 50],
  HUF: [19, 47],
  SEK: [17, 62],
  NOK: [9, 61],
  DKK: [10, 56],
};
function anchor(c: Currency) {
  const [lon, lat] = anchors[c];
  return { x: 360 + 2 * lon, y: 180 - 2 * lat };
}
function arc(a: Currency, b: Currency) {
  const start = anchor(a),
    end = anchor(b);
  const height = Math.min(94, Math.max(36, Math.abs(end.x - start.x) * 0.36));
  return (
    'M' +
    start.x +
    ' ' +
    start.y +
    ' Q' +
    (start.x + end.x) / 2 +
    ' ' +
    Math.max(-14, Math.min(start.y, end.y) - height) +
    ' ' +
    end.x +
    ' ' +
    end.y
  );
}

export function TradeMap({
  importer,
  partner,
  links,
  measure,
}: {
  importer: Currency;
  partner: Currency;
  links: TradeLink[];
  measure?: TradeMeasure;
}) {
  const third = measure?.alternative;
  const routeColor =
    measure?.action === 'sanction' && measure.status === 'active' ? '#efa090' : 'var(--blue)';
  const selected = [importer, partner, ...(third ? [third] : [])];
  const positions = selected.map(anchor);
  const occupied: { x: number; y: number }[] = [];
  const markers = selected.map((code, i) => {
    const { x, y } = positions[i];
    // Dense European routes need independent labels, including on narrow screens.
    const candidates = [
      [0, 29],
      [0, -29],
      [45, 0],
      [-45, 0],
      [45, 29],
      [-45, 29],
      [45, -29],
      [-45, -29],
      [0, 60],
      [0, -60],
    ];
    const [dx, dy] = candidates.find(
      ([dx, dy]) =>
        x + dx > 28 &&
        x + dx < 692 &&
        y + dy > 15 &&
        y + dy < 288 &&
        !positions.some((p) => Math.abs(p.x - x - dx) < 36 && Math.abs(p.y - y - dy) < 22) &&
        !occupied.some((p) => Math.abs(p.x - x - dx) < 58 && Math.abs(p.y - y - dy) < 32),
    ) ?? [0, 29];
    occupied.push({ x: x + dx, y: y + dy });
    const color = i === 0 ? 'var(--blue)' : i === 1 ? routeColor : 'var(--up)';
    return (
      <g key={code} transform={'translate(' + x + ' ' + y + ')'}>
        <path d={'M0 0L' + dx + ' ' + dy} stroke={color} strokeWidth="1.3" />
        <circle r="12" fill={color} opacity=".18" />
        <circle r="5.5" stroke="var(--soft)" strokeWidth="2" fill={color} />
        <g transform={'translate(' + dx + ' ' + dy + ')'}>
          <rect x="-27" y="-13" width="54" height="26" rx="5" fill="var(--soft)" stroke={color} />
          <text textAnchor="middle" y="5.5" fontSize="16" fontWeight="600" fill={color}>
            {code}
          </text>
        </g>
      </g>
    );
  });
  return (
    <svg
      className="trade-map"
      role="img"
      aria-label={
        importer + ' 与 ' + partner + ' 的模拟贸易路线' + (third ? '，涉及 ' + third : '')
      }
      viewBox="0 0 720 304"
    >
      <defs>
        <pattern id="land-pattern" width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="2.5" cy="2.5" r="1.65" fill="#63758a" />
        </pattern>
        <pattern id="grid-pattern" width="60" height="60" patternUnits="userSpaceOnUse">
          <path d="M0 60V0H60" fill="none" stroke="var(--border)" />
        </pattern>
      </defs>
      <rect width="720" height="304" fill="url(#grid-pattern)" />
      <path d={land} fill="url(#land-pattern)" fillRule="evenodd" />
      {links
        .filter((l) => !selected.includes(l.partner))
        .map((l) => (
          <g key={l.partner}>
            <path
              d={arc(importer, l.partner)}
              stroke="var(--blue)"
              opacity=".48"
              strokeWidth="1.2"
              fill="none"
            />
            <circle
              {...{ cx: anchor(l.partner).x, cy: anchor(l.partner).y }}
              r="3"
              fill="var(--secondary)"
            />
          </g>
        ))}
      <path
        d={arc(importer, partner)}
        stroke={routeColor}
        strokeWidth="2.7"
        strokeDasharray={links.some((l) => l.partner === partner) ? undefined : '4 5'}
        fill="none"
      />
      {third && (
        <path
          d={arc(importer, third)}
          stroke="var(--up)"
          strokeWidth="2.5"
          strokeDasharray="6 4"
          fill="none"
        />
      )}
      {markers}
    </svg>
  );
}
