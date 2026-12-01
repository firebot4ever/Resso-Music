import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { artworkAtPixels } from '@/lib/artwork';

export type ThemeMode = 'dark' | 'amoled' | 'light';

export type AccentColorId =
  | 'default'
  | 'red'
  | 'green'
  | 'purple'
  | 'blue'
  | 'orange'
  | 'pink'
  | 'teal'
  | 'yellow'
  | 'dynamic';

export interface AccentPreset {
  id: AccentColorId;
  label: string;
  hex: string | null;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'default', label: 'Default', hex: null },
  { id: 'red', label: 'Crimson Red', hex: '#FA2D48' },
  { id: 'green', label: 'Spotify Green', hex: '#1DB954' },
  { id: 'purple', label: 'Neon Purple', hex: '#A855F7' },
  { id: 'blue', label: 'Electric Blue', hex: '#0A84FF' },
  { id: 'orange', label: 'Sunset Orange', hex: '#FF9500' },
  { id: 'pink', label: 'Hot Pink', hex: '#FF2D55' },
  { id: 'teal', label: 'Aqua Teal', hex: '#00C7BE' },
  { id: 'yellow', label: 'Amber Gold', hex: '#FFD60A' },
  { id: 'dynamic', label: 'Dynamic', hex: null },
];

interface AppThemeState {
  themeMode: ThemeMode;
  accentColor: AccentColorId;
  dynamicHex: string | null;
  dynamicIsland: boolean;
  spotifyHome: 'auto' | 'always' | 'off';
  setThemeMode: (mode: ThemeMode) => void;
  setAccentColor: (id: AccentColorId) => void;
  setDynamicHex: (hex: string | null) => void;
  setDynamicIsland: (on: boolean) => void;
  setSpotifyHome: (mode: 'auto' | 'always' | 'off') => void;
}

export const useAppTheme = create<AppThemeState>()(
  persist(
    (set) => ({
      themeMode: 'dark',
      accentColor: 'default',
      dynamicHex: null,
      dynamicIsland: true,
      spotifyHome: 'auto',
      setThemeMode: (themeMode) => set({ themeMode }),
      setAccentColor: (accentColor) => set({ accentColor }),
      setDynamicHex: (dynamicHex) => set({ dynamicHex }),
      setDynamicIsland: (dynamicIsland) => set({ dynamicIsland }),
      setSpotifyHome: (spotifyHome) => set({ spotifyHome }),
    }),
    {
      name: 'Resso:theme',
      version: 1,
      partialize: ({ themeMode, accentColor, dynamicIsland, spotifyHome }) => ({
        themeMode,
        accentColor,
        dynamicIsland,
        spotifyHome,
      }),
    },
  ),
);

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function clamp(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function adjustHex([r, g, b]: [number, number, number], delta: number): string {
  return `#${[r + delta, g + delta, b + delta].map((c) => clamp(c).toString(16).padStart(2, '0')).join('')}`;
}

export function applyAppTheme(state: Pick<AppThemeState, 'themeMode' | 'accentColor' | 'dynamicHex'>): void {
  const root = document.documentElement;
  const style = root.style;

  // Apply surface theme mode
  if (state.themeMode === 'light') {
    style.setProperty('color-scheme', 'light');
    style.setProperty('--pageBG', '#ffffff');
    style.setProperty('--pageBG-rgb', '255, 255, 255');
    style.setProperty('--systemPrimary', '#000000e0');
    style.setProperty('--systemSecondary', '#0000008f');
    style.setProperty('--systemTertiary', '#0000007a');
    style.setProperty('--systemQuaternary', '#0000001a');
    style.setProperty('--systemQuinary', '#0000000d');
    style.setProperty('--labelDivider', '#00000026');
    style.setProperty('--glassMaterialBackground', '#f5f5f78c');
    style.setProperty('--glassMaterialInnerStroke', '#000000');
    style.setProperty('--glassMaterialInnerStrokeAlpha', '0.05');
    style.setProperty('--navSidebarSelectedState', '#3c3c431a');
    style.setProperty('--tracklistHoverColor', '#0000000f');
    style.setProperty('--shelfBG', '#0000000d');
    style.setProperty('--opaqueShelfBG', '#f2f2f2');
    style.setProperty('--genericJoeColor', '#ebebeb');
    style.setProperty('--button-pill-color', '#ffffff');
    style.setProperty('--button-pill-background-color', '#000000');
  } else {
    const bg = state.themeMode === 'amoled' ? '#000000' : '#1f1f1f';
    const bgRgb = state.themeMode === 'amoled' ? '0, 0, 0' : '31, 31, 31';
    const glass = state.themeMode === 'amoled' ? '#121214cc' : '#26262899';
    style.setProperty('color-scheme', 'dark');
    style.setProperty('--pageBG', bg);
    style.setProperty('--pageBG-rgb', bgRgb);
    style.setProperty('--systemPrimary', '#ffffffeb');
    style.setProperty('--systemSecondary', '#ffffffa3');
    style.setProperty('--systemTertiary', '#ffffff66');
    style.setProperty('--systemQuaternary', '#ffffff1a');
    style.setProperty('--systemQuinary', '#ffffff0d');
    style.setProperty('--labelDivider', '#ffffff1a');
    style.setProperty('--glassMaterialBackground', glass);
    style.setProperty('--glassMaterialInnerStroke', '#ffffff');
    style.setProperty('--glassMaterialInnerStrokeAlpha', '0.25');
    style.setProperty('--navSidebarSelectedState', '#ffffff0d');
    style.setProperty('--tracklistHoverColor', '#ffffff0f');
    style.setProperty('--shelfBG', '#ffffff0d');
    style.setProperty('--opaqueShelfBG', state.themeMode === 'amoled' ? '#141416' : '#2b2b2b');
    style.setProperty('--genericJoeColor', state.themeMode === 'amoled' ? '#1c1c1e' : '#323232');
    style.setProperty('--button-pill-color', '#000000');
    style.setProperty('--button-pill-background-color', '#ffffff');
  }

  // Apply accent color
  const preset = ACCENT_PRESETS.find((p) => p.id === state.accentColor);
  const chosenHex = state.accentColor === 'dynamic' ? state.dynamicHex : preset?.hex ?? null;

  if (!chosenHex) {
    if (state.themeMode === 'light') {
      style.setProperty('--keyColor', '#d60017');
      style.setProperty('--keyColor-rgb', '214, 0, 23');
      style.setProperty('--keyColor-rollover', '#a20000');
      style.setProperty('--keyColor-pressed', '#bb0000');
      style.setProperty('--keyColorBG', '#d60017');
      style.setProperty('--selectionColor', '#d60017');
    } else {
      style.setProperty('--keyColor', '#fa586a');
      style.setProperty('--keyColor-rgb', '250, 88, 106');
      style.setProperty('--keyColor-rollover', '#ff5f7a');
      style.setProperty('--keyColor-pressed', '#ff4661');
      style.setProperty('--keyColorBG', '#fa233b');
      style.setProperty('--selectionColor', '#c11b2e');
    }
  } else {
    const rgb = parseHexRgb(chosenHex);
    style.setProperty('--keyColor', chosenHex);
    style.setProperty('--keyColor-rgb', rgb.join(', '));
    style.setProperty('--keyColor-rollover', adjustHex(rgb, 18));
    style.setProperty('--keyColor-pressed', adjustHex(rgb, -18));
    style.setProperty('--keyColorBG', chosenHex);
    style.setProperty('--selectionColor', adjustHex(rgb, -28));
  }
}

export async function extractVibrantAccent(artworkUrl: string): Promise<string | null> {
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.referrerPolicy = 'no-referrer';
    image.decoding = 'async';
    image.src = artworkAtPixels(artworkUrl, 60);
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 12;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, 12, 12);
    const { data } = ctx.getImageData(0, 0, 12, 12);

    let bestHex: string | null = null;
    let bestScore = -1;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const score = sat * 2 + (lum > 0.25 && lum < 0.85 ? 1 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestHex = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
      }
    }
    return bestHex;
  } catch {
    return null;
  }
}
