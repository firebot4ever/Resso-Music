import { create } from 'zustand';
import { usePlayer } from './player';

export type SleepTimerMode = 'off' | 'minutes' | 'end_of_track';
export type SleepTimerPreset = 'off' | '15' | '30' | '45' | '60' | 'eot';

interface SleepTimerState {
  mode: SleepTimerMode;
  preset: SleepTimerPreset;
  endsAt: number | null;
  remainingSec: number;
  startMinutes: (minutes: 15 | 30 | 45 | 60) => void;
  startEndOfTrack: () => void;
  cancel: () => void;
}

let intervalId: ReturnType<typeof setInterval> | null = null;
let trackSub: (() => void) | null = null;
let initialTrackKey: string | null = null;

function clearTimers() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (trackSub) {
    trackSub();
    trackSub = null;
  }
  initialTrackKey = null;
}

export const useSleepTimer = create<SleepTimerState>((set) => ({
  mode: 'off',
  preset: 'off',
  endsAt: null,
  remainingSec: 0,

  startMinutes: (minutes: 15 | 30 | 45 | 60) => {
    clearTimers();
    const endsAt = Date.now() + minutes * 60_000;
    set({ mode: 'minutes', preset: String(minutes) as SleepTimerPreset, endsAt, remainingSec: minutes * 60 });

    intervalId = setInterval(() => {
      const leftMs = endsAt - Date.now();
      if (leftMs <= 0) {
        clearTimers();
        const player = usePlayer.getState();
        if (player.status === 'playing' || player.status === 'buffering') {
          player.togglePlay();
        }
        set({ mode: 'off', preset: 'off', endsAt: null, remainingSec: 0 });
      } else {
        set({ remainingSec: Math.ceil(leftMs / 1000) });
      }
    }, 1000);
  },

  startEndOfTrack: () => {
    clearTimers();
    const current = usePlayer.getState();
    initialTrackKey = `${current.index}:${current.nowPlaying?.videoId ?? ''}`;
    set({ mode: 'end_of_track', preset: 'eot', endsAt: null, remainingSec: 0 });

    trackSub = usePlayer.subscribe((state) => {
      const nextKey = `${state.index}:${state.nowPlaying?.videoId ?? ''}`;
      if (initialTrackKey && nextKey !== initialTrackKey) {
        clearTimers();
        if (state.status === 'playing' || state.status === 'loading' || state.status === 'buffering') {
          state.togglePlay();
        }
        set({ mode: 'off', preset: 'off', endsAt: null, remainingSec: 0 });
      }
    });
  },

  cancel: () => {
    clearTimers();
    set({ mode: 'off', preset: 'off', endsAt: null, remainingSec: 0 });
  },
}));
