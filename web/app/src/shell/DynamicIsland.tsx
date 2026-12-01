import { useEffect, useRef, useState } from 'react';
import { ChevronUp, Maximize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { artworkAtPixels } from '@/lib/artwork';
import { getPlayhead, usePlayer } from '@/state/player';
import { useAppTheme } from '@/state/theme';
import { useUi } from '@/state/ui';

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function DynamicIsland() {
  const enabled = useAppTheme((s) => s.dynamicIsland);
  const nowPlaying = usePlayer((s) => s.nowPlaying);
  const status = usePlayer((s) => s.status);
  const hasNext = usePlayer((s) => s.index + 1 < s.queue.length || s.repeat !== 'off' || (s.autoplay && s.index >= 0));
  const fullScreen = useUi((s) => s.fullScreen);
  const setFullScreen = useUi((s) => s.setFullScreen);
  const { togglePlay, next, previous, seek } = usePlayer.getState();

  const [expanded, setExpanded] = useState(false);
  const [positionSec, setPositionSec] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const isPlaying = status === 'playing' || status === 'buffering';
  const duration = nowPlaying?.durationSec ?? 0;

  useEffect(() => {
    if (!enabled || !nowPlaying) return;
    const tick = () => {
      const head = getPlayhead();
      if (head) setPositionSec(head.sec);
    };
    tick();
    const id = setInterval(tick, 350);
    return () => clearInterval(id);
  }, [enabled, nowPlaying, status]);

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [expanded]);

  if (!enabled || !nowPlaying || fullScreen) return null;

  const progress = duration > 0 ? Math.min(100, Math.max(0, (positionSec / duration) * 100)) : 0;
  const art = nowPlaying.artworkUrl ? artworkAtPixels(nowPlaying.artworkUrl, 120) : null;

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute top-3 right-0 left-(--web-navigation-width) z-(--z-web-chrome) flex justify-center px-4 max-sm:left-0"
    >
      {!expanded ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => setExpanded(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setExpanded(true);
            }
          }}
          className="pointer-events-auto flex h-10 max-w-[310px] cursor-pointer items-center gap-2.5 rounded-pill border border-white/15 bg-black/85 pr-3 pl-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl transition-all duration-200 hover:scale-[1.02] hover:border-white/25"
        >
          {art ? (
            <img src={art} alt="" className="size-7 flex-none rounded-full object-cover" />
          ) : (
            <img src="/resso-logo.png" alt="" className="size-7 flex-none rounded-full object-cover" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate type-[600_12px/14px] text-white">{nowPlaying.title}</p>
            <p className="truncate type-[400_10px/12px] text-white/60">{nowPlaying.artist}</p>
          </div>
          <div className="flex h-4 items-center gap-[2px] px-1" aria-hidden="true">
            {[0.6, 1, 0.75, 0.9].map((scale, idx) => (
              <span
                key={idx}
                className={`w-[2.5px] rounded-full bg-key transition-all duration-300 ${isPlaying ? 'animate-pulse' : 'opacity-40'}`}
                style={{
                  height: isPlaying ? `${Math.round(scale * 13)}px` : '4px',
                  animationDelay: `${idx * 140}ms`,
                }}
              />
            ))}
          </div>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={(e) => {
              e.stopPropagation();
              togglePlay();
            }}
            className="grid size-7 flex-none place-items-center rounded-full bg-white/12 text-white hover:bg-white/22"
          >
            {isPlaying ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
          </button>
        </div>
      ) : (
        <div className="pointer-events-auto w-[340px] rounded-[24px] border border-white/15 bg-black/92 p-4 text-white shadow-[0_16px_44px_rgba(0,0,0,0.6)] backdrop-blur-2xl animate-[zoom_0.16s_ease-out]">
          <div className="flex items-center gap-3">
            {art ? (
              <img src={art} alt="" className="size-13 flex-none rounded-[12px] object-cover shadow-md" />
            ) : (
              <img src="/resso-logo.png" alt="" className="size-13 flex-none rounded-[12px] object-cover shadow-md" />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate type-[600_14px/18px] text-white">{nowPlaying.title}</p>
              <p className="truncate type-[400_12px/16px] text-white/65">{nowPlaying.artist}</p>
            </div>
            <button
              type="button"
              aria-label="Open full-screen player"
              title="Full screen player"
              onClick={() => {
                setExpanded(false);
                setFullScreen(true);
              }}
              className="grid size-8 flex-none place-items-center rounded-full bg-white/10 text-white/85 hover:bg-white/20"
            >
              <Maximize2 size={14} />
            </button>
            <button
              type="button"
              aria-label="Collapse Dynamic Island"
              onClick={() => setExpanded(false)}
              className="grid size-8 flex-none place-items-center rounded-full bg-white/10 text-white/85 hover:bg-white/20"
            >
              <ChevronUp size={16} />
            </button>
          </div>

          <div className="mt-3">
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.5}
              value={Math.min(positionSec, duration || 1)}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Seek"
              className="h-1 w-full cursor-pointer appearance-none rounded-full bg-white/20 accent-key"
              style={{
                background: `linear-gradient(to right, var(--keyColor) ${progress}%, rgba(255,255,255,0.2) ${progress}%)`,
              }}
            />
            <div className="mt-1 flex justify-between type-[500_10px/12px] text-white/55 tabular-nums">
              <span>{formatSec(positionSec)}</span>
              <span>{formatSec(duration)}</span>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-center gap-5">
            <button
              type="button"
              aria-label="Previous"
              onClick={previous}
              className="grid size-9 place-items-center rounded-full text-white/85 hover:bg-white/12 hover:text-white"
            >
              <SkipBack size={18} fill="currentColor" />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={togglePlay}
              className="grid size-11 place-items-center rounded-full bg-key text-white shadow-md transition-transform hover:scale-105"
            >
              {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ms-0.5" />}
            </button>
            <button
              type="button"
              aria-label="Next"
              disabled={!hasNext}
              onClick={next}
              className="grid size-9 place-items-center rounded-full text-white/85 hover:bg-white/12 hover:text-white disabled:opacity-40"
            >
              <SkipForward size={18} fill="currentColor" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
