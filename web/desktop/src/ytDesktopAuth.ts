import * as crypto from 'crypto';
import { session } from 'electron';
import type { HttpResponse, YtAccount, YtAuthState, YtChannel, YtFetchParams } from './bridgeTypes';
import { getPref, setPref } from './store';

export const MUSIC_ORIGIN = 'https://music.youtube.com';
export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36';

const SIGNING_COOKIES = ['SAPISID', '__Secure-3PAPISID', '__Secure-1PAPISID'];
const SESSION_COOKIES = new Set([...SIGNING_COOKIES, 'SID', '__Secure-1PSID', '__Secure-3PSID']);
const WEB_REMIX_VERSION = '1.20251006.03.00';
const MAX_LOGINS = 10;
const ACCOUNTS_TTL_MS = 10 * 60_000;
const PREFS_KEY = 'yt.prefs';

const ALLOWED_ANON = [/^https:\/\/www\.youtube\.com\/api\/jnn\//];
const ALLOWED_SIGNED = [/^https:\/\/(music|www)\.youtube\.com\/youtubei\/v1\//];
const STATS_RE = /^https:\/\/(s|music|www)\.youtube\.com\/api\/stats\/(playback|watchtime|atr)(\?|$)/;
const IDENTITY_HEADERS = new Set([
  'authorization',
  'cookie',
  'x-goog-authuser',
  'x-goog-pageid',
  'x-origin',
  'origin',
  'referer',
]);

interface YtPrefs {
  connected: boolean;
  selectedChannelId: string | null;
}

interface Identity {
  authUser: string;
  pageId: string | null;
}

interface StoredChannel extends YtChannel {
  authUser: string;
  pageId: string | null;
  selectedOnWeb: boolean;
}

interface StoredAccount extends Omit<YtAccount, 'channels'> {
  channels: StoredChannel[];
}

interface Accounts {
  list: StoredAccount[];
  webIndex: string | null;
}

export class SignedOutError extends Error {
  readonly code = 'unauthenticated' as const;
}

function loadPrefs(): YtPrefs {
  const stored = getPref<Partial<YtPrefs>>(PREFS_KEY, {});
  return {
    connected: stored.connected ?? true,
    selectedChannelId: stored.selectedChannelId ?? null,
  };
}

function savePrefs(change: Partial<YtPrefs>): void {
  setPref(PREFS_KEY, { ...loadPrefs(), ...change });
}

async function cookieHeaderFor(url: string): Promise<string> {
  const cookies = await session.defaultSession.cookies.get({ url }).catch(() => []);
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

async function signingSecret(): Promise<string | null> {
  for (const name of SIGNING_COOKIES) {
    const found = await session.defaultSession.cookies.get({ url: `${MUSIC_ORIGIN}/`, name }).catch(() => []);
    if (found[0]?.value) return found[0].value;
  }
  return null;
}

function sapisidHash(secret: string, origin: string): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const digest = crypto.createHash('sha1').update(`${timestamp} ${secret} ${origin}`).digest('hex');
  return `SAPISIDHASH ${timestamp}_${digest}`;
}

export async function signedFetch(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array | undefined },
  identity: Identity,
  signAs?: string,
): Promise<globalThis.Response> {
  const secret = await signingSecret();
  if (!secret) throw new SignedOutError('The desktop app is not signed in to YouTube.');

  const origin = signAs ?? new URL(url).origin;
  const cookieHeader = await cookieHeaderFor(url);
  const headers: Record<string, string> = {
    ...(init.headers ?? {}),
    Authorization: sapisidHash(secret, origin),
    'X-Goog-AuthUser': identity.authUser,
    'X-Origin': origin,
    Origin: origin,
    Referer: `${origin}/`,
    'User-Agent': CHROME_UA,
  };
  if (cookieHeader) headers.Cookie = cookieHeader;
  if (identity.pageId) headers['X-Goog-PageId'] = identity.pageId;
  else delete headers['X-Goog-PageId'];

  const method = (init.method ?? 'GET').toUpperCase();
  return fetch(url, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : (init.body as BodyInit | undefined),
  });
}

async function musicApi(endpoint: string, identity: Identity): Promise<unknown> {
  const response = await signedFetch(
    `${MUSIC_ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Youtube-Client-Name': '67',
        'X-Youtube-Client-Version': WEB_REMIX_VERSION,
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB_REMIX', clientVersion: WEB_REMIX_VERSION, hl: 'en', gl: 'US' }, user: {} },
      }),
    },
    identity,
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

type Json = Record<string, unknown>;

function renderers(root: unknown, key: string, out: Json[] = []): Json[] {
  if (Array.isArray(root)) {
    for (const item of root) renderers(item, key, out);
  } else if (root && typeof root === 'object') {
    for (const [k, v] of Object.entries(root)) {
      if (k === key && v && typeof v === 'object' && !Array.isArray(v)) out.push(v as Json);
      else renderers(v, key, out);
    }
  }
  return out;
}

function findString(root: unknown, key: string): string | null {
  if (Array.isArray(root)) {
    for (const item of root) {
      const found = findString(item, key);
      if (found) return found;
    }
  } else if (root && typeof root === 'object') {
    for (const [k, v] of Object.entries(root)) {
      if (k === key && typeof v === 'string' && v) return v;
      const found = findString(v, key);
      if (found) return found;
    }
  }
  return null;
}

function textOf(node: unknown): string {
  const n = node as { runs?: { text?: string }[]; simpleText?: string } | undefined;
  if (n?.runs) return n.runs.map((r) => r.text ?? '').join('');
  return n?.simpleText ?? '';
}

function photoOf(item: Json): string | null {
  const thumbnails = (item.accountPhoto as { thumbnails?: { url?: string }[] } | undefined)?.thumbnails;
  return thumbnails?.at(-1)?.url ?? null;
}

function channelId(authUser: string, pageId: string | null): string {
  return `${authUser}:${pageId ?? 'own'}`;
}

function parseChannels(root: unknown, authUser: string): StoredChannel[] {
  const channels: StoredChannel[] = [];
  for (const item of renderers(root, 'accountItem')) {
    const name = textOf(item.accountName);
    if (!name) continue;
    const pageId = findString(item, 'pageId');
    const handle = textOf(item.channelHandle) || textOf(item.accountByline) || null;
    const id = channelId(authUser, pageId);
    if (channels.some((c) => c.id === id)) continue;
    channels.push({
      id,
      name,
      handle,
      avatarUrl: photoOf(item),
      brand: pageId !== null,
      authUser,
      pageId,
      selectedOnWeb: item.isSelected === true,
    });
  }
  return channels;
}

let problem: string | null = null;

function describeEmpty(endpoint: string, body: unknown): string {
  const services =
    (body as { responseContext?: { serviceTrackingParams?: { params?: Json[] }[] } })?.responseContext
      ?.serviceTrackingParams ?? [];
  const loggedIn = services.flatMap((service) => service.params ?? []).find((param) => param.key === 'logged_in')?.value;
  if (loggedIn === '0') return `${endpoint}: YouTube answered as if signed out`;
  const keys = body && typeof body === 'object' ? Object.keys(body).join(', ') : typeof body;
  return `${endpoint}: no account in the answer (${keys})`;
}

async function readLogin(authUser: string): Promise<{ account: StoredAccount | null; why: string | null }> {
  const identity = { authUser, pageId: null };
  let header: Json | undefined;
  try {
    const menu = await musicApi('account/account_menu', identity);
    header = renderers(menu, 'activeAccountHeaderRenderer')[0];
    if (!header) return { account: null, why: describeEmpty('account_menu', menu) };
  } catch (error) {
    return { account: null, why: `account_menu: ${error instanceof Error ? error.message : String(error)}` };
  }

  const name = textOf(header.accountName) || 'YouTube Music';
  const email = textOf(header.email) || null;
  const handle = textOf(header.channelHandle) || null;
  const avatarUrl = photoOf(header);
  let channels: StoredChannel[] = [];
  try {
    channels = parseChannels(await musicApi('account/accounts_list', identity), authUser);
  } catch {
    // Fallback to login's own channel
  }
  if (!channels.length) {
    channels = [
      { id: channelId(authUser, null), name, handle: handle ?? email, avatarUrl, brand: false, authUser, pageId: null, selectedOnWeb: true },
    ];
  }
  return { account: { authUser, name, email, avatarUrl, channels }, why: null };
}

async function webSessionIndex(): Promise<string | null> {
  try {
    const response = await signedFetch(`${MUSIC_ORIGIN}/`, { headers: { Accept: 'text/html' } }, { authUser: '0', pageId: null });
    const html = await response.text();
    return /"SESSION_INDEX":"?(\d+)/.exec(html)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function readAccounts(): Promise<Accounts> {
  problem = null;
  const [results, webIndex] = await Promise.all([
    Promise.all(Array.from({ length: MAX_LOGINS }, (_, i) => readLogin(String(i)))),
    webSessionIndex(),
  ]);
  const list: StoredAccount[] = [];
  const seen = new Set<string>();
  for (const { account } of results) {
    if (!account) continue;
    const key = account.email ?? `${account.name}|${account.channels.map((c) => c.id.split(':')[1]).join(',')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(account);
  }
  if (!list.length) {
    problem = results[Number(webIndex ?? 0)]?.why ?? results[0]?.why ?? 'no signed-in Google account found';
  }
  return { list, webIndex };
}

let cache: (Accounts & { at: number }) | null = null;
let reading: Promise<Accounts> | null = null;

async function getAccounts(refresh: boolean): Promise<Accounts> {
  if (!refresh && cache && Date.now() - cache.at < ACCOUNTS_TTL_MS) return cache;
  reading ??= readAccounts()
    .then((read) => {
      cache = { ...read, at: Date.now() };
      return read;
    })
    .finally(() => (reading = null));
  return reading;
}

export function invalidateYtAccounts(): void {
  cache = null;
}

export function isYtSessionCookie(cookie: { name: string; domain: string }): boolean {
  return SESSION_COOKIES.has(cookie.name) && /(^|\.)youtube\.com$/.test(cookie.domain.replace(/^\./, ''));
}

function chooseChannel({ list, webIndex }: Accounts, selectedId: string | null): StoredChannel | null {
  const all = list.flatMap((a) => a.channels);
  const web = list.find((a) => a.authUser === webIndex) ?? list[0];
  return all.find((c) => c.id === selectedId) ?? web?.channels.find((c) => c.selectedOnWeb) ?? web?.channels[0] ?? null;
}

function publicChannel({ id, name, handle, avatarUrl, brand }: StoredChannel): YtChannel {
  return { id, name, handle, avatarUrl, brand };
}

export async function ytAuthState(refresh = false): Promise<YtAuthState> {
  const prefs = loadPrefs();
  const browserSignedIn = (await signingSecret()) !== null;
  if (!browserSignedIn || !prefs.connected) {
    return { browserSignedIn, connected: prefs.connected, signedIn: false, accounts: [], active: null, problem: null };
  }
  const read = await getAccounts(refresh);
  const active = chooseChannel(read, prefs.selectedChannelId);
  return {
    browserSignedIn,
    connected: true,
    signedIn: active !== null,
    problem: active ? null : problem,
    accounts: read.list.map((a) => ({ ...a, channels: a.channels.map(publicChannel) })),
    active: active && { ...publicChannel(active), authUser: active.authUser },
  };
}

export async function activeYtIdentity(): Promise<Identity | null> {
  const prefs = loadPrefs();
  if (!prefs.connected || (await signingSecret()) === null) return null;
  const active = chooseChannel(await getAccounts(false), prefs.selectedChannelId);
  return active && { authUser: active.authUser, pageId: active.pageId };
}

export async function selectYtChannel(id: string): Promise<YtAuthState> {
  const { list } = await getAccounts(false);
  if (!list.some((a) => a.channels.some((c) => c.id === id))) throw new Error(`No channel ${id}`);
  savePrefs({ selectedChannelId: id });
  return ytAuthState();
}

export async function setYtConnected(connected: boolean): Promise<YtAuthState> {
  savePrefs({ connected });
  return ytAuthState(connected);
}

async function serializeResponse(response: globalThis.Response): Promise<HttpResponse> {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const type = response.headers.get('content-type') ?? '';
  const textual = /json|text|javascript|xml|html/.test(type) || !type;
  return {
    status: response.status,
    headers,
    url: response.url,
    bodyEncoding: textual ? 'text' : 'base64',
    body: textual ? await response.text() : Buffer.from(await response.arrayBuffer()).toString('base64'),
  };
}

export async function ytFetch(request: YtFetchParams): Promise<HttpResponse> {
  const body =
    request.body === undefined
      ? undefined
      : request.bodyEncoding === 'base64'
        ? Buffer.from(request.body, 'base64')
        : request.body;

  if (request.auth) {
    const stats = STATS_RE.test(request.url) && (request.method ?? 'GET').toUpperCase() === 'GET';
    if (!stats && !ALLOWED_SIGNED.some((pattern) => pattern.test(request.url))) {
      throw Object.assign(new Error(`yt.fetch doesn't serve ${request.url}`), { code: 'forbidden' });
    }
    const identity = await activeYtIdentity();
    if (!identity) throw new SignedOutError('Not signed in to YouTube Music.');
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(request.headers ?? {})) {
      if (!IDENTITY_HEADERS.has(key.toLowerCase())) headers[key] = value;
    }
    const response = await signedFetch(
      request.url,
      { method: request.method ?? 'GET', headers, body },
      identity,
      stats ? MUSIC_ORIGIN : undefined,
    );
    return serializeResponse(response);
  }

  if (!ALLOWED_ANON.some((pattern) => pattern.test(request.url))) {
    // Allow fallback for standard fetch if called directly
    const parsedOrigin = new URL(request.url).origin;
    const headers: Record<string, string> = {
      'User-Agent': CHROME_UA,
      Origin: parsedOrigin,
      Referer: `${parsedOrigin}/`,
      ...(request.headers ?? {}),
    };
    const method = (request.method ?? 'GET').toUpperCase();
    const res = await fetch(request.url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : (body as BodyInit | undefined),
    });
    return serializeResponse(res);
  }

  const headers: Record<string, string> = {
    'User-Agent': CHROME_UA,
    Origin: 'https://www.youtube.com',
    Referer: 'https://www.youtube.com/',
    ...(request.headers ?? {}),
  };
  const method = (request.method ?? 'GET').toUpperCase();
  const res = await fetch(request.url, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : (body as BodyInit | undefined),
  });
  return serializeResponse(res);
}
