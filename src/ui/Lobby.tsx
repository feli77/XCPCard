import type { CSSProperties } from "react";
import { events, rarities } from "../content/data";
import { ASCENSION_LEVELS, contestModifiers, getAscensionConfig } from "../content/modifiers";
import { uiText } from "../content/text";
import type { Category, ContestModifierId, EventDefinition } from "../content/types";
import { availableEvents, canStartMatch, cardById, DECK_SIZE } from "../game/engine";
import type { Match, Profile } from "../game/types";
import { Card } from "./Card";
import { PixelArt } from "./PixelArt";
import { AwardBadges } from "./AwardBadges";

interface LobbyProps {
  profile: Profile;
  match: Match | null;
  onBegin: (eventId: string) => void;
  onResume: () => void;
  onNextSeason: () => void;
  onEditDeck: () => void;
  onSelectAscension: (level: number) => void;
}

function getEventTraits(
  event: EventDefinition,
  ascension: number,
  freezeOverride?: number | null,
): string[] {
  const asc = getAscensionConfig(ascension);
  const traits: string[] = [];
  if (event.id === "online" || (event.readTimeDelta ?? 0) < 0) {
    traits.push("网络赛 · 速读开卷");
  }
  const freezeTime =
    freezeOverride !== undefined
      ? freezeOverride
      : asc.forceFreezeNonStarter && event.id !== "school" && event.id !== "online"
        ? asc.forcedFreezeTime
        : (event.freezeTime ?? null);
  if (freezeTime !== null) {
    traits.push(
      freezeTime < 240
        ? `提前封榜 · ${freezeTime}′`
        : event.kind === "main"
          ? "区域赛/ECF/WF · 末小时封榜"
          : "末小时封榜",
    );
  }
  const freeReshuffles = asc.freeReshufflesOverride ?? event.freeReshuffles ?? 1;
  if (freeReshuffles >= 2) {
    traits.push(`免费重洗 ${freeReshuffles} 次`);
  } else if (freeReshuffles === 0) {
    traits.push("无免费重洗");
  }
  if (asc.highTierTableLimit === 4 && (event.id === "ecf" || event.id === "wf")) {
    traits.push("牌桌上限 4 格");
  }
  return traits;
}

export function Lobby({
  profile,
  match,
  onBegin,
  onResume,
  onNextSeason,
  onEditDeck,
  onSelectAscension,
}: LobbyProps) {
  const playing = match?.status === "playing";
  const permitted = availableEvents(profile);
  const mainEvent = permitted.find((event) => event.kind === "main");
  const eventById = Object.fromEntries(
    events.map((event) => [event.id, event]),
  );
  const collectionCount = Object.values(profile.collection).reduce(
    (a, b) => a + b,
    0,
  );
  const lastResult = profile.history.at(-1);
  const text = uiText.lobby;

  const readyToStart = canStartMatch(profile);
  const canChangeAscension =
    !playing &&
    profile.mainIndex === 0 &&
    profile.playedEvents.length === 0 &&
    !profile.seasonEnded;
  const activeAscension = Math.max(0, Math.min(10, profile.ascension ?? 0));
  const ascensionInfo = ASCENSION_LEVELS[activeAscension];
  const ascensionConfig = getAscensionConfig(activeAscension);

  const ticketEvent = playing ? eventById[match.eventId] : profile.seasonEnded ? undefined : mainEvent;
  const ticketAscension = playing ? match.ascension : activeAscension;
  const ticketModifiers: ContestModifierId[] = playing
    ? match.modifiers
    : ticketEvent
      ? (profile.seasonModifiers?.[ticketEvent.id] ?? [])
      : [];
  const ticketTheme: Category | undefined = playing
    ? match.themeCategory
    : profile.seasonThemeCategory;
  const ticketTraits = ticketEvent
    ? getEventTraits(ticketEvent, ticketAscension, playing ? match.freezeTime : undefined)
    : [];

  return (
    <main className="lobby">
      <div className="lobby-title">
        <div>
          <span className="eyebrow">THE ROAD TO WORLD FINALS</span>
          <h1>
            下一站，
            {profile.seasonEnded ? "新的赛季" : mainEvent?.name || "世界舞台"}
            <span className="cursor">_</span>
          </h1>
          <p>{text.subtitle}</p>
        </div>
        <div className="edition-stamp">
          XCPC
          <br />
          <strong>300′</strong>
          <br />
          CARD CONTEST
        </div>
      </div>
      <section className="season-route">
        {events
          .filter((event) => event.kind === "main")
          .map((event, i) => (
            <div
              key={event.id}
              className={`route-stop ${i === profile.mainIndex && !profile.seasonEnded ? "current" : ""} ${profile.playedEvents.includes(event.id) ? "visited" : ""}`}
            >
              <span className="route-number">
                {profile.playedEvents.includes(event.id) ? "✓" : `0${i + 1}`}
              </span>
              <div>
                <strong>{event.name}</strong>
                <small>
                  {i < 4 ? `前 ${[50, 40, 25, 20][i]}% 晋级` : "最后一站"}
                </small>
              </div>
            </div>
          ))}
      </section>
      <section className="ascension-bar panel" aria-label="进阶难度">
        <div className="ascension-summary">
          <span className="ascension-badge">Lv.{activeAscension}</span>
          <div className="ascension-copy">
            <div className="ascension-headline">
              <strong>{ascensionInfo.name}</strong>
              <span className="ascension-mult">训练点 ×{ascensionConfig.trainingPointsMult}</span>
            </div>
            <p>{ascensionInfo.description}</p>
          </div>
        </div>
        <div className="ascension-controls">
          {profile.maxAscensionUnlocked === 0 ? (
            <span className="ascension-locked-badge">🔒 WF 夺牌后解锁进阶难度</span>
          ) : canChangeAscension ? (
            <div className="ascension-levels" role="group" aria-label="选择进阶等级">
              {Array.from({ length: profile.maxAscensionUnlocked + 1 }, (_, lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`ascension-btn ${activeAscension === lvl ? "active" : ""}`}
                  aria-pressed={activeAscension === lvl}
                  title={`${ASCENSION_LEVELS[lvl].name}：${ASCENSION_LEVELS[lvl].description}`}
                  onClick={() => onSelectAscension(lvl)}
                >
                  Lv.{lvl}
                </button>
              ))}
            </div>
          ) : (
            <span className="ascension-locked-badge">
              🔒 本季已锁定 Lv.{activeAscension}
            </span>
          )}
        </div>
      </section>
      <div className="lobby-grid">
        <section className="contest-ticket">
          <div className="ticket-top">
            <span>
              ENTRY TICKET / {profile.season} · LV.{ticketAscension}
            </span>
            <span>● {playing ? "MATCH PAUSED" : "READY TO CODE"}</span>
          </div>
          <div className="ticket-content">
            <div className="ticket-copy">
              <span className="eyebrow">
                {playing ? "比赛存档" : "主线赛事"}
              </span>
              <h2>
                {playing
                  ? eventById[match.eventId].name
                  : profile.seasonEnded
                    ? text.seasonEndTitle
                    : mainEvent?.name}
              </h2>
              <p>
                {playing
                  ? `比赛进行至 ${Math.floor(match.time)} 分钟。回来时，时钟会等你。`
                  : profile.seasonEnded
                    ? text.seasonEndDescription
                    : mainEvent?.description}
              </p>
              {(ticketTraits.length > 0 || ticketModifiers.length > 0) && (
                <div className="ticket-modifiers">
                  {ticketTraits.length > 0 && (
                    <div className="ticket-traits">
                      {ticketTraits.map((trait) => (
                        <span key={trait} className="trait-pill">
                          {trait}
                        </span>
                      ))}
                    </div>
                  )}
                  {ticketModifiers.length > 0 && (
                    <div className="modifier-list">
                      {ticketModifiers.map((modId) => {
                        const mod = contestModifiers[modId];
                        const isTheme = modId === "theme-focus" && !!ticketTheme;
                        return (
                          <div
                            key={modId}
                            className={`modifier-badge ${isTheme ? "is-theme" : ""}`}
                          >
                            <strong>
                              {mod.name}
                              {isTheme && <em className="theme-highlight">{ticketTheme}</em>}
                            </strong>
                            <span>{mod.description}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              <div className="ticket-facts">
                <span><b>{playing ? match.opponents.length + 1 : mainEvent?.teams || 40}</b> 支队伍</span>
                <span>
                  <b>
                    {playing
                      ? match.problems.length
                      : mainEvent?.problems || 10}
                  </b>{" "}
                  道题
                </span>
                <span>
                  <b>5</b> 分钟一场
                </span>
                <span>
                  最多 <b>{DECK_SIZE}</b> 张卡牌
                </span>
              </div>
            </div>
            <div className="ticket-illustration">
              <PixelArt kind="trophy" />
              <span>ACCEPTED</span>
              <i>★ ★ ★</i>
            </div>
          </div>
          <div className="ticket-bottom">
            <span className={!readyToStart && !playing ? "is-warn" : ""}>
              {playing
                ? `■ 本场使用开赛卡组 · 进行至 ${Math.floor(match.time)}′`
                : profile.deck.length === 0
                  ? "□ 请先开包并至少携带 1 张卡牌"
                  : profile.deck.length > DECK_SIZE
                    ? `□ 卡组超过 ${DECK_SIZE} 张，请先调整`
                    : `■ 卡组已就绪（${profile.deck.length}/${DECK_SIZE}）`}
            </span>
            {playing ? (
              <button className="primary" onClick={onResume}>
                继续比赛 <span>→</span>
              </button>
            ) : profile.seasonEnded ? (
              <button className="primary" onClick={onNextSeason}>
                开启下一季 <span>→</span>
              </button>
            ) : (
              <button
                className="primary"
                disabled={!readyToStart || !mainEvent}
                onClick={() => onBegin(mainEvent!.id)}
              >
                参加比赛 <span>→</span>
              </button>
            )}
          </div>
        </section>
        <section className="deck-preview panel">
          <div className="section-heading">
            <h3>这次带这些</h3>
            <span>{profile.deck.length} / {DECK_SIZE}</span>
          </div>
          <div className="mini-deck">
            {[...new Set(profile.deck)].slice(0, 4).map((id, i) => (
              <div
                key={id}
                style={{ "--tilt": `${(i - 1.5) * 7}deg` } as CSSProperties}
              >
                <Card card={cardById[id]} compact />
              </div>
            ))}
          </div>
          <div className="deck-preview-bottom">
            <span>
              {Object.keys(profile.collection).length} 种卡牌 ·{" "}
              {collectionCount} 张收藏
            </span>
            <button className="text-button" onClick={onEditDeck}>
              调整卡组 ↗
            </button>
          </div>
        </section>
      </div>
      <div className="lobby-bottom">
        <section className="side-contests">
          <div className="section-heading">
            <h3>顺路打一场</h3>
            <span>支线赛事 · 每季各一次</span>
          </div>
          <div className="side-row">
            {events
              .filter((event) => event.kind === "side")
              .map((event) => {
                const sideModifiers = profile.seasonModifiers?.[event.id] ?? [];
                const sideTraits = getEventTraits(event, activeAscension).filter(
                  (t) => t.includes("封榜"),
                );
                return (
                  <button
                    key={event.id}
                    className="side-ticket"
                    disabled={
                      !permitted.some((e) => e.id === event.id) ||
                      !!playing ||
                      !readyToStart
                    }
                    onClick={() => onBegin(event.id)}
                  >
                    <span className="side-icon">↗</span>
                    <span className="side-body">
                      <strong>{event.name}</strong>
                      <small>
                        {profile.playedEvents.includes(event.id)
                          ? "本季已参加"
                          : profile.mainIndex === 0
                            ? "校赛后开放"
                            : `${event.teams} 队 · 保底${rarities[event.guarantee].name}卡 · 不影响主线资格`}
                      </small>
                      {(sideModifiers.length > 0 || sideTraits.length > 0) && (
                        <span className="side-modifiers">
                          {sideTraits.map((trait) => (
                            <span key={trait} className="trait-pill">
                              {trait}
                            </span>
                          ))}
                          {sideModifiers.map((modId) => {
                            const mod = contestModifiers[modId];
                            const isTheme =
                              modId === "theme-focus" && !!profile.seasonThemeCategory;
                            return (
                              <span
                                key={modId}
                                className={`modifier-pill ${isTheme ? "is-theme" : ""}`}
                                title={mod.description}
                              >
                                {mod.name}
                                {isTheme ? ` · ${profile.seasonThemeCategory}` : ""}
                              </span>
                            );
                          })}
                        </span>
                      )}
                    </span>
                    <b>→</b>
                  </button>
                );
              })}
          </div>
        </section>
        <aside className="daily-note">
          <span>来自机房的一句话</span>
          <p>{text.note}</p>
          <small>{text.noteReply}</small>
        </aside>
      </div>
      {lastResult && (
        <div className="last-result">
          上一场 · {eventById[lastResult.eventId].name}
          {lastResult.ascension > 0 ? ` (Lv.${lastResult.ascension})` : ""}
          {"　"}{lastResult.solved} AC　排名 #{lastResult.rank}　奖励 {lastResult.packs} 包
          {"　"}<AwardBadges medal={lastResult.medal} title={lastResult.title} />
        </div>
      )}
      <footer>
        {text.footer}
        <span>XCPCard / INSERT ALGORITHM</span>
      </footer>
    </main>
  );
}
