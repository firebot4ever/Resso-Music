import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, session, shell, Tray } from 'electron';
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { discordRpc } from './discord';
import {
  invalidateSpotifySession,
  isSpotifySessionCookie,
  setSpotifyConnected,
  spotifyAuthState,
  spotifyCanvas,
  spotifyPlaylistInfo,
  spotifyPlaylists,
  spotifySearchTracks,
  spotifyTracks,
} from './spotifyDesktop';
import {
  CHROME_UA,
  invalidateYtAccounts,
  isYtSessionCookie,
  selectYtChannel,
  setYtConnected,
  ytAuthState,
  ytFetch,
} from './ytDesktopAuth';

let mainWindow: BrowserWindow | null = null;
let authWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let localServer: http.Server | null = null;
let localPort = 24859;

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.music.resso.desktop');
    }

    session.defaultSession.setUserAgent(CHROME_UA);
    setupWebRequestRules();
    setupCookieWatcher();

    try {
      await startLocalServer();
    } catch (err) {
      console.error('Failed to start local static server:', err);
    }

    createMainWindow();
    setupTray();
    setupMediaShortcuts();
    setupIpc();

    discordRpc.setListener((state) => {
      broadcastEvent({ event: 'discord.state', data: state });
    });
    discordRpc.connect();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });
}

function broadcastEvent(payload: unknown) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('bridge:event', payload);
  }
}

function getAppDistPath(): string {
  return path.join(__dirname, '../app-dist');
}

function getIconPath(preferIco = false): string {
  if (preferIco) {
    const ico = path.join(__dirname, '../assets/icon.ico');
    if (fs.existsSync(ico)) return ico;
  }
  return path.join(__dirname, '../assets/icon.png');
}

function setupWebRequestRules() {
  const filter = {
    urls: [
      'https://music.youtube.com/*',
      'https://www.youtube.com/*',
      'https://*.googlevideo.com/*',
      'https://amp-api.music.apple.com/*',
      'https://*.musixmatch.com/*',
    ],
  };

  session.defaultSession.webRequest.onBeforeSendHeaders(filter, (details, callback) => {
    // Do not rewrite headers for the in-app Google/Spotify login popup window
    if (authWindow && !authWindow.isDestroyed() && details.webContentsId === authWindow.webContents.id) {
      callback({ requestHeaders: details.requestHeaders });
      return;
    }

    const headers = { ...details.requestHeaders };
    const url = details.url;

    if (url.includes('music.youtube.com/youtubei/')) {
      headers['Origin'] = 'https://music.youtube.com';
      headers['Referer'] = 'https://music.youtube.com/';
      headers['X-Origin'] = 'https://music.youtube.com';
    } else if (url.includes('www.youtube.com/youtubei/')) {
      headers['Origin'] = 'https://www.youtube.com';
      headers['Referer'] = 'https://www.youtube.com/';
      headers['X-Origin'] = 'https://www.youtube.com';
    } else if (url.includes('googlevideo.com/')) {
      if (url.includes('c=VISIONOS')) {
        delete headers['Origin'];
        delete headers['origin'];
        delete headers['Referer'];
        delete headers['referer'];
      } else {
        headers['Origin'] = 'https://www.youtube.com';
        headers['Referer'] = 'https://www.youtube.com/';
      }
    } else if (url.includes('amp-api.music.apple.com/')) {
      headers['Origin'] = 'https://music.apple.com';
      headers['Referer'] = 'https://music.apple.com/';
    } else if (url.includes('musixmatch.com/')) {
      headers['Cookie'] = headers['Cookie'] ? `${headers['Cookie']}; mxm_bab=AB` : 'mxm_bab=AB';
    }

    callback({ requestHeaders: headers });
  });

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    if (details.url.startsWith('http://127.0.0.1')) {
      callback({ responseHeaders: details.responseHeaders });
      return;
    }
    const responseHeaders = { ...(details.responseHeaders ?? {}) };
    if (!responseHeaders['access-control-allow-origin'] && !responseHeaders['Access-Control-Allow-Origin']) {
      responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    }
    if (!responseHeaders['access-control-expose-headers'] && !responseHeaders['Access-Control-Expose-Headers']) {
      responseHeaders['Access-Control-Expose-Headers'] = ['*'];
    }
    callback({ responseHeaders });
  });
}

function setupCookieWatcher() {
  let ytTimer: ReturnType<typeof setTimeout> | undefined;
  let spTimer: ReturnType<typeof setTimeout> | undefined;

  session.defaultSession.cookies.on('changed', (_event, cookie) => {
    if (isYtSessionCookie({ name: cookie.name, domain: cookie.domain || '' })) {
      invalidateYtAccounts();
      clearTimeout(ytTimer);
      ytTimer = setTimeout(async () => {
        try {
          const state = await ytAuthState(true);
          broadcastEvent({ event: 'yt.authState', data: state });
        } catch {
          // ignore
        }
      }, 600);
    }
    if (isSpotifySessionCookie({ name: cookie.name, domain: cookie.domain || '' })) {
      invalidateSpotifySession();
      clearTimeout(spTimer);
      spTimer = setTimeout(async () => {
        try {
          const state = await spotifyAuthState();
          broadcastEvent({ event: 'spotify.authState', data: state });
        } catch {
          // ignore
        }
      }, 400);
    }
  });
}

function openAuthWindow(url: string, kind: 'youtube' | 'spotify') {
  if (authWindow && !authWindow.isDestroyed()) {
    authWindow.loadURL(url);
    authWindow.focus();
    return;
  }

  authWindow = new BrowserWindow({
    title: kind === 'spotify' ? 'Sign in to Spotify' : 'Sign in to YouTube Music',
    width: 520,
    height: 700,
    parent: mainWindow ?? undefined,
    icon: getIconPath(true),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  authWindow.webContents.setUserAgent(CHROME_UA);
  authWindow.loadURL(url);

  const checkDone = async (navUrl: string) => {
    if (kind === 'youtube' && navUrl.startsWith('https://music.youtube.com')) {
      invalidateYtAccounts();
      const state = await ytAuthState(true).catch(() => null);
      if (state) broadcastEvent({ event: 'yt.authState', data: state });
      if (state?.browserSignedIn && authWindow && !authWindow.isDestroyed()) {
        authWindow.close();
      }
    } else if (kind === 'spotify' && navUrl.startsWith('https://open.spotify.com')) {
      invalidateSpotifySession();
      const state = await spotifyAuthState().catch(() => null);
      if (state) broadcastEvent({ event: 'spotify.authState', data: state });
      if (state?.browserSignedIn && authWindow && !authWindow.isDestroyed()) {
        authWindow.close();
      }
    }
  };

  authWindow.webContents.on('did-navigate', (_e, navUrl) => {
    void checkDone(navUrl);
  });

  authWindow.on('closed', () => {
    authWindow = null;
    if (kind === 'youtube') {
      invalidateYtAccounts();
      void ytAuthState(true)
        .then((s) => broadcastEvent({ event: 'yt.authState', data: s }))
        .catch(() => undefined);
    } else {
      invalidateSpotifySession();
      void spotifyAuthState()
        .then((s) => broadcastEvent({ event: 'spotify.authState', data: s }))
        .catch(() => undefined);
    }
  });
}

function startLocalServer(): Promise<number> {
  return new Promise((resolve) => {
    const appDir = getAppDistPath();
    const mimeTypes: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf',
      '.wasm': 'application/wasm',
      '.onnx': 'application/octet-stream',
    };

    localServer = http.createServer((req, res) => {
      try {
        let reqPath = decodeURIComponent(req.url?.split('?')[0] || '/');
        if (reqPath === '/') {
          reqPath = '/index.html';
        }

        const safePath = path.normalize(reqPath).replace(/^(\.\.[\/\\])+/, '').replace(/^[/\\]+/, '');
        let filePath = path.join(appDir, safePath);

        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          if (path.extname(reqPath)) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          filePath = path.join(appDir, 'index.html');
        }

        const ext = path.extname(filePath).toLowerCase();
        const data = fs.readFileSync(filePath);

        res.writeHead(200, {
          'Content-Type': mimeTypes[ext] || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        });
        res.end(data);
      } catch {
        res.writeHead(500);
        res.end('Internal Server Error');
      }
    });

    const tryPort = (port: number) => {
      localServer?.listen(port, '127.0.0.1', () => {
        const addr = localServer?.address();
        if (addr && typeof addr === 'object') {
          localPort = addr.port;
        } else {
          localPort = port;
        }
        resolve(localPort);
      });

      localServer?.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && port !== 0) {
          tryPort(0);
        } else {
          resolve(24859);
        }
      });
    };

    tryPort(localPort);
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    title: 'Resso',
    width: 1240,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    backgroundColor: '#1f1f1f',
    icon: getIconPath(true),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: false,
      webSecurity: false,
    },
  });

  mainWindow.webContents.setUserAgent(CHROME_UA);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://accounts.google.com') || url.startsWith('https://music.youtube.com')) {
      openAuthWindow(url, 'youtube');
    } else if (url.startsWith('https://accounts.spotify.com') || url.startsWith('https://open.spotify.com')) {
      openAuthWindow(url, 'spotify');
    } else if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void mainWindow.loadURL(devUrl);
  } else {
    void mainWindow.loadURL(`http://127.0.0.1:${localPort}/`);
  }

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow?.webContents.toggleDevTools();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

function setupTray() {
  try {
    const pngPath = getIconPath(false);
    const buf = fs.readFileSync(pngPath);
    const trayIcon = nativeImage.createFromBuffer(buf).resize({ width: 32, height: 32 });
    tray = new Tray(trayIcon);
    tray.setToolTip('Resso Music');

    const contextMenu = Menu.buildFromTemplate([
      { label: 'Play / Pause', click: () => mainWindow?.webContents.send('media:toggle') },
      { label: 'Next Track', click: () => mainWindow?.webContents.send('media:next') },
      { label: 'Previous Track', click: () => mainWindow?.webContents.send('media:prev') },
      { type: 'separator' },
      {
        label: 'Show Resso',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      if (mainWindow?.isVisible()) {
        mainWindow.hide();
      } else {
        mainWindow?.show();
        mainWindow?.focus();
      }
    });
  } catch (err) {
    console.error('Failed to initialize tray:', err);
  }
}

function setupMediaShortcuts() {
  try {
    globalShortcut.register('MediaPlayPause', () => {
      mainWindow?.webContents.send('media:toggle');
    });
    globalShortcut.register('MediaNextTrack', () => {
      mainWindow?.webContents.send('media:next');
    });
    globalShortcut.register('MediaPreviousTrack', () => {
      mainWindow?.webContents.send('media:prev');
    });
  } catch (err) {
    console.error('Failed to register global media keys:', err);
  }
}

async function plainHttpFetch(params: any) {
  const url: string = params.url;
  const httpMethod: string = (params.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    ...(params.headers || {}),
  };

  if (url.includes('amp-api.music.apple.com')) {
    headers['Origin'] = headers['Origin'] || 'https://music.apple.com';
    headers['Referer'] = headers['Referer'] || 'https://music.apple.com/';
  } else if (url.includes('musixmatch.com')) {
    headers['Cookie'] = headers['Cookie'] ? `${headers['Cookie']}; mxm_bab=AB` : 'mxm_bab=AB';
  }

  let requestBody: any = params.body;
  if (params.body && params.bodyEncoding === 'base64') {
    requestBody = Buffer.from(params.body, 'base64');
  }

  const res = await fetch(url, {
    method: httpMethod,
    headers,
    body: httpMethod === 'GET' || httpMethod === 'HEAD' ? undefined : requestBody,
    signal: AbortSignal.timeout(15_000),
  });

  const responseHeaders: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    responseHeaders[key.toLowerCase()] = value;
  });

  const contentType = res.headers.get('content-type') || '';
  const textual = /json|text|javascript|xml|html/.test(contentType) || !contentType;

  return {
    status: res.status,
    headers: responseHeaders,
    body: textual ? await res.text() : Buffer.from(await res.arrayBuffer()).toString('base64'),
    bodyEncoding: textual ? 'text' : 'base64',
    url: res.url,
  };
}

function setupIpc() {
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (mainWindow?.isMaximized()) mainWindow.unmaximize();
    else mainWindow?.maximize();
  });
  ipcMain.on('window:close', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('bridge:call', async (_event, method: string, params: any) => {
    switch (method) {
      case 'yt.fetch':
        return ytFetch(params);
      case 'yt.authState':
        return ytAuthState(params?.refresh === true);
      case 'yt.selectChannel': {
        const state = await selectYtChannel(params.channelId);
        broadcastEvent({ event: 'yt.authState', data: state });
        return state;
      }
      case 'yt.setConnected': {
        const state = await setYtConnected(params?.connected === true);
        broadcastEvent({ event: 'yt.authState', data: state });
        return state;
      }

      case 'lyrics.fetch':
      case 'addon.fetch':
      case 'httpRequest':
        return plainHttpFetch(params);
      case 'lyrics.permissions':
        return { granted: params?.origins || [] };
      case 'lyrics.requestPermissions':
        return {};

      case 'spotify.authState':
        if (params?.refresh) invalidateSpotifySession();
        return spotifyAuthState();
      case 'spotify.setConnected': {
        const state = await setSpotifyConnected(params?.connected === true);
        broadcastEvent({ event: 'spotify.authState', data: state });
        return state;
      }
      case 'spotify.signIn':
        openAuthWindow('https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F', 'spotify');
        return {};
      case 'spotify.playlists':
        return spotifyPlaylists(params?.offset ?? 0);
      case 'spotify.tracks':
        return spotifyTracks(params.playlistId, params?.offset ?? 0);
      case 'spotify.playlist':
        return spotifyPlaylistInfo(params.playlistId);
      case 'spotify.searchTracks':
        return spotifySearchTracks(params.query);
      case 'spotify.canvas':
        return { url: await spotifyCanvas(params.trackId) };

      case 'discord.state':
        return discordRpc.getState();
      case 'discord.connect':
        discordRpc.setEnabled(true);
        return {};
      case 'discord.disconnect':
        return discordRpc.disconnect();
      case 'discord.setEnabled':
        return discordRpc.setEnabled(params?.enabled === true);
      case 'discord.presence':
        discordRpc.setPresence(params?.track ?? null, params?.options);
        return {};

      default:
        return { ok: true };
    }
  });
}

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (localServer) {
    try {
      localServer.close();
    } catch {
      // ignore
    }
  }
});
