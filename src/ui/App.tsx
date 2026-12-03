import { useEffect, useRef, useState } from 'react';
import { events } from '../content/data';
import { uiText } from '../content/text';
import { acknowledgeAchievementNotifications, processMatchAchievements } from '../game/achievements';
import { buildRecommendedDeck, purchaseOffer, recycleCard } from '../game/economy';
import {
  act,
  advanceJudging,
  advanceMatch,
  cardById,
  collectCard,
  createProfile,
  DECK_SIZE,
  nextSeason,
  openPack,
  setAscension,
  setDeck,
  setPaused,
  settleMatch,
  startMatch,
} from '../game/engine';
import { createScrollboard, finishScrollboard, stepScrollboard, type ScrollboardState } from '../game/scrollboard';
import type { Action, Match, MatchResult, Profile } from '../game/types';
import { AchievementDetailsProvider } from './AchievementCard';
import { AchievementUnlocks } from './AchievementUnlocks';
import { AwardBadges } from './AwardBadges';
import { Collection } from './Collection';
import { Lobby } from './Lobby';
import { MatchView, type MatchSpeed } from './MatchView';
import { Packs, PackReveal, type OpenedPack } from './Packs';
import { PixelArt } from './PixelArt';
import { ScrollboardModal } from './ScrollboardModal';
import { Training } from './Training';
import { TrainingBalance, TrainingPoints } from './TrainingPoints';
import { TrophyRoom } from './TrophyRoom';
import { sound } from './audio';

type Screen = 'lobby' | 'deck' | 'packs' | 'honors' | 'training' | 'match';

interface Session {
  profile: Profile;
  match: Match | null;
  result: MatchResult | null;
  openedPack: OpenedPack | null;
}

const SAVE_KEY = 'xcpcard-save-v2';
const eventById = Object.fromEntries(events.map(event => [event.id, event]));

function freshSession(): Session {
  return {
    profile: createProfile(),
    match: null,
    result: null,
    openedPack: null,
  };
}

function load(): Session {
  const saved = localStorage.getItem(SAVE_KEY);
  if (!saved) return freshSession();
  try {
    const session = JSON.parse(saved) as Session;
    if (!session?.profile || session.profile.version !== 2) return freshSession();
    if (session.match?.status === 'playing') session.match.paused = true;
    return session;
  } catch {
    return freshSession();
  }
}

export function App() {
  const [session, setSession] = useState<Session>(load);
  const [screen, setScreen] = useState<Screen>(() => (session.match ? 'match' : 'lobby'));
  const [selected, setSelected] = useState<string[]>([]);
  const [speed, setSpeed] = useState<MatchSpeed>(1);
  const [viewProblem, setViewProblem] = useState(session.match?.currentProblem || 0);
  const [category, setCategory] = useState('全部');
  const [rarity, setRarity] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [scrollboard, setScrollboard] = useState<ScrollboardState | null>(null);
  const previousFeedback = useRef(session.match?.feedback?.id);
  const judgingClock = useRef(0);

  const { profile, match, result, openedPack } = session;
  const playing = match?.status === 'playing';
  const judging = !!match?.problems.some(problem => problem.judging);
  const ticking = playing || judging;

  useEffect(() => {
    localStorage.setItem(SAVE_KEY, JSON.stringify(session));
  }, [session]);

  useEffect(() => {
    if (!match || match.paused || !ticking) return;
    let last = performance.now();
    const tickDuration = 1000 / speed;
    judgingClock.current = last;
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.floor((now - last) / tickDuration);
      const judgingElapsed = now - judgingClock.current;
      judgingClock.current = now;
      last += elapsed * tickDuration;
      setSession(s => {
        if (!s.match) return s;
        const next = advanceMatch(advanceJudging(s.match, judgingElapsed), elapsed);
        return next === s.match ? s : { ...s, match: next, profile: processMatchAchievements(s.profile, next) };
      });
    }, 100);
    return () => clearInterval(timer);
  }, [match?.id, match?.paused, ticking, speed]);

  useEffect(() => {
    if (match?.status !== 'finished' || judging || result?.matchId === match.id) return;
    setSession(s => {
      if (!s.match || s.result?.matchId === s.match.id) return s;
      const settled = settleMatch(s.profile, s.match);
      return { ...s, ...settled };
    });
    if (match.freezeTime !== null) {
      setScrollboard(prev => (prev?.matchId === match.id ? prev : createScrollboard(match)));
    }
  }, [match?.status, match?.id, match?.freezeTime, result?.matchId, judging]);

  useEffect(() => {
    if (!match?.feedback || match.feedback.id === previousFeedback.current) return;
    previousFeedback.current = match.feedback.id;
    sound(match.feedback.result);
  }, [match?.feedback?.id]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  function command(action: Action) {
    const now = performance.now();
    const elapsed = now - judgingClock.current;
    judgingClock.current = now;
    setSession(s => {
      const next = act(advanceJudging(s.match!, elapsed), action);
      return { ...s, match: next, profile: processMatchAchievements(s.profile, next) };
    });
    if (action.type === 'play' || action.type === 'discard-hand') setSelected([]);
  }

  function navigate(next: Screen) {
    if (screen === 'match' && match?.status === 'playing') {
      const elapsed = performance.now() - judgingClock.current;
      setSession(s => {
        const nextMatch = setPaused(advanceJudging(s.match!, elapsed), true);
        return { ...s, match: nextMatch, profile: processMatchAchievements(s.profile, nextMatch) };
      });
    }
    setScreen(next);
    setSelected([]);
  }

  function begin(eventId: string) {
    previousFeedback.current = undefined;
    const next = startMatch(profile, eventId);
    setScrollboard(null);
    setSession(s => ({ ...s, match: next, result: null }));
    setViewProblem(0);
    setSelected([]);
    setSpeed(1);
    setScreen('match');
  }

  function chooseProblem(index: number) {
    setViewProblem(index);
    if (!match?.paused) {
      command({ type: 'switch', problem: index });
    }
    setSelected([]);
  }

  function togglePause() {
    const elapsed = performance.now() - judgingClock.current;
    const next = setPaused(advanceJudging(match!, elapsed), !match!.paused);
    setSession(s => ({ ...s, match: next, profile: processMatchAchievements(s.profile, next) }));
    if (!next.paused) setViewProblem(next.currentProblem);
  }

  function buyPack(index: number) {
    const { eventId, category, achievementId, levelId } = profile.packs[index];
    const opened = openPack(profile, index);
    const seen = new Set(profile.achievements.collected);
    const newIndices: number[] = [];
    opened.cards.forEach((id, i) => {
      if (!seen.has(id)) {
        newIndices.push(i);
        seen.add(id);
      }
    });
    setSession(s => ({
      ...s,
      profile: opened.profile,
      openedPack: { cards: opened.cards, revealed: [], newIndices, eventId, category, achievementId, levelId },
    }));
  }

  function reveal(indices: number[]) {
    if (!openedPack) return;
    const fresh = indices.filter(i => !openedPack.revealed.includes(i));
    if (!fresh.length) return;
    const maxRarity = Math.max(...fresh.map(i => cardById[openedPack.cards[i]].rarity));
    sound(maxRarity >= 6 ? 'epic' : maxRarity >= 4 ? 'rare' : 'flip');
    setSession(s => {
      if (!s.openedPack) return s;
      const freshIndices = [...new Set(indices)].filter(
        i => i >= 0 && i < s.openedPack!.cards.length && !s.openedPack!.revealed.includes(i),
      );
      if (!freshIndices.length) return s;
      const updated = freshIndices.reduce((prof, i) => collectCard(prof, s.openedPack!.cards[i]), s.profile);
      return {
        ...s,
        profile: updated,
        openedPack: {
          ...s.openedPack!,
          revealed: [...s.openedPack!.revealed, ...freshIndices],
        },
      };
    });
  }

  function removeCard(cardId: string) {
    const deck = [...profile.deck];
    deck.splice(deck.indexOf(cardId), 1);
    setSession(s => ({ ...s, profile: setDeck(s.profile, deck) }));
  }

  function addCard(cardId: string) {
    if (profile.deck.length >= DECK_SIZE) {
      setNotice(uiText.collection.full);
      return;
    }
    const count = profile.deck.filter(id => id === cardId).length;
    if (count >= profile.collection[cardId]) {
      setNotice(uiText.collection.allIncluded);
      return;
    }
    setSession(s => ({
      ...s,
      profile: setDeck(s.profile, [...s.profile.deck, cardId]),
    }));
  }

  return (
    <AchievementDetailsProvider>
      <div className={`app ${screen === 'match' ? 'in-match' : ''}`}>
        <header className="app-header">
          <div className="header-brand">
            <button className="brand" onClick={() => navigate('lobby')} aria-label="返回大厅">
              <span className="brand-icon">X</span>
              <strong>
                XCP<span>Card</span>
              </strong>
            </button>
            <div className="header-season">
              <div className="season-stack">
                <span className="tiny-label">SEASON</span>
                <b>{profile.season}</b>
              </div>
              {profile.ascension > 0 && (
                <span className="ascension-badge" title={`进阶等级 Lv.${profile.ascension}`}>
                  Lv.{profile.ascension}
                </span>
              )}
            </div>
          </div>
          {screen !== 'match' ? (
            <nav aria-label="主导航">
              {(
                [
                  ['lobby', '大厅', 'nav-lobby'],
                  ['deck', '收藏', 'nav-deck'],
                  ['packs', '卡包', 'nav-pack'],
                  ['training', '加训', 'bolt'],
                  ['honors', '成就', 'nav-trophy'],
                ] as const
              ).map(([key, label, icon]) => (
                <button
                  key={key}
                  className={screen === key ? 'nav-active' : ''}
                  aria-current={screen === key ? 'page' : undefined}
                  onClick={() => navigate(key)}
                >
                  <PixelArt kind={icon} className="nav-icon" />
                  {label}
                  {key === 'packs' && profile.packs.length > 0 && <i>{profile.packs.length}</i>}
                </button>
              ))}
            </nav>
          ) : (
            <div className="match-title">
              <span className="live-dot" />
              {match && eventById[match.eventId].name}
            </div>
          )}
          <div className="header-meta">
            <TrainingBalance amount={profile.trainingPoints} />
            {screen === 'match' && (
              <button className="text-button" onClick={() => navigate('lobby')}>
                保存并离场 ↗
              </button>
            )}
          </div>
        </header>

        {screen !== 'match' && (
          <div key={screen} className="tab-content">
            {screen === 'lobby' && (
              <Lobby
                profile={profile}
                match={match}
                onBegin={begin}
                onResume={() => {
                  setViewProblem(match!.currentProblem);
                  setScreen('match');
                }}
                onNextSeason={() => setSession(s => ({ ...s, profile: nextSeason(s.profile) }))}
                onEditDeck={() => navigate('deck')}
                onSelectAscension={(level: number) =>
                  setSession(s => ({ ...s, profile: setAscension(s.profile, level) }))
                }
              />
            )}

            {screen === 'deck' && (
              <Collection
                profile={profile}
                playing={!!playing}
                category={category}
                onCategory={setCategory}
                rarity={rarity}
                onRarity={setRarity}
                onRemove={removeCard}
                onAdd={addCard}
                onDialogChange={setDialogOpen}
                onRecycle={id => setSession(s => ({ ...s, profile: recycleCard(s.profile, id) }))}
                onRecommendDeck={() =>
                  setSession(s => ({
                    ...s,
                    profile: setDeck(s.profile, buildRecommendedDeck(s.profile.collection)),
                  }))
                }
                onClearDeck={() => setSession(s => ({ ...s, profile: setDeck(s.profile, []) }))}
              />
            )}

            {screen === 'packs' && <Packs profile={profile} onOpen={buyPack} onContest={() => navigate('lobby')} />}
            {screen === 'training' && (
              <Training
                profile={profile}
                onPurchase={id => setSession(s => ({ ...s, profile: purchaseOffer(s.profile, id) }))}
              />
            )}
            {screen === 'honors' && <TrophyRoom profile={profile} />}
          </div>
        )}

        {screen === 'match' && match && (
          <MatchView
            match={match}
            speed={speed}
            onDialogChange={setDialogOpen}
            viewProblem={viewProblem}
            selected={selected}
            onCommand={command}
            onChooseProblem={chooseProblem}
            onToggleSelected={uid =>
              setSelected(ids => (ids.includes(uid) ? ids.filter(id => id !== uid) : [...ids, uid]))
            }
            onTogglePause={togglePause}
            onChangeSpeed={setSpeed}
          />
        )}

        {scrollboard && screen === 'match' && (
          <ScrollboardModal
            state={scrollboard}
            onStep={() => setScrollboard(s => (s ? stepScrollboard(s) : null))}
            onFinish={() => setScrollboard(s => (s ? finishScrollboard(s) : null))}
            onComplete={() => setScrollboard(null)}
          />
        )}

        {result && screen === 'match' && !scrollboard && (
          <div className="modal-backdrop">
            <section className="result-modal">
              <span className="eyebrow">CONTEST FINISHED</span>
              <h2>
                停止敲键盘，
                <br />
                开始拍大腿。
              </h2>
              <div className="result-values">
                <div>
                  <strong>{result.solved}</strong>
                  <span>AC</span>
                </div>
                <div>
                  <strong>#{result.rank}</strong>
                  <span>共 {result.teams} 支队伍</span>
                </div>
                <div>
                  <strong>{Math.floor(result.penalty)}</strong>
                  <span>总罚时</span>
                </div>
              </div>
              {(result.medal || result.title) && (
                <div className="result-awards">
                  <AwardBadges medal={result.medal} title={result.title} />
                </div>
              )}
              <p>
                {eventById[result.eventId].kind === 'side'
                  ? '支线完赛，主线门票依然有效。'
                  : result.seasonEnded
                    ? result.eventId === events.filter(e => e.kind === 'main').at(-1)!.id
                      ? '世界舞台打卡成功。下一季，再写一页。'
                      : '本季到站。收藏留下，下季再来。'
                    : result.promoted
                      ? '晋级！下一站的门票，拿好了。'
                      : '评测机今天有自己的想法。'}
              </p>
              <div className="reward-label">
                <PixelArt kind="trophy" />
                <span>
                  带回 <b>{result.packs} 包</b> 比赛奖励 ·{' '}
                  <b>
                    <TrainingPoints amount={`+${result.trainingPoints ?? 0}`} />
                  </b>
                </span>
              </div>
              <button
                className="primary"
                onClick={() => {
                  setScrollboard(null);
                  setSession(s => ({ ...s, match: null, result: null }));
                  setScreen('packs');
                }}
              >
                领取卡包 →
              </button>
            </section>
          </div>
        )}

        {openedPack && (
          <PackReveal
            pack={openedPack}
            onReveal={reveal}
            onClose={() => setSession(s => ({ ...s, openedPack: null }))}
          />
        )}

        {!openedPack && !(result && screen === 'match') && !scrollboard && !dialogOpen && (
          <AchievementUnlocks
            profile={profile}
            onAcknowledge={ids =>
              setSession(s => ({ ...s, profile: acknowledgeAchievementNotifications(s.profile, ids) }))
            }
          />
        )}

        {notice && (
          <div className="notice" role="status">
            {notice}
          </div>
        )}
      </div>
    </AchievementDetailsProvider>
  );
}
