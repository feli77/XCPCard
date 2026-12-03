import { useLayoutEffect, useState, type RefObject } from 'react';
import type { SynergyLink } from '../game/scoring';
import './match-modules.css';

interface MeasuredLink {
  key: string;
  kind: SynergyLink['kind'];
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
}

interface TableSynergyLinksProps {
  links: SynergyLink[];
  containerRef: RefObject<HTMLElement | null>;
  layoutKey: string;
}

const KINDS: readonly SynergyLink['kind'][] = ['requires', 'boost', 'blueprint', 'synergy'];

function escapeSelector(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function measureSlot(slot: HTMLElement, container: HTMLElement, containerRect: DOMRect) {
  let tx = 0;
  let ty = 0;
  if (typeof DOMMatrixReadOnly !== 'undefined') {
    const transform = getComputedStyle(slot).transform;
    if (transform && transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(transform);
      tx = matrix.m41;
      ty = matrix.m42;
    }
  }
  const rect = slot.getBoundingClientRect();
  const top = rect.top - ty - containerRect.top + container.scrollTop;
  return {
    cx: rect.left - tx - containerRect.left + container.scrollLeft + rect.width / 2,
    top,
    bottom: top + rect.height,
  };
}

function computeMeasuredLinks(links: SynergyLink[], container: HTMLElement): MeasuredLink[] {
  const containerRect = container.getBoundingClientRect();
  const maxHeight = Math.max(container.scrollHeight, container.clientHeight);
  const measured: MeasuredLink[] = [];
  let topLane = 0;
  let bottomLane = 0;

  for (let i = 0; i < links.length; i++) {
    const link = links[i];
    const fromSlot = container.querySelector<HTMLElement>(
      `[data-card-slot="${escapeSelector(link.fromUid)}"]`,
    );
    const toSlot = container.querySelector<HTMLElement>(
      `[data-card-slot="${escapeSelector(link.toUid)}"]`,
    );
    if (!fromSlot || !toSlot) continue;

    const fromPos = measureSlot(fromSlot, container, containerRect);
    const toPos = measureSlot(toSlot, container, containerRect);
    if (Math.abs(toPos.cx - fromPos.cx) < 2) continue;

    const onTop = link.kind === 'requires' || link.kind === 'boost';
    const lane = onTop ? topLane++ : bottomLane++;
    const x1 = fromPos.cx;
    const x2 = toPos.cx;
    const cx = (x1 + x2) / 2;

    if (onTop) {
      const y1 = fromPos.top + 2;
      const y2 = toPos.top + 2;
      const cy = Math.max(2, Math.min(fromPos.top, toPos.top) - (13 + lane * 4));
      measured.push({
        key: `${link.kind}:${link.fromUid}:${link.toUid}:${i}`,
        kind: link.kind,
        x1,
        y1,
        cx,
        cy,
        x2,
        y2,
      });
    } else {
      const y1 = fromPos.bottom - 2;
      const y2 = toPos.bottom - 2;
      const cy = Math.min(maxHeight - 2, Math.max(fromPos.bottom, toPos.bottom) + (11 + lane * 4));
      measured.push({
        key: `${link.kind}:${link.fromUid}:${link.toUid}:${i}`,
        kind: link.kind,
        x1,
        y1,
        cx,
        cy,
        x2,
        y2,
      });
    }
  }

  return measured;
}

function linksEqual(a: MeasuredLink[], b: MeasuredLink[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.key !== y.key ||
      Math.abs(x.x1 - y.x1) > 0.5 ||
      Math.abs(x.y1 - y.y1) > 0.5 ||
      Math.abs(x.cx - y.cx) > 0.5 ||
      Math.abs(x.cy - y.cy) > 0.5 ||
      Math.abs(x.x2 - y.x2) > 0.5 ||
      Math.abs(x.y2 - y.y2) > 0.5
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Renders curved dashed SVG synergy connectors between connected cards on the problem table.
 */
export function TableSynergyLinks({ links, containerRef, layoutKey }: TableSynergyLinksProps) {
  const [measured, setMeasured] = useState<MeasuredLink[]>([]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || links.length === 0) {
      setMeasured(prev => (prev.length === 0 ? prev : []));
      return;
    }

    const update = () => {
      const next = computeMeasuredLinks(links, container);
      setMeasured(prev => (linksEqual(prev, next) ? prev : next));
    };

    update();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, [links, containerRef, layoutKey]);

  if (links.length === 0 || measured.length === 0) return null;

  return (
    <svg className="table-synergy-svg" aria-hidden="true">
      <defs>
        {KINDS.map(kind => (
          <marker
            key={kind}
            id={`synergy-arrow-${kind}`}
            className={`synergy-kind-${kind}`}
            viewBox="0 0 8 8"
            refX="6.5"
            refY="4"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 7 4 L 1 6.5 z" fill="currentColor" />
          </marker>
        ))}
      </defs>
      {measured.map(item => (
        <g key={item.key} className={`synergy-kind-${item.kind}`}>
          <circle className="table-synergy-dot" cx={item.x1} cy={item.y1} r={2.2} />
          <path
            className="table-synergy-path"
            d={`M ${item.x1} ${item.y1} Q ${item.cx} ${item.cy} ${item.x2} ${item.y2}`}
            markerEnd={`url(#synergy-arrow-${item.kind})`}
          />
        </g>
      ))}
    </svg>
  );
}
