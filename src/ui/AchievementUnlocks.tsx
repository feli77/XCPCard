import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { achievementKey, getAchievementView } from '../game/achievements';
import type { Profile } from '../game/types';
import { PixelArt } from './PixelArt';

export function AchievementUnlocks({ profile, onAcknowledge }: { profile: Profile; onAcknowledge: (ids: string[]) => void }) {
  const [paused, setPaused] = useState(false);
  const notifications = getAchievementView(profile).flatMap(achievement => achievement.hidden ? [] : achievement.levels
    .filter(level => profile.achievements.notifications.includes(achievementKey(achievement.id, level.id)))
    .map(level => ({ achievement, level, id: achievementKey(achievement.id, level.id) })));

  const ids = notifications.map(item => item.id);
  const keySig = ids.join(',');
  const duration = Math.min(7000, 3500 + notifications.length * 500);

  const onAcknowledgeRef = useRef(onAcknowledge);
  onAcknowledgeRef.current = onAcknowledge;
  const idsRef = useRef(ids);
  idsRef.current = ids;

  useEffect(() => {
    setPaused(false);
  }, [keySig]);

  useEffect(() => {
    if (!keySig || paused) return;
    const timer = window.setTimeout(() => {
      onAcknowledgeRef.current(idsRef.current);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [keySig, duration, paused]);

  if (!notifications.length) return null;

  return <aside
    className="achievement-unlocks"
    role="region"
    aria-label="成就解锁"
    aria-live="polite"
    style={{ '--unlock-duration': `${duration}ms` } as CSSProperties}
    onMouseEnter={() => setPaused(true)}
    onMouseLeave={() => setPaused(false)}
  >
    <div className="achievement-unlocks-heading">
      <div className="achievement-unlocks-title">
        <span className="achievement-unlocks-star" aria-hidden="true">★</span>
        <h2>成就解锁{notifications.length > 1 ? ` · ${notifications.length} 项` : ''}</h2>
      </div>
      <button
        type="button"
        className="achievement-unlocks-close"
        aria-label="关闭成就提示"
        onClick={() => onAcknowledge(ids)}
      >
        ×
      </button>
    </div>
    <div className="achievement-unlocks-list">
      {notifications.map(({ achievement, level, id }) => {
        const title = achievement.levels.length > 1 ? `${achievement.title} · ${level.title}` : achievement.title;
        return <section className="achievement-unlock" key={id}>
          <span className="achievement-unlock-icon" aria-hidden="true"><PixelArt kind="trophy" /></span>
          <div className="achievement-unlock-body">
            <strong>{title}</strong>
            <span className="achievement-reward">奖励：{level.rewardText} · 已到账</span>
          </div>
        </section>;
      })}
    </div>
    <div key={keySig} className={`achievement-unlocks-timer ${paused ? 'is-paused' : ''}`} aria-hidden="true" />
  </aside>;
}
