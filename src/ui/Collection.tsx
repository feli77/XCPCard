import './collection-ux.css';
import { TrainingPoints } from './TrainingPoints';
import { useEffect, useRef, useState } from 'react';
import { RECYCLE_POINTS } from '../game/economy';
import type { CSSProperties } from "react";
import { formatAbility, tagLabels } from "../content/abilities";
import { cards, rarities } from "../content/data";
import { uiText } from "../content/text";
import type { CardDefinition, Category } from "../content/types";
import { canStartMatch, cardById, DECK_SIZE } from "../game/engine";
import type { Profile } from "../game/types";
import { Card } from "./Card";
import { PixelArt } from "./PixelArt";
import { useCardDrag } from "./useCardDrag";

interface CollectionProps {
  profile: Profile;
  onDialogChange: (open: boolean) => void;
  playing: boolean;
  category: string;
  onCategory: (category: string) => void;
  rarity: number | null;
  onRarity: (rarity: number | null) => void;
  onRemove: (cardId: string) => void;
  onAdd: (cardId: string) => void;
  onRecycle: (cardId: string) => void;
  onRecommendDeck: () => void;
  onClearDeck: () => void;
}

type CardZone = "collection" | "deck";
type SortMode = "default" | "rarity" | "score" | "time";

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: "default", label: "默认" },
  { value: "rarity", label: "稀有度" },
  { value: "score", label: "分数" },
  { value: "time", label: "耗时" },
];

const CATEGORIES: Category[] = [
  "基础算法",
  "图论",
  "数学",
  "DP",
  "数据结构",
  "字符串",
  "计算几何",
];

const CATEGORY_SHORT: Record<Category, string> = {
  基础算法: "基础",
  图论: "图论",
  数学: "数学",
  DP: "DP",
  数据结构: "结构",
  字符串: "字符",
  计算几何: "几何",
};

function matchesQuery(card: CardDefinition, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const tagText = (card.tags ?? [])
    .map((tag) => `${tagLabels[tag]} ${tag}`)
    .join(" ");
  const abilityText = [
    formatAbility(card),
    card.abilityText ?? "",
    card.effectText ?? "",
  ].join(" ");
  const haystack = `${card.name} ${card.id} ${card.categories.join(" ")} ${tagText} ${abilityText}`.toLowerCase();
  return haystack.includes(q);
}

function getFatigueForecast(deckSize: number): { tone: "warn" | "mid" | "good"; text: string } {
  if (deckSize === 0) {
    return { tone: "warn", text: "尚未携带卡牌，至少保留 1 张才能开赛" };
  }
  if (deckSize <= 12) {
    return { tone: "warn", text: "极简卡组：轮转极快，中后期易触发高额洗牌疲劳" };
  }
  if (deckSize <= 23) {
    return { tone: "mid", text: "紧凑卡组：轮转顺畅，注意控制重洗" };
  }
  return { tone: "good", text: "均衡厚卡组：抗疲劳强，容错稳定" };
}

function matchesRequiresLeft(requirer: CardDefinition, enabler: CardDefinition): boolean {
  if (requirer.ability?.kind !== "requires-left" || enabler.type !== "algorithm") return false;
  const { tag, category } = requirer.ability;
  if (tag) return Boolean(enabler.tags?.includes(tag));
  if (category) return enabler.categories.includes(category);
  return false;
}

function matchesBoostRight(booster: CardDefinition, target: CardDefinition): boolean {
  if (booster.ability?.kind !== "boost-right" || target.type !== "algorithm") return false;
  return Boolean(booster.ability.category && target.categories.includes(booster.ability.category));
}

function matchesSynergyAbility(synergyCard: CardDefinition, partner: CardDefinition): boolean {
  if (synergyCard.ability?.kind !== "synergy" || partner.type !== "algorithm") return false;
  const { by } = synergyCard.ability;
  const target =
    synergyCard.ability.target ??
    (by === "tag" ? synergyCard.tags?.[0] : synergyCard.categories[0]);
  if (!target) return false;
  return by === "tag"
    ? Boolean(partner.tags?.includes(target as never))
    : partner.categories.includes(target as Category);
}

/** Determine whether two cards share an active synergy or algorithm tag in deck building. */
function hasCollectionSynergy(source: CardDefinition, candidate: CardDefinition): boolean {
  if (source.id === candidate.id) {
    return matchesSynergyAbility(source, candidate);
  }
  if (matchesRequiresLeft(source, candidate) || matchesRequiresLeft(candidate, source)) {
    return true;
  }
  if (matchesBoostRight(source, candidate) || matchesBoostRight(candidate, source)) {
    return true;
  }
  if (matchesSynergyAbility(source, candidate) || matchesSynergyAbility(candidate, source)) {
    return true;
  }
  if (source.type === "algorithm" && candidate.type === "algorithm") {
    return Boolean(source.tags?.some((tag) => candidate.tags?.includes(tag)));
  }
  return false;
}

export function Collection({
  profile,
  onDialogChange,
  playing,
  category,
  onCategory,
  rarity,
  onRarity,
  onRemove,
  onAdd,
  onRecycle,
  onRecommendDeck,
  onClearDeck,
}: CollectionProps) {
  const [pendingRecycle, setPendingRecycle] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [showUnowned, setShowUnowned] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>("default");
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  useEffect(() => {
    onDialogChange(pendingRecycle !== null);
    return () => onDialogChange(false);
  }, [pendingRecycle, onDialogChange]);
  function requestRecycle(id: string) {
    if (cardById[id].rarity >= 4) setPendingRecycle(id);
    else onRecycle(id);
  }
  const { dragged: draggedCard, startDrag, onClickCapture, onPointerDownCapture } = useCardDrag<{ from: CardZone; id: string }>((item, target) => {
    if (target === "recycle") { requestRecycle(item.id); return true; }
    if (item.from === target) return false;
    if (target === "deck") onAdd(item.id);
    else if (target === "collection") onRemove(item.id);
    else return false;
    return true;
  });
  const collectionCount = Object.values(profile.collection).reduce(
    (a, b) => a + b,
    0,
  );
  const deckCount = (id: string) =>
    profile.deck.filter((cardId) => cardId === id).length;
  const filteredCards = cards.filter(
    (card) =>
      (showUnowned || Boolean(profile.collection[card.id])) &&
      (rarity === null || card.rarity === rarity) &&
      (category === "全部" ||
        (category === "技巧" && card.type === "technique") ||
        card.categories.some((c) => c === category)) &&
      matchesQuery(card, query),
  );
  const visibleCards =
    sortBy === "default"
      ? filteredCards
      : [...filteredCards].sort((a, b) => {
          if (sortBy === "rarity") return b.rarity - a.rarity;
          if (sortBy === "score") return b.score - a.score;
          return a.time - b.time;
        });
  const hoveredCard = hoveredCardId ? cardById[hoveredCardId] : undefined;

  const deckCards = profile.deck.map((id) => cardById[id]).filter(Boolean);
  const algCount = deckCards.filter((card) => card.type === "algorithm").length;
  const techCount = deckCards.filter((card) => card.type === "technique").length;
  const categoryCoverage = CATEGORIES.map((cat) => ({
    category: cat,
    short: CATEGORY_SHORT[cat],
    count: deckCards.filter((card) => card.categories.includes(cat)).length,
  }));
  const missingCount = categoryCoverage.filter((item) => item.count === 0).length;
  const fatigue = getFatigueForecast(profile.deck.length);
  const deckValid = canStartMatch(profile);

  return (
    <main className="collection-page" onClickCapture={onClickCapture} onPointerDownCapture={onPointerDownCapture}>
      {playing && (
        <div className="inline-notice">{uiText.collection.inMatch}</div>
      )}
      <div className="collection-layout">
        <section
          className={`collection-library ${draggedCard?.from === "deck" ? "drop-target" : ""}`}
          data-card-drop="collection"
        >
          <div className="collection-toolbar">
            <div className="collection-toolbar-top">
              <h3>
                全部收藏 <small>{collectionCount} 张</small>
              </h3>
            </div>
            <div className="collection-filter-row">
              <div className="filter-group category-filters" role="group" aria-label="类别筛选">
                <span className="filter-label">类别</span>
                {[
                  "全部",
                  "基础算法",
                  "图论",
                  "数学",
                  "DP",
                  "数据结构",
                  "字符串",
                  "计算几何",
                  "技巧",
                ].map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={category === name ? "active" : ""}
                    aria-pressed={category === name}
                    onClick={() => onCategory(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="filter-group sort-filters" role="group" aria-label="排序方式">
                <span className="filter-label">排序</span>
                {SORT_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={sortBy === option.value ? "active" : ""}
                    aria-pressed={sortBy === option.value}
                    onClick={() => setSortBy(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="collection-filter-row">
              <div className="filter-group rarity-filters" role="group" aria-label="稀有度筛选">
                <span className="filter-label">稀有度</span>
                <button
                  type="button"
                  className={rarity === null ? "active" : ""}
                  aria-pressed={rarity === null}
                  onClick={() => onRarity(null)}
                >
                  全部
                </button>
                {rarities.map((definition, index) => (
                  <button
                    key={definition.name}
                    type="button"
                    className={rarity === index ? "active" : ""}
                    style={{ "--rarity": definition.color } as CSSProperties}
                    aria-pressed={rarity === index}
                    onClick={() => onRarity(index)}
                  >
                    <span className="rarity-dot" aria-hidden="true" />
                    {definition.name}
                  </button>
                ))}
              </div>
              <div className="collection-toolbar-actions">
                <button
                  type="button"
                  className={`unowned-toggle ${showUnowned ? "active" : ""}`}
                  aria-pressed={showUnowned}
                  onClick={() => setShowUnowned((prev) => !prev)}
                >
                  <span className="toggle-box" aria-hidden="true" />
                  显示未拥有
                </button>
                <div className="collection-search">
                  <svg
                    className="search-icon"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    aria-hidden="true"
                  >
                    <circle cx="7" cy="7" r="4.5" />
                    <path d="M10.5 10.5 14 14" strokeLinecap="round" />
                  </svg>
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="搜索卡牌名 / 标签 / 机制..."
                    aria-label="搜索卡牌名称、标签或机制"
                  />
                  {query && (
                    <button
                      type="button"
                      className="search-clear"
                      aria-label="清空搜索"
                      onClick={() => setQuery("")}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          {visibleCards.length === 0 && (
            <p className="empty-copy">没有符合筛选条件的卡牌。</p>
          )}
          <div className="collection-cards" onMouseLeave={() => setHoveredCardId(null)}>
            {visibleCards.map((card) => {
              const ownedCount = profile.collection[card.id] ?? 0;
              const isOwned = ownedCount > 0;
              const synergyMatch = Boolean(hoveredCard && hasCollectionSynergy(hoveredCard, card));
              return (
                <div
                  className={`collection-item ${!isOwned ? "is-unowned" : ""} ${synergyMatch ? "is-synergy-match" : ""}`}
                  key={card.id}
                  onMouseEnter={() => setHoveredCardId(card.id)}
                  onMouseLeave={() => setHoveredCardId((curr) => (curr === card.id ? null : curr))}
                  onFocus={() => setHoveredCardId(card.id)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setHoveredCardId((curr) => (curr === card.id ? null : curr));
                    }
                  }}
                >
                  {synergyMatch && <span className="synergy-match-pill">⚡协同</span>}
                  {isOwned ? (
                    <>
                      <Card
                        card={card}
                        count={ownedCount}
                        synergyReady={synergyMatch}
                        onClick={() => onAdd(card.id)}
                        draggable
                        dragging={draggedCard?.from === "collection" && draggedCard.id === card.id}
                        onPointerDown={(event) => startDrag(event, { from: "collection", id: card.id })}
                      />
                      <span>
                        已带 {deckCount(card.id)} / {ownedCount}
                      </span>
                    </>
                  ) : (
                    <>
                      <Card card={card} locked synergyReady={synergyMatch} />
                      <span className="unowned-label">未入藏</span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        <div className="collection-sidebar">
          <section
            className={`deck-editor panel ${draggedCard?.from === "collection" ? "drop-target" : ""}`}
            data-card-drop="deck"
          >
            <div className="section-heading">
              <h3>
                参赛卡组 <small className="deck-count">{profile.deck.length} / {DECK_SIZE}</small>
              </h3>
              <div className="deck-heading-actions">
                <button
                  type="button"
                  className="clear-deck-btn"
                  disabled={profile.deck.length === 0}
                  onClick={onClearDeck}
                  title="清空当前参赛卡组"
                >
                  清空
                </button>
                <button
                  type="button"
                  className="recommend-deck-btn"
                  disabled={collectionCount === 0}
                  onClick={onRecommendDeck}
                  title="自动从收藏中构筑兼顾类别覆盖与协同的推荐卡组"
                >
                  一键组卡
                </button>
              </div>
            </div>
            <span
              className={`deck-state ${deckValid ? "valid" : ""}`}
            >
              {profile.deck.length === 0
                ? "□ 至少携带 1 张卡牌"
                : profile.deck.length > DECK_SIZE
                  ? `□ 最多携带 ${DECK_SIZE} 张`
                  : "■ 可以参赛 · 点击或拖出"}
            </span>
            <div className="deck-diagnostics">
              <div className="diag-split">
                <span>算法 <b>{algCount}</b> · 技巧 <b>{techCount}</b></span>
                <span className={missingCount > 0 ? "diag-gap" : "diag-full"}>
                  {missingCount > 0 ? `缺 ${missingCount} 类` : "7 类齐备"}
                </span>
              </div>
              <div className="diag-coverage" aria-label="七类算法覆盖度">
                {categoryCoverage.map((item) => (
                  <span
                    key={item.category}
                    className={`cov-pill ${item.count === 0 ? "is-missing" : "is-covered"}`}
                    title={`${item.category}：${item.count} 张`}
                  >
                    {item.short} <b>{item.count}</b>
                  </span>
                ))}
              </div>
              <p className={`diag-fatigue is-${fatigue.tone}`}>{fatigue.text}</p>
            </div>
            <div className="deck-slots" onMouseLeave={() => setHoveredCardId(null)}>
              {[...new Set(profile.deck)].map((id) => {
                const entryCard = cardById[id];
                const deckSynergy = Boolean(hoveredCard && entryCard && hoveredCard.id !== id && hasCollectionSynergy(hoveredCard, entryCard));
                return (
                  <button
                    key={id}
                    className={`deck-entry ${draggedCard?.from === "deck" && draggedCard.id === id ? "is-dragging" : ""} ${deckSynergy ? "is-deck-synergy" : ""}`}
                    style={
                      {
                        "--rarity": rarities[cardById[id].rarity].color,
                      } as CSSProperties
                    }
                    onClick={() => {
                      if (deckCount(id) <= 1) {
                        setHoveredCardId((curr) => (curr === id ? null : curr));
                      }
                      onRemove(id);
                    }}
                    onMouseEnter={() => setHoveredCardId(id)}
                    onMouseLeave={() => setHoveredCardId((curr) => (curr === id ? null : curr))}
                    onFocus={() => setHoveredCardId(id)}
                    onBlur={() => setHoveredCardId((curr) => (curr === id ? null : curr))}
                    draggable={false}
                    data-draggable
                    onDragStart={(event) => event.preventDefault()}
                    onPointerDown={(event) => startDrag(event, { from: "deck", id }, { width: 125, height: 183 })}
                  >
                    {draggedCard?.from === "deck" && draggedCard.id === id ? <Card card={cardById[id]} /> : <>
                      <PixelArt kind={cardById[id].art} />
                      <span>{cardById[id].name}</span>
                      <b>×{deckCount(id)}</b>
                      <i>−</i>
                    </>}
                  </button>
                );
              })}
              {profile.deck.length === 0 && (
                <p className="empty-copy">{uiText.collection.empty}</p>
              )}
            </div>
          </section>
          <section className={`recycle-zone panel ${draggedCard ? 'drop-target' : ''}`} data-card-drop="recycle" aria-label="知识回炉">
            <span className="recycle-icon" aria-hidden="true">♨</span>
            <h3>知识回炉</h3>
            <p>{draggedCard ? <>放入一张「{cardById[draggedCard.id].name}」，获得 <TrainingPoints amount={RECYCLE_POINTS[cardById[draggedCard.id].rarity]} /></> : '把卡拖进来，知识炼成训练点。'}</p>
            <small>每次分解一张 · 紫及以上需要确认</small>
          </section>
        </div>
      </div>
      {pendingRecycle && <RecycleDialog cardId={pendingRecycle}
        removesFromDeck={deckCount(pendingRecycle) >= profile.collection[pendingRecycle]}
        onClose={() => setPendingRecycle(null)}
        onConfirm={() => { onRecycle(pendingRecycle); setPendingRecycle(null); }} />}

    </main>
  );
}

function RecycleDialog({ cardId, removesFromDeck, onClose, onConfirm }: {
  cardId: string; removesFromDeck: boolean; onClose: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  const card = cardById[cardId];
  return <dialog ref={dialog} className="recycle-dialog" aria-labelledby="recycle-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <h2 id="recycle-title">让这份知识回炉？</h2>
    <p>{rarities[card.rarity].name} · {card.name} ×1</p>
    <p>分解后获得 <b><TrainingPoints amount={RECYCLE_POINTS[card.rarity]} /></b>。</p>
    {removesFromDeck && <p>这张卡也会从参赛卡组中移出。</p>}
    <div className="recycle-actions">
      <button autoFocus onClick={onClose}>取消</button>
      <button className="primary" onClick={onConfirm}>确认分解</button>
    </div>
  </dialog>;
}
