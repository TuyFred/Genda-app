import { io } from 'socket.io-client';
import { Platform } from 'react-native';
import { SOCKET_URL } from '../constants/theme';

let socket = null;
let pageListenersBound = false;
let resetTimer = null;
let lastResetAt = 0;
let failStreak = 0;
let pausedUntil = 0;
/** Synced from AuthContext / persistToken — never read AsyncStorage in the handshake. */
let cachedAuthToken = '';
/** Bumped on every new connection so screens can re-bind listeners. */
let socketGeneration = 0;
const generationListeners = new Set();

export function getSocketGeneration() {
  return socketGeneration;
}

export function onSocketGeneration(fn) {
  generationListeners.add(fn);
  return () => generationListeners.delete(fn);
}

function bumpGeneration() {
  socketGeneration += 1;
  generationListeners.forEach((fn) => {
    try {
      fn(socketGeneration);
    } catch {
      /* ignore */
    }
  });
}

/**
 * Keep Engine.IO auth synchronous. AsyncStorage in auth:(cb)=>… delays the CONNECT
 * packet; on cPanel multi-worker that POST often hits another process → 400.
 */
export function setSocketAuthToken(token) {
  const next = token ? String(token) : '';
  if (next === cachedAuthToken) return;
  cachedAuthToken = next;
  failStreak = 0;
  pausedUntil = 0;
  if (socket) {
    disconnectSocket({ wipeListeners: true });
  }
}

function bindPageLifecycle() {
  if (pageListenersBound || Platform.OS !== 'web' || typeof window === 'undefined') return;
  pageListenersBound = true;

  const revive = () => {
    if (!cachedAuthToken) return;
    if (Date.now() < pausedUntil) return;
    if (!socket) {
      getSocket();
      return;
    }
    if (socket.connected) return;
    try {
      socket.connect();
    } catch {
      softResetSocket('pageshow');
    }
  };

  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted) softResetSocket('bfcache');
    else revive();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') revive();
  });
}

/** Rare recreate — long debounce so we never storm the server with new sids. */
export function softResetSocket(reason = 'reset') {
  const now = Date.now();
  // Back off hard when cPanel workers return 404 / timeouts
  const minGap = failStreak >= 3 ? 20000 : 10000;
  if (now - lastResetAt < minGap) return;
  lastResetAt = now;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
  disconnectSocket({ wipeListeners: false });
  const delay = failStreak >= 3 ? 5000 : 1500;
  resetTimer = setTimeout(() => {
    resetTimer = null;
    if (cachedAuthToken && Date.now() >= pausedUntil) getSocket();
  }, delay);
  if (typeof console !== 'undefined' && console.debug) {
    console.debug('[socket] soft reset', reason, 'fails', failStreak);
  }
}

/** @deprecated use softResetSocket */
export function hardResetSocket(reason = 'reset') {
  softResetSocket(reason);
}

function noteSocketFailure(err) {
  failStreak += 1;
  const msg = String(err?.message || err || '');
  // Pause reconnects when the host is timing out or returning dead sessions
  if (
    failStreak >= 4 ||
    /timeout|404|Session ID unknown|Invalid session|xhr poll error|Network Error/i.test(msg)
  ) {
    pausedUntil = Date.now() + Math.min(60000, 8000 * failStreak);
  }
}

function attachTransportGuards(s) {
  const manager = s.io;
  if (!manager || manager.__gendaGuards) return;
  manager.__gendaGuards = true;

  s.on('connect', () => {
    failStreak = 0;
    pausedUntil = 0;
  });

  s.on('connect_error', (err) => {
    noteSocketFailure(err);
    const msg = String(err?.message || err || '');
    if (/Session ID unknown|Invalid session|xhr poll error|404/i.test(msg)) {
      softResetSocket('session-dead');
    }
  });
}

export function getSocket() {
  bindPageLifecycle();
  if (Date.now() < pausedUntil) {
    // Return a disconnected stub-like existing socket or create one without auto-connect spam
    if (socket) return socket;
  }
  if (!socket) {
    socket = io(SOCKET_URL, {
      path: '/socket.io',
      transports: ['polling'],
      upgrade: false,
      forceNew: false,
      rememberUpgrade: false,
      autoConnect: !!cachedAuthToken && Date.now() >= pausedUntil,
      reconnection: true,
      reconnectionAttempts: 4,
      reconnectionDelay: 2500,
      reconnectionDelayMax: 30000,
      timeout: 12000,
      withCredentials: false,
      auth: (cb) => {
        cb({ token: cachedAuthToken || '' });
      },
      query: cachedAuthToken ? { token: cachedAuthToken } : {},
    });
    attachTransportGuards(socket);
    bumpGeneration();
  } else if (!socket.connected && cachedAuthToken && Date.now() >= pausedUntil) {
    try {
      if (socket.io?.opts) {
        socket.io.opts.auth = { token: cachedAuthToken };
        socket.io.opts.query = { token: cachedAuthToken };
      }
      socket.connect();
    } catch {
      softResetSocket('connect-throw');
    }
  }
  return socket;
}

export function disconnectSocket({ wipeListeners = true } = {}) {
  if (socket) {
    try {
      if (wipeListeners) {
        socket.removeAllListeners();
        socket.io?.removeAllListeners?.();
        if (socket.io) socket.io.__gendaGuards = false;
      }
      socket.disconnect();
    } catch {
      /* ignore */
    }
    socket = null;
  }
}
