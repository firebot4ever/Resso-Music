import { ipcRenderer } from 'electron';

// Desktop Bridge handler for Resso Web
window.addEventListener('message', async (event) => {
  const data = event.data;
  if (!data || data.channel !== 'Resso-bridge' || data.direction !== 'to-extension') {
    return;
  }

  const { id, method, params } = data;

  if (method === 'ping') {
    window.postMessage(
      {
        channel: 'Resso-bridge',
        protocol: 1,
        direction: 'to-page',
        id,
        ok: true,
        result: {
          version: '2.2.0',
          protocol: 1,
          browser: 'chromium',
          capabilities: ['yt', 'yt.auth', 'yt.stats', 'addon', 'lyrics', 'spotify', 'discord'],
        },
      },
      '*',
    );
    return;
  }

  try {
    const result = await ipcRenderer.invoke('bridge:call', method, params);
    window.postMessage(
      {
        channel: 'Resso-bridge',
        protocol: 1,
        direction: 'to-page',
        id,
        ok: true,
        result,
      },
      '*',
    );
  } catch (err: any) {
    window.postMessage(
      {
        channel: 'Resso-bridge',
        protocol: 1,
        direction: 'to-page',
        id,
        ok: false,
        error: {
          code: err?.code || 'internal',
          message: err?.message || 'Bridge call failed',
        },
      },
      '*',
    );
  }
});

// Forward push events (yt.authState, spotify.authState, discord.state) from main process
ipcRenderer.on('bridge:event', (_event, payload) => {
  window.postMessage(
    {
      channel: 'Resso-bridge',
      direction: 'event',
      payload,
    },
    '*',
  );
});

// Handle media controls from main process (tray menu & global keyboard shortcuts)
ipcRenderer.on('media:toggle', () => {
  const playBtn = document.querySelector('button[aria-label="Play"], button[aria-label="Pause"]') as HTMLButtonElement | null;
  if (playBtn && !playBtn.disabled) {
    playBtn.click();
  } else {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
  }
});

ipcRenderer.on('media:next', () => {
  const nextBtn = document.querySelector('button[aria-label="Next"]') as HTMLButtonElement | null;
  if (nextBtn && !nextBtn.disabled) {
    nextBtn.click();
  } else {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true }));
  }
});

ipcRenderer.on('media:prev', () => {
  const prevBtn = document.querySelector('button[aria-label="Previous"]') as HTMLButtonElement | null;
  if (prevBtn && !prevBtn.disabled) {
    prevBtn.click();
  } else {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true, bubbles: true }));
  }
});

// Expose Desktop API
(window as any).isRessoDesktop = true;
(window as any).ressoDesktop = {
  minimize: () => ipcRenderer.send('window:minimize'),
  maximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  platform: process.platform,
};
