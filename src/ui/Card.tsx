import './card-tactile.css';
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { formatAbility, formatRiskBadges, tagLabels } from '../content/abilities';
import type { CardDefinition } from '../content/types';
import { rarities } from '../content/data';
import { CardArt } from './CardArt';

interface CardProps {
  uid?: string;
  card: CardDefinition;
  selected?: boolean;
  count?: number;
  onClick?: () => void;
  draggable?: boolean;
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  dragging?: boolean;
  progress?: number;
  active?: boolean;
  dice?: number;
  scoreGain?: number;
  triggered?: string[];
  onDiscard?: () => void;
  compact?: boolean;
  matchHighlight?: boolean;
  synergyReady?: boolean;
  locked?: boolean;
}

export function Card({
  uid,
  card,
  selected,
  count,
  onClick,
  draggable,
  onPointerDown,
  dragging,
  progress,
  active,
  dice,
  scoreGain,
  triggered,
  onDiscard,
  compact = false,
  matchHighlight = false,
  synergyReady = false,
  locked = false,
}: CardProps) {
  const rarity = rarities[card.rarity];
  const root = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<CSSProperties | null>(null);
  const tiltBounds = useRef<DOMRect | null>(null);
  const tooltipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const abilityText = formatAbility(card);
  const riskBadges = formatRiskBadges(card.risk);
  const hasHazardRisk = riskBadges.some(badge => badge.startsWith('易'));
  const interactive = Boolean(onClick) && !locked;
  const canDrag = Boolean(draggable) && !locked;

  useEffect(() => () => clearTimeout(tooltipTimer.current), []);
  useEffect(() => {
    if (dragging) hideDetails();
  }, [dragging]);

  function tiltCard(event: PointerEvent<HTMLDivElement>) {
    if (locked || event.pointerType !== 'mouse' || event.buttons || dragging || !tiltBounds.current) return;
    const { left, top, width, height } = tiltBounds.current;
    if (!width || !height) return;
    const px = Math.max(0, Math.min(1, (event.clientX - left) / width));
    const py = Math.max(0, Math.min(1, (event.clientY - top) / height));
    const x = px * 2 - 1;
    const y = py * 2 - 1;
    event.currentTarget.style.setProperty('--tilt-x', `${-y * 10}deg`);
    event.currentTarget.style.setProperty('--tilt-y', `${x * 10}deg`);
    event.currentTarget.style.setProperty('--shine-x', `${(px * 100).toFixed(1)}%`);
    event.currentTarget.style.setProperty('--shine-y', `${(py * 100).toFixed(1)}%`);
  }

  function resetTilt(element: HTMLDivElement) {
    tiltBounds.current = null;
    element.style.removeProperty('--tilt-x');
    element.style.removeProperty('--tilt-y');
    element.style.removeProperty('--shine-x');
    element.style.removeProperty('--shine-y');
  }

  function showDetails(element: HTMLDivElement) {
    clearTimeout(tooltipTimer.current);
    if (document.body.classList.contains('card-dragging')) return;
    const rect = element.getBoundingClientRect();
    setTooltip({
      left: Math.max(12, Math.min(window.innerWidth - 270, rect.left - 25)),
      ...(rect.top > 240 ? { bottom: window.innerHeight - rect.top + 12 } : { top: rect.bottom + 12 }),
    });
  }

  function delayDetails(element: HTMLDivElement) {
    clearTimeout(tooltipTimer.current);
    tooltipTimer.current = setTimeout(() => showDetails(element), 500);
  }

  function hideDetails() {
    clearTimeout(tooltipTimer.current);
    setTooltip(null);
  }

  return (
    <>
      <div
        ref={root}
        className={[
          'game-card',
          `rarity-${card.rarity}`,
          selected && !locked ? 'selected' : '',
          active ? 'is-active' : '',
          progress !== undefined && !active ? 'processing' : '',
          compact ? 'compact' : '',
          dragging ? 'is-dragging' : '',
          matchHighlight ? 'is-match-highlight' : '',
          synergyReady ? 'synergy-ready' : '',
          locked ? 'is-locked' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ '--rarity': rarity.color } as CSSProperties}
        onClick={interactive ? onClick : undefined}
        draggable={false}
        data-card-uid={uid}
        data-draggable={canDrag || undefined}
        onDragStart={event => event.preventDefault()}
        onPointerDown={event => {
          resetTilt(event.currentTarget);
          hideDetails();
          if (!locked) onPointerDown?.(event);
        }}
        onPointerEnter={event => {
          if (locked || event.pointerType !== 'mouse') return;
          tiltBounds.current = event.currentTarget.getBoundingClientRect();
          tiltCard(event);
        }}
        onPointerMove={tiltCard}
        onPointerLeave={event => {
          if (!dragging) resetTilt(event.currentTarget);
        }}
        onPointerCancel={event => {
          if (!dragging) resetTilt(event.currentTarget);
        }}
        onMouseEnter={event => delayDetails(event.currentTarget)}
        onMouseLeave={hideDetails}
        onTransitionEnd={event => {
          if (tooltip && event.target === event.currentTarget && event.currentTarget.matches(':hover, :focus-visible')) {
            showDetails(event.currentTarget);
          }
        }}
        onFocus={event => {
          if (event.currentTarget.matches(':focus-visible')) showDetails(event.currentTarget);
        }}
        onBlur={event => {
          resetTilt(event.currentTarget);
          hideDetails();
        }}
        role={interactive ? 'button' : undefined}
        tabIndex={locked ? undefined : 0}
        aria-disabled={locked || undefined}
        onKeyDown={event => {
          if (interactive && onClick && (event.key === 'Enter' || event.key === ' ')) {
            event.preventDefault();
            onClick();
          }
        }}
        aria-label={`${card.name}，${card.score} 分，${card.time} 分钟${selected ? '，已选中' : ''}`}
        aria-pressed={interactive ? !!selected : undefined}
      >
        <div className="card-top">
          <span className="card-categories">{card.categories.length ? card.categories.join(' / ') : '技巧卡'}</span>
          <span className="card-rarity-label">
            {active && <span className="active-dot" aria-hidden="true" />}
            {rarity.name} ◆
          </span>
        </div>
        <div className="card-art">
          <CardArt card={card} />
          {((triggered && triggered.length > 0) || synergyReady) && (
            <span
              className={`card-synergy-badge ${synergyReady ? 'is-ready' : ''}`}
              title={triggered && triggered.length > 0 ? triggered.join(' · ') : '与当前牌桌/卡组存在协同'}
            >
              ✦{triggered && triggered.length > 1 ? `×${triggered.length}` : ''}
            </span>
          )}
          {active && dice !== undefined && (
            <span className="dice-badge" aria-label={`骰子点数 +${dice}`}>
              +{dice}
            </span>
          )}
          {(riskBadges.length > 0 || card.ability) && (
            <span className="art-meta-corner">
              {riskBadges.length > 0 && (
                <span className={`art-risk-badge ${hasHazardRisk ? 'hazard' : 'safe'}`}>
                  {riskBadges[0]}
                  {riskBadges.length > 1 ? '+' : ''}
                </span>
              )}
              {card.ability && !riskBadges.length && <span className="art-ability-dot" aria-hidden="true">◈</span>}
            </span>
          )}
          {locked && <span className="card-locked-tag">未入藏</span>}
          <span className="art-corner">{String(card.rarity + 1).padStart(2, '0')}</span>
        </div>
        <div className="card-name">{card.name}</div>
        <div className="card-stats">
          <b>
            {card.score}
            <small> 分</small>
          </b>
          <span>◷ {card.time}′</span>
        </div>
        {count !== undefined && <span className="card-count">×{count}</span>}
        {active && scoreGain !== undefined && scoreGain > 0 && <span className="score-pop">+{scoreGain}</span>}
        {progress !== undefined && !active && (
          <div className="card-progress">
            <span style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        {!locked && onDiscard && (
          <button
            className="card-discard"
            onClick={event => {
              event.stopPropagation();
              onDiscard();
            }}
            aria-label={`弃掉${card.name}`}
          >
            ×
          </button>
        )}
      </div>
      {tooltip &&
        !dragging &&
        createPortal(
          <div className="card-tooltip floating-tooltip" style={tooltip} role="tooltip">
            <div className="tooltip-header">
              <strong>
                {card.name} · {rarity.name}
              </strong>
              {(card.tags?.length || riskBadges.length > 0) && (
                <div className="tooltip-badges">
                  {card.tags?.map(tag => (
                    <span key={tag} className="tooltip-tag">
                      {tagLabels[tag] ?? tag}
                    </span>
                  ))}
                  {riskBadges.map(badge => (
                    <span key={badge} className={`tooltip-risk ${badge.startsWith('易') ? 'hazard' : 'safe'}`}>
                      {badge}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {abilityText && <p className="tooltip-ability">{abilityText}</p>}
            {triggered && triggered.length > 0 && (
              <p className="tooltip-triggered">已触发：{triggered.join(' · ')}</p>
            )}
            <p className="tooltip-joke">「{card.joke}」</p>
          </div>,
          root.current?.closest('dialog') ?? document.body,
        )}
    </>
  );
}
