import { useEffect, useRef, useState } from 'react';
import {
  bestListingPrice,
  curvePriceRange,
  feeDiscount,
  listingFee,
  listingNet,
  niceStep,
  priceTicks,
  withMaxDiscount,
  type ListingOptions,
} from '../../lib/market';
import { shortCount } from '../../lib/progress';
import { rub } from './shared';

const HEIGHT = 280;
const MARGIN = { top: 28, right: 16, bottom: 28, left: 52 };
const POINTS = 160;
const MIN_TICK_GAP = 56;
/** 价格很高时会亏很多，纵轴只画到峰值的 30%，不把曲线压扁 */
const FLOOR_RATIO = 0.3;

const axisLabel = (value: number) => (value < 0 ? `-${shortCount(-value)}` : shortCount(value));

interface Props {
  basePrice: number;
  options: ListingOptions;
  price: number | null;
  best: number;
  fleaPrice: number | null;
  onPick: (price: number) => void;
}

export function ProfitCurve({ basePrice, options, price, best, fleaPrice, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const net = (value: number) => listingNet(basePrice, value, options);
  const topOptions = withMaxDiscount(options);
  const topDiscount = feeDiscount(topOptions.intelCenterLevel, topOptions.managementLevel);
  // 已经是最高减免时两条线重合，只画一条
  const showTop = feeDiscount(options.intelCenterLevel, options.managementLevel) < topDiscount;
  const topNet = (value: number) => listingNet(basePrice, value, topOptions);
  const topBest = showTop ? bestListingPrice(basePrice, topOptions) : best;
  const { low, high } = curvePriceRange(basePrice, fleaPrice, topBest, options);
  const plotWidth = Math.max(1, width - MARGIN.left - MARGIN.right);
  const plotBottom = HEIGHT - MARGIN.bottom;
  const x = (value: number) => MARGIN.left + (Math.log(value / low) / Math.log(high / low)) * plotWidth;
  const priceAt = (position: number) => low * (high / low) ** ((position - MARGIN.left) / plotWidth);

  const prices = Array.from({ length: POINTS + 1 }, (_, i) => low * (high / low) ** (i / POINTS));
  const nets = prices.map(net);
  const peak = net(best);
  const topPeak = topNet(topBest);
  const yMax = (showTop ? topPeak : peak) * 1.12;
  const yMin = Math.max(Math.min(0, ...nets), -peak * FLOOR_RATIO);
  const y = (value: number) => plotBottom - ((value - yMin) / (yMax - yMin)) * (plotBottom - MARGIN.top);

  const step = niceStep(yMax - yMin, 5);
  const yTicks: number[] = [];
  for (let tick = Math.ceil(yMin / step) * step; tick <= yMax; tick += step) yTicks.push(tick);

  const xTicks = priceTicks(low, high).reduce<number[]>((kept, tick) => {
    const last = kept[kept.length - 1];
    return last === undefined || x(tick) - x(last) >= MIN_TICK_GAP ? [...kept, tick] : kept;
  }, []);

  const pathOf = (values: number[]) =>
    prices.map((value, i) => `${i === 0 ? 'M' : 'L'}${x(value).toFixed(1)} ${y(values[i]).toFixed(1)}`).join('');
  const inRange = (value: number) => value >= low && value <= high && net(value) >= yMin;
  const showPrice = price !== null && inRange(price);
  const showFlea = fleaPrice !== null && fleaPrice >= low && fleaPrice <= high;
  const hoverLeft = hover === null ? 0 : x(hover);

  return (
    <>
      {showTop && (
        <ul className="curve-legend">
          <li>
            <svg width="24" height="8" aria-hidden="true">
              <line className="curve-line" x1="0" x2="24" y1="4" y2="4" />
            </svg>
            当前减免
          </li>
          <li>
            <svg width="24" height="8" aria-hidden="true">
              <line className="curve-line top" x1="0" x2="24" y1="4" y2="4" />
            </svg>
            最高减免 {(topDiscount * 100).toFixed(1)}%
          </li>
        </ul>
      )}
      <div className="profit-curve" ref={box}>
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`税后收入曲线，最大利润价 ${rub(best)}，税后 ${rub(peak)}`}
          onPointerMove={(event) => {
            const position = event.clientX - event.currentTarget.getBoundingClientRect().left;
            setHover(position >= MARGIN.left && position <= width - MARGIN.right ? priceAt(position) : null);
          }}
          onPointerLeave={() => setHover(null)}
          onClick={() => {
            if (hover !== null) onPick(Math.round(hover));
          }}
        >
          <defs>
            <clipPath id="profit-plot">
              <rect x={MARGIN.left} y={0} width={plotWidth} height={plotBottom} />
            </clipPath>
          </defs>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                className={tick === 0 ? 'curve-zero' : 'curve-grid'}
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text className="curve-tick" x={MARGIN.left - 8} y={y(tick) + 4} textAnchor="end">
                {axisLabel(tick)}
              </text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text key={tick} className="curve-tick" x={x(tick)} y={HEIGHT - 8} textAnchor="middle">
              {axisLabel(tick)}
            </text>
          ))}
          {showFlea && (
            <g>
              <line className="curve-flea" x1={x(fleaPrice)} x2={x(fleaPrice)} y1={MARGIN.top} y2={plotBottom} />
              <text
                className="curve-label"
                x={x(fleaPrice) + (fleaPrice <= best ? -6 : 6)}
                y={MARGIN.top + 10}
                textAnchor={fleaPrice <= best ? 'end' : 'start'}
              >
                跳蚤最低价
              </text>
            </g>
          )}
          {showTop && (
            <>
              <path className="curve-line top" d={pathOf(prices.map(topNet))} clipPath="url(#profit-plot)" />
              <circle className="curve-dot top" cx={x(topBest)} cy={y(topPeak)} r={4} />
            </>
          )}
          <path className="curve-line" d={pathOf(nets)} clipPath="url(#profit-plot)" />
          <circle className="curve-dot" cx={x(best)} cy={y(peak)} r={5} />
          <text className="curve-label" x={x(best)} y={y(peak) - 12} textAnchor="middle">
            最大利润
          </text>
          {showPrice && (
            <g>
              <circle className="curve-dot current" cx={x(price)} cy={y(net(price))} r={5} />
              {Math.abs(x(price) - x(best)) > 48 && (
                <text className="curve-label current" x={x(price)} y={y(net(price)) - 12} textAnchor="middle">
                  当前
                </text>
              )}
            </g>
          )}
          {hover !== null && (
            <g>
              <line className="curve-cross" x1={hoverLeft} x2={hoverLeft} y1={MARGIN.top} y2={plotBottom} />
              {net(hover) >= yMin && <circle className="curve-dot hover" cx={hoverLeft} cy={y(net(hover))} r={4} />}
            </g>
          )}
        </svg>
        {hover !== null && (
          <dl
            className="curve-tip"
            style={hoverLeft > width / 2 ? { right: width - hoverLeft + 10 } : { left: hoverLeft + 10 }}
          >
            <div>
              <dt>{options.requireAll ? '总价' : '单价'}</dt>
              <dd>{rub(hover)}</dd>
            </div>
            <div>
              <dt>手续费</dt>
              <dd>{rub(listingFee(basePrice, Math.round(hover), options))}</dd>
            </div>
            <div>
              <dt>税后</dt>
              <dd>{rub(net(Math.round(hover)))}</dd>
            </div>
            {showTop && (
              <div>
                <dt>最高减免税后</dt>
                <dd>{rub(topNet(Math.round(hover)))}</dd>
              </div>
            )}
          </dl>
        )}
      </div>
    </>
  );
}
