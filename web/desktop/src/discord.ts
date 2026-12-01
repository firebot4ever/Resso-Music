import * as net from 'net';
import type { DiscordNowPlaying, DiscordPresenceOptions, DiscordState } from './bridgeTypes';
import { getPref, setPref } from './store';

const CLIENT_ID = '1543679166967193620';
const PROJECT_URL = 'https://github.com/firebot4ever/Resso-Music';
const ENABLED_KEY = 'discord.enabled';

enum Opcode {
  HANDSHAKE = 0,
  FRAME = 1,
  CLOSE = 2,
  PING = 3,
  PONG = 4,
}

const ACTIVITY_TYPES = { playing: 0, listening: 2, watching: 3, competing: 5 } as const;

export class DiscordDesktopRpc {
  private socket: net.Socket | null = null;
  private connected = false;
  private connecting = false;
  private currentActivity: Record<string, unknown> | null = null;
  private gateway: DiscordState['gateway'] = 'off';
  private user: DiscordState['user'] = null;
  private onStateChange?: (state: DiscordState) => void;

  setListener(cb: (state: DiscordState) => void) {
    this.onStateChange = cb;
  }

  private emitState() {
    this.onStateChange?.(this.getState());
  }

  isEnabled(): boolean {
    return getPref<boolean>(ENABLED_KEY, true);
  }

  setEnabled(enabled: boolean): DiscordState {
    setPref(ENABLED_KEY, enabled);
    if (!enabled) {
      this.clearActivity();
      this.cleanup();
      this.gateway = 'off';
    } else {
      this.connect();
    }
    const state = this.getState();
    this.emitState();
    return state;
  }

  disconnect(): DiscordState {
    setPref(ENABLED_KEY, false);
    this.currentActivity = null;
    this.cleanup();
    this.gateway = 'off';
    const state = this.getState();
    this.emitState();
    return state;
  }

  getState(): DiscordState {
    const enabled = this.isEnabled();
    return {
      available: true,
      connected: enabled,
      enabled,
      user: this.user,
      gateway: enabled ? this.gateway : 'off',
      problem: null,
    };
  }

  connect() {
    if (!this.isEnabled() || this.socket || this.connecting) return;
    this.connecting = true;
    this.gateway = 'connecting';
    this.tryPipe(0);
  }

  private tryPipe(index: number) {
    if (index >= 10 || !this.isEnabled()) {
      this.connecting = false;
      this.gateway = 'off';
      this.emitState();
      return;
    }

    const pipePath =
      process.platform === 'win32'
        ? `\\\\?\\pipe\\discord-ipc-${index}`
        : `${process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || '/tmp'}/discord-ipc-${index}`;

    const sock = net.connect(pipePath);
    let opened = false;

    sock.once('connect', () => {
      opened = true;
      this.connecting = false;
      this.socket = sock;
      this.connected = true;
      this.gateway = 'ready';
      this.send(Opcode.HANDSHAKE, { v: 1, client_id: CLIENT_ID });
      this.emitState();
      if (this.currentActivity) {
        this.sendFrame(this.currentActivity);
      }
    });

    sock.on('data', (chunk) => {
      try {
        if (chunk.length > 8) {
          const payload = JSON.parse(chunk.subarray(8).toString('utf8'));
          if (payload?.evt === 'READY' && payload?.data?.user) {
            const u = payload.data.user;
            this.user = {
              name: u.global_name || u.username || 'Discord User',
              username: u.username || '',
              avatarUrl: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : null,
            };
            this.emitState();
          }
        }
      } catch {
        // Ignore partial frames
      }
    });

    sock.on('error', () => {
      sock.destroy();
      if (!opened) {
        this.tryPipe(index + 1);
      } else {
        this.cleanup();
      }
    });

    sock.on('close', () => {
      if (opened) {
        this.cleanup();
      }
    });
  }

  private cleanup() {
    this.connected = false;
    this.connecting = false;
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {
        // ignore
      }
      this.socket = null;
    }
    this.gateway = 'off';
  }

  private send(opcode: Opcode, payload: unknown) {
    if (!this.socket || this.socket.destroyed) return;
    const json = JSON.stringify(payload);
    const length = Buffer.byteLength(json);
    const packet = Buffer.alloc(8 + length);
    packet.writeInt32LE(opcode, 0);
    packet.writeInt32LE(length, 4);
    packet.write(json, 8, length, 'utf8');
    try {
      this.socket.write(packet);
    } catch {
      this.cleanup();
    }
  }

  private sendFrame(activity: Record<string, unknown> | null) {
    this.send(Opcode.FRAME, {
      cmd: 'SET_ACTIVITY',
      args: {
        pid: process.pid,
        activity,
      },
      nonce: Date.now().toString(),
    });
  }

  setPresence(track: DiscordNowPlaying | null, options?: DiscordPresenceOptions) {
    if (!this.isEnabled()) return;
    if (!track) {
      this.clearActivity();
      return;
    }

    const rate = track.playbackRate > 0 ? track.playbackRate : 1;
    const startMs = Date.now() - Math.round((track.positionMs || 0) / rate);
    const endMs = track.durationMs ? startMs + Math.round(track.durationMs / rate) : undefined;
    const watchUrl = `https://music.youtube.com/watch?v=${track.videoId}`;

    const buttons: { label: string; url: string }[] = [];
    if (options?.button1Visible) {
      const label = (options.button1Text || 'Listen on Resso')
        .replaceAll('{song_name}', track.title)
        .replaceAll('{artist_name}', track.artist)
        .replaceAll('{album_name}', track.album ?? '')
        .slice(0, 32);
      if (label) buttons.push({ label, url: watchUrl });
    }
    if (options?.button2Visible) {
      const label = (options.button2Text || 'Visit Resso')
        .replaceAll('{song_name}', track.title)
        .replaceAll('{artist_name}', track.artist)
        .replaceAll('{album_name}', track.album ?? '')
        .slice(0, 32);
      if (label) buttons.push({ label, url: PROJECT_URL });
    }

    const activity: Record<string, unknown> = {
      type: options ? (ACTIVITY_TYPES[options.activityType] ?? 2) : 2,
      details: (rate !== 1 ? `${track.title} [${rate.toFixed(2)}x]` : track.title).slice(0, 128),
      state: (track.artist || 'Resso Music').slice(0, 128),
      timestamps: {
        start: Math.floor(startMs / 1000),
        ...(endMs ? { end: Math.floor(endMs / 1000) } : {}),
      },
      assets: {
        large_image: track.artworkUrl || 'resso_logo',
        large_text: (track.album || track.title).slice(0, 128),
      },
      ...(buttons.length ? { buttons } : {}),
    };

    this.currentActivity = activity;
    if (!this.connected) {
      this.connect();
      return;
    }
    this.sendFrame(activity);
  }

  setActivity(activity: Record<string, unknown> | null) {
    this.currentActivity = activity;
    if (!this.connected) {
      this.connect();
      return;
    }
    this.sendFrame(activity);
  }

  clearActivity() {
    this.currentActivity = null;
    if (this.connected) {
      this.sendFrame(null);
    }
  }
}

export const discordRpc = new DiscordDesktopRpc();
