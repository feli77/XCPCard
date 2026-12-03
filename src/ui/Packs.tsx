import './pack-reveal.css';
import { achievementDefinitions } from '../content/achievements';
import { PackModel, packHoverProps } from './PackModel';
import type { Category } from '../content/types';
import type { CSSProperties } from "react";
import { cards, events, rarities } from "../content/data";
import { uiText } from "../content/text";
import { cardById } from "../game/engine";
import type { Profile } from "../game/types";
import { Card } from "./Card";
import { PixelArt } from "./PixelArt";

export interface OpenedPack {
  cards: string[];
  revealed: number[];
  newIndices?: number[];
  eventId: string;
  category?: Category;
  achievementId?: string;
  levelId?: string;
}
interface PacksProps {
  profile: Profile;
  onOpen: (index: number) => void;
  onContest: () => void;
}
const eventById = Object.fromEntries(events.map((event) => [event.id, event]));

export function packSource(pack: Pick<OpenedPack, 'eventId' | 'category' | 'achievementId' | 'levelId'>): string {
  if (pack.eventId === 'training') return `加训兑换${pack.category ? ` · ${pack.category}专项包` : ''}`;
  if (pack.eventId === 'starter') return '新手礼包';
  if (pack.eventId === 'achievement') {
    const achievement = achievementDefinitions.find(item => item.id === pack.achievementId)!;
    const level = achievement.levels.find(item => item.id === pack.levelId)!;
    return `成就奖励 · ${achievement.title} · ${level.title}`;
  }
  return `${eventById[pack.eventId].name} · 比赛奖励`;
}

export function Packs({ profile, onOpen, onContest }: PacksProps) {
  const collectedTypes = Object.keys(profile.collection).filter(
    (id) => (profile.collection[id] ?? 0) > 0,
  ).length;
  return (
    <main className="packs-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A LITTLE RANDOMNESS</span>
          <h1>
            卡包 <small>{profile.packs.length} 包</small>
          </h1>
          <p>{uiText.packs.description}</p>
        </div>
        <div className="packs-collection-stat">
          <span className="tiny-label">COLLECTION</span>
          <strong>
            已收集 {collectedTypes} / {cards.length} 种
          </strong>
        </div>
      </div>
      {profile.packs.length ? (
        <div className="pack-grid">
          {profile.packs.map((pack, index) => {
            const accent = pack.guarantee ? rarities[pack.guarantee].color : "#6f7760";
            return (
              <button
                className="pack-item pack-hover"
                key={pack.id}
                style={{ "--pack-accent": accent } as CSSProperties}
                onClick={() => onOpen(index)}
                {...packHoverProps}
              >
                <PackModel guarantee={pack.guarantee} />
                <em className="pack-tier-pill">
                  {pack.category
                    ? `${pack.category}专项`
                    : pack.guarantee
                      ? `保底 ${rarities[pack.guarantee].name}+`
                      : "标准 5 张"}
                </em>
                <h3>
                  {pack.category ? `${pack.category}专项包` : pack.guarantee
                    ? `保底${rarities[pack.guarantee].name}卡包`
                    : "普通卡包"}
                </h3>
                <span>{packSource(pack)}</span>
                <strong>拆开看看 ↗</strong>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="empty-packs">
          <div className="empty-pack-art">
            <PixelArt kind="template" />
          </div>
          <h2>{uiText.packs.emptyTitle}</h2>
          <p>{uiText.packs.emptyDescription}</p>
          <button className="primary" onClick={onContest}>
            去参加比赛 →
          </button>
        </div>
      )}
    </main>
  );
}

export function PackReveal({
  pack,
  onReveal,
  onClose,
}: {
  pack: OpenedPack;
  onReveal: (indices: number[]) => void;
  onClose: () => void;
}) {
  const revealedRarities = pack.revealed.map((idx) => cardById[pack.cards[idx]].rarity);
  const rarityCounts = rarities
    .map((def, tier) => ({
      tier,
      def,
      count: revealedRarities.filter((r) => r === tier).length,
    }))
    .filter((entry) => entry.count > 0)
    .reverse();

  return (
    <div className="pack-overlay">
      <div className="pack-tear-banner" aria-hidden="true">
        <span className="pack-tear-half pack-tear-left" />
        <span className="pack-tear-half pack-tear-right" />
        <span className="pack-tear-tag">BOOSTER UNSEALED · {pack.cards.length} CARDS</span>
      </div>
      <div className="pack-open-heading">
        <span className="eyebrow">
          {packSource(pack)}
        </span>
        <h2>{uiText.packs.openingTitle}</h2>
        <p>点击翻开卡牌　{pack.revealed.length} / 5</p>
        <div className="pack-rarity-summary" aria-live="polite">
          {rarityCounts.length > 0 ? (
            rarityCounts.map(({ tier, def, count }) => (
              <span
                key={tier}
                className="pack-rarity-chip"
                style={{ "--rarity": def.color } as CSSProperties}
              >
                <i className="rarity-dot" aria-hidden="true" />
                {def.name} ×{count}
              </span>
            ))
          ) : (
            <span className="pack-rarity-placeholder">翻开后展示本包稀有度分布</span>
          )}
        </div>
      </div>
      <div className="pack-reveal-cards">
        {pack.cards.map((id, i) => {
          const card = cardById[id];
          const rarityDef = rarities[card.rarity];
          const isRevealed = pack.revealed.includes(i);
          const isRare = card.rarity >= 4;
          const isNew = isRevealed && !!pack.newIndices?.includes(i);

          return (
            <div
              className={`reveal-slot ${isRevealed ? "revealed" : ""} ${isRare ? "is-rare" : ""}`}
              key={i}
              style={{ "--delay": `${i * 70}ms`, "--rarity": rarityDef.color } as CSSProperties}
            >
              {isRevealed ? (
                <>
                  {isRare && <span className={`reveal-halo rarity-${card.rarity}`} aria-hidden="true" />}
                  <Card card={card} />
                  {isNew && <span className="reveal-new-stamp">NEW</span>}
                </>
              ) : (
                <button
                  className={`card-back rarity-${card.rarity}`}
                  style={{ "--rarity": rarityDef.color } as CSSProperties}
                  onClick={() => onReveal([i])}
                  aria-label={`翻开第 ${i + 1} 张卡`}
                >
                  <span>XCP</span>
                  <PixelArt kind="trophy" />
                  <b>?</b>
                  <small>CLICK TO REVEAL</small>
                </button>
              )}
              {isRevealed && (
                <span className="reveal-rarity" style={{ color: rarityDef.color }}>
                  {rarityDef.name} · 已加入收藏
                </span>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="primary"
        onClick={() => {
          if (pack.revealed.length === 5) onClose();
          else onReveal([0, 1, 2, 3, 4]);
        }}
      >
        {pack.revealed.length === 5 ? "收好，下一包。 →" : "一键全开 →"}
      </button>
    </div>
  );
}
