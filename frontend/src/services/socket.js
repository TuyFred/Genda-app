import { io } from 'socket.io-client';
import { Platform } from 'react-native';
import { SOCKET_URL } from '../constants/theme';

let socket = null;
let pageListenersBound = false;
let resetTimer = null;
let lastResetAt = 0;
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
  if (socket) {
    disconnectSocket({ wipeListeners: true });
  }
}

function bindPageLifecycle() {
  if (pageListenersBound || Platform.OS !== 'web' || typeof window === 'undefined') return;
  pageListenersBound = true;

  const revive = () => {
    if (!cachedAuthToken) return;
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
  if (now - lastResetAt < 8000) return;
  lastResetAt = now;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
  // Soft reset must NOT wipe app listeners — only drop the dead Engine.IO session
  disconnectSocket({ wipeListeners: false });
  resetTimer = setTimeout(() => {
    resetTimer = null;
    if (cachedAuthToken) getSocket();
  }, 1200);
  if (typeof console !== 'undefined' && console.debug) {
    console.debug('[socket] soft reset', reason);
  }
}

/** @deprecated use softResetSocket */
export function hardResetSocket(reason = 'reset') {
  softResetSocket(reason);
}

function attachTransportGuards(s) {
  const manager = s.io;
  if (!manager || manager.__gendaGuards) return;
  manager.__gendaGuards = true;

  s.on('connect_error', (err) => {
    const msg = String(err?.message || err || '');
    if (/Session ID unknown|Invalid session|xhr poll error/i.test(msg)) {
      softResetSocket('session-dead');
    }
  });
}

export function getSocket() {
  bindPageLifecycle();
  if (!socket) {
    socket = io(SOCKET_URL, {
      path: '/socket.io',
      transports: ['polling'],
      upgrade: false,
      forceNew: false,
      rememberUpgrade: false,
      autoConnect: !!cachedAuthToken,
      reconnection: true,
      reconnectionAttempts: 8,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 15000,
      timeout: 20000,
      withCredentials: false,
      // Sync callback only (no AsyncStorage). Keeps token fresh without delaying CONNECT.
      auth: (cb) => {
        cb({ token: cachedAuthToken || '' });
      },
      query: cachedAuthToken ? { token: cachedAuthToken } : {},
    });
    attachTransportGuards(socket);
    bumpGeneration();
  } else if (!socket.connected && cachedAuthToken) {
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
