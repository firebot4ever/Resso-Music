import { Check, ChevronRight, Users } from 'lucide-react';
import { lazy, Suspense, useState, type ComponentType, type ReactNode } from 'react';
import { MdOutlineExtension } from 'react-icons/md';
import { SiApplemusic, SiDiscord, SiSpotify, SiYoutubemusic } from 'react-icons/si';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { Select } from '@/components/Select';
import { useDiscord } from '@/extension/useDiscord';
import { useExtension } from '@/extension/useExtension';
import { useYtAuth } from '@/extension/useYtAuth';
import { useParty } from '@/party/useParty';
import { AUTOMIX_BARS } from '@/playback/automix/choices';
import { useHistorySettings } from '@/playback/historyReporting';
import { CROSSFADE_CHOICES, usePlayer } from '@/state/player';
import { useSleepTimer, type SleepTimerPreset } from '@/state/sleepTimer';
import { ACCENT_PRESETS, useAppTheme, type ThemeMode } from '@/state/theme';
import { AppleMusicIntegration, AppleMusicToggles, CanvasToggle, DiscordIntegration, LyricSourcesAccess, SpotifyIntegration, Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const LyricsSettings = lazy(() => import('@/shell/LyricsSettings').then((m) => ({ default: m.LyricsSettings })));
const YT_SIGN_IN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&continue=https://music.youtube.com/';

/** An integration's coloured glyph, as on the Extension page. */
function Glyph({ Icon, color, ink }: { Icon: ComponentType<{ size?: number }>; color: string; ink?: string }) {
  return (
    <span className={settingsUi.integrationIcon} style={{ backgroundColor: color, ...(ink && { color: ink }) }}>
      <Icon size={15} />
    </span>
  );
}

/** A row that opens a page of its own. */
function LinkRow({ to, icon, title, value }: { to: string; icon?: ReactNode; title: string; value?: string | null }) {
  return (
    <PrefetchLink to={to} className={`${icon ? settingsUi.integration : settingsUi.integrationPlain} ${settingsUi.linkRow}`}>
      {icon}
      <span className={settingsUi.integrationName}>{title}</span>
      <span className={settingsUi.value}>
        {value}
        <ChevronRight size={16} />
      </span>
    </PrefetchLink>
  );
}

function youtubeText(auth: ReturnType<typeof useYtAuth>): string {
  if (auth.state === 'checking') return 'Checking…';
  if (auth.state === 'unavailable') return 'Needs the extension';
  const { browserSignedIn, connected, active } = auth.auth;
  if (!browserSignedIn) return 'Not signed in';
  if (!connected) return 'Disconnected';
  return active ? active.name : 'Signed in';
}

function formatTimer(sec: number): string {
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')} left`;
}

/**
 * Settings (SettingsSheet on the phone): the account and its integrations,
 * Appearance & Theme customizer, Listen Together, playback, sleep timer, and lyrics.
 */
export default function SettingsPage() {
  const isDesktop = typeof window !== 'undefined' && !!(window as { isRessoDesktop?: boolean }).isRessoDesktop;
  const extension = useExtension();
  const yt = useYtAuth();
  const discord = useDiscord();
  const party = useParty();
  const autoplay = usePlayer((s) => s.autoplay);
  const crossfadeSec = usePlayer((s) => s.crossfadeSec);
  const automix = usePlayer((s) => s.automix);
  const automixBars = usePlayer((s) => s.automixBars);
  const showNerdStats = usePlayer((s) => s.showNerdStats);
  const shareHistory = useHistorySettings((s) => s.share);
  const setShareHistory = useHistorySettings((s) => s.setShare);
  const { setAutoplay, setCrossfade, setAutomix, setAutomixBars, setShowNerdStats } = usePlayer.getState();

  const {
    themeMode,
    accentColor,
    dynamicIsland,
    spotifyHome,
    setThemeMode,
    setAccentColor,
    setDynamicIsland,
    setSpotifyHome,
  } = useAppTheme();

  const sleepTimer = useSleepTimer();

  const [lyrics, setLyrics] = useState(false);
  const present = extension.state === 'present';
  const discordText =
    discord.state === 'ready' && discord.discord.connected
      ? discord.discord.enabled
        ? 'On'
        : 'Off'
      : discord.state === 'ready' && discord.discord.available
        ? 'Not connected'
        : null;

  const activePreset = ACCENT_PRESETS.find((p) => p.id === accentColor);
  const sleepValue =
    sleepTimer.mode === 'end_of_track' ? 'End of track' : sleepTimer.mode === 'minutes' ? formatTimer(sleepTimer.remainingSec) : 'Off';

  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Settings" />
      <div className={settingsUi.body}>
        <h2 className={settingsUi.sectionHeader}>Account & Integrations</h2>
        <section className={settingsUi.group}>
          <div className={settingsUi.integration}>
            <Glyph Icon={SiYoutubemusic} color="#ffffff" ink="#ff0033" />
            <span className={settingsUi.integrationName}>YouTube Music</span>
            <span className={settingsUi.value}>
              <span>{youtubeText(yt)}</span>
              {yt.state === 'ready' && !yt.auth.browserSignedIn && (
                <button
                  type="button"
                  className={settingsUi.inlineButton}
                  onClick={() => window.open(YT_SIGN_IN_URL, '_blank', 'noreferrer')}
                >
                  Sign In
                </button>
              )}
            </span>
          </div>
          <div className={settingsUi.integration}>
            <Glyph Icon={SiSpotify} color="#1ed760" />
            <span className={settingsUi.integrationName}>Spotify</span>
            {present ? <SpotifyIntegration /> : <span className={settingsUi.value}>Needs the extension</span>}
          </div>
          {present && discord.state === 'ready' && discord.discord.available && (
            <LinkRow to="/settings/discord" icon={<Glyph Icon={SiDiscord} color="#5865f2" />} title="Discord" value={discordText} />
          )}
          {!isDesktop && (
            <LinkRow
              to="/extension"
              icon={<Glyph Icon={MdOutlineExtension} color="#636366" />}
              title="Resso Extension"
              value={present ? `v${extension.extension.info.version}` : 'Not installed'}
            />
          )}
        </section>
        <section className={`${settingsUi.group} mt-3 empty:hidden`}>
          <Toggle
            label="Share Listening Activity to YouTube"
            detail={
              present && !extension.extension.info.capabilities.includes('yt.stats')
                ? 'Update the Resso extension to share: this version can’t send plays to YouTube.'
                : 'Songs you play here go to your YouTube Music history and shape its recommendations.'
            }
            checked={shareHistory}
            onChange={setShareHistory}
          />
          <CanvasToggle />
        </section>

        <h2 className={settingsUi.sectionHeader}>Appearance & Theme</h2>
        <section className={settingsUi.group}>
          <label className={settingsUi.controlRow}>
            <span>Theme</span>
            <Select<ThemeMode>
              label="Theme"
              value={themeMode}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'amoled', label: 'AMOLED Black' },
                { value: 'light', label: 'Light' },
              ]}
              onChange={setThemeMode}
            />
          </label>
          <div className="px-4 py-3 hairline-[16px]">
            <div className="mb-2.5 flex items-center justify-between">
              <span className="type-title-3 text-primary">App Theme Color</span>
              <span className="type-body-reduced text-secondary">{activePreset?.label ?? 'Default'}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const selected = preset.id === accentColor;
                const bgStyle =
                  preset.id === 'dynamic'
                    ? 'conic-gradient(from 0deg, #0A84FF, #A855F7, #FF2D55, #FF9500, #1DB954, #0A84FF)'
                    : preset.hex ?? '#FA233B';
                return (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.label}
                    aria-label={preset.label}
                    aria-pressed={selected}
                    onClick={() => setAccentColor(preset.id)}
                    className={`grid size-8 place-items-center rounded-full transition-transform hover:scale-110 ${
                      selected ? 'ring-2 ring-white ring-offset-2 ring-offset-page' : 'border border-white/25'
                    }`}
                    style={{ background: bgStyle }}
                  >
                    {selected && (
                      <Check
                        size={15}
                        strokeWidth={3}
                        className={preset.id === 'yellow' ? 'text-black' : 'text-white'}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <Toggle
            label="Floating Dynamic Island"
            detail="Show the compact live playback capsule at the top of the window."
            checked={dynamicIsland}
            onChange={setDynamicIsland}
          />
          <label className={settingsUi.controlRow}>
            <div className={settingsUi.rowText}>
              <span>Spotify Home Screen</span>
              <span className={settingsUi.rowDetail}>Transform Home into Spotify layout when logged in with Spotify.</span>
            </div>
            <Select<'auto' | 'always' | 'off'>
              label="Spotify Home Screen"
              value={spotifyHome}
              options={[
                { value: 'auto', label: 'Auto (Spotify only)' },
                { value: 'always', label: 'Always' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={setSpotifyHome}
            />
          </label>
        </section>

        <h2 className={settingsUi.sectionHeader}>Apple Music</h2>
        <section className={settingsUi.group}>
          <div className={settingsUi.integration}>
            <Glyph Icon={SiApplemusic} color="#fa2d48" />
            <span className={settingsUi.integrationName}>Extension Access</span>
            {present ? <AppleMusicIntegration /> : <span className={settingsUi.value}>Needs the extension</span>}
          </div>
          <AppleMusicToggles />
        </section>
        <p className={settingsUi.footer}>From Apple Music’s public pages. No Apple Music account or sign-in needed.</p>

        <h2 className={settingsUi.sectionHeader}>Listen Together</h2>
        <section className={settingsUi.group}>
          <LinkRow
            to="/settings/listen-together"
            icon={<Glyph Icon={Users} color="#fa2d48" />}
            title="Listen Together"
            value={party.code ? `In party ${party.code}` : 'Listen in sync with friends'}
          />
        </section>

        <h2 className={settingsUi.sectionHeader}>Playback</h2>
        <section className={settingsUi.group}>
          <Toggle
            label="AutoPlay"
            detail="When the queue ends, keep playing similar music."
            checked={autoplay}
            onChange={setAutoplay}
          />
          <label className={settingsUi.controlRow}>
            <span>Crossfade</span>
            <Select<number | 'automix'>
              label="Crossfade"
              value={automix ? 'automix' : crossfadeSec}
              options={[
                ...CROSSFADE_CHOICES.map((seconds) => ({ value: seconds, label: seconds === 0 ? 'Off' : `${seconds} seconds` })),
                { value: 'automix', label: 'Automix' },
              ]}
              onChange={(value) => (value === 'automix' ? setAutomix(true) : setCrossfade(value))}
            />
          </label>
          {automix && (
            <label className={settingsUi.controlRow}>
              <span>Blend Length</span>
              <Select
                label="Blend Length"
                value={automixBars}
                options={AUTOMIX_BARS.map((bars) => ({ value: bars, label: `Up to ${bars} bars` }))}
                onChange={setAutomixBars}
              />
            </label>
          )}
          <label className={settingsUi.controlRow}>
            <div className={settingsUi.rowText}>
              <span>Sleep Timer</span>
              {sleepTimer.mode !== 'off' && <span className={settingsUi.rowDetail}>{sleepValue}</span>}
            </div>
            <Select<SleepTimerPreset>
              label="Sleep Timer"
              value={sleepTimer.preset}
              options={[
                { value: 'off', label: 'Off' },
                { value: '15', label: '15 minutes' },
                { value: '30', label: '30 minutes' },
                { value: '45', label: '45 minutes' },
                { value: '60', label: '60 minutes' },
                { value: 'eot', label: 'End of track' },
              ]}
              onChange={(v) => {
                if (v === 'off') sleepTimer.cancel();
                else if (v === 'eot') sleepTimer.startEndOfTrack();
                else sleepTimer.startMinutes(Number(v) as 15 | 30 | 45 | 60);
              }}
            />
          </label>
          <Toggle
            label="Show Stats for Nerds"
            detail="Codec, bitrate and sample rate under the artist in the full-screen player, and what Automix is doing."
            checked={showNerdStats}
            onChange={setShowNerdStats}
          />
        </section>
        {automix && (
          <p className={settingsUi.footer}>
            Automix finds each song’s tempo, key and phrases, then blends on the beat: the next song is time-stretched to match, and
            the bass swaps over halfway. Where it can, it loops a few instrumental bars of each song and ramps the tempo between
            them. Songs it can’t read in time play to the end and crossfade. Based on AutoMix by David Finnegan (AGPL-3.0).
          </p>
        )}

        <h2 className={settingsUi.sectionHeader}>Lyrics</h2>
        <section className={settingsUi.group}>
          <button className={`${settingsUi.integrationPlain} ${settingsUi.linkRow}`} onClick={() => setLyrics(true)}>
            <span className={settingsUi.integrationName}>Lyric Sources</span>
            <span className={settingsUi.value}>
              Order, sources, syllable timing
              <ChevronRight size={16} />
            </span>
          </button>
          {!isDesktop && (
            <div className={settingsUi.integrationPlain}>
              <span className={settingsUi.integrationName}>Lyric Sources Access</span>
              {present ? <LyricSourcesAccess /> : <span className={settingsUi.value}>Needs the extension</span>}
            </div>
          )}
        </section>
      </div>
      {lyrics && (
        <Suspense fallback={null}>
          <LyricsSettings onClose={() => setLyrics(false)} />
        </Suspense>
      )}
    </div>
  );
}
