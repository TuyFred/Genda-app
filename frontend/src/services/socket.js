import { io } from 'socket.io-client';
import { Platform } from 'react-native';
import { SOCKET_URL } from '../constants/theme';

let socket = null;
let pageListenersBound = false;
let resetTimer = null;
let lastResetAt = 0;
let failStreak = 0;
let pausedUntil = 0;
/** After a dead sid (400), next connect must not reuse the Manager. */
let forceNewNext = false;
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
  forceNewNext = true;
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

function isDeadSessionError(err) {
  const msg = String(err?.message || err || '');
  const desc = String(err?.description || err?.context || err?.data || '');
  const type = String(err?.type || '');
  const blob = `${msg} ${desc} ${type}`;
  return /400|Session ID unknown|Invalid session|xhr poll error|transport error|404|Forbidden/i.test(
    blob
  );
}

/** Rare recreate — long debounce so we never storm the server with new sids. */
export function softResetSocket(reason = 'reset') {
  const now = Date.now();
  // Back off hard when cPanel workers return 400 / dead sessions
  const minGap = failStreak >= 3 ? 45000 : failStreak >= 1 ? 20000 : 12000;
  if (now - lastResetAt < minGap) return;
  lastResetAt = now;
  if (resetTimer) {
    clearTimeout(resetTimer);
    resetTimer = null;
  }
  forceNewNext = true;
  disconnectSocket({ wipeListeners: false });
  // After repeated 400s, stop auto-retry for a while (HTTP nearby still works)
  if (failStreak >= 5) {
    pausedUntil = Date.now() + 180000;
    return;
  }
  const delay = failStreak >= 4 ? 25000 : failStreak >= 2 ? 12000 : 5000;
  resetTimer = setTimeout(() => {
    resetTimer = null;
    if (cachedAuthToken && Date.now() >= pausedUntil) getSocket();
  }, delay);
}

/** @deprecated use softResetSocket */
export function hardResetSocket(reason = 'reset') {
  softResetSocket(reason);
}

function noteSocketFailure(err) {
  failStreak += 1;
  const dead = isDeadSessionError(err);
  // Pause reconnects hard when the host returns dead sessions (cPanel multi-worker 400).
  // Nearby / booking still work over HTTPS — socket is best-effort live updates only.
  if (dead || failStreak >= 2) {
    pausedUntil = Date.now() + Math.min(180000, 20000 * Math.max(1, failStreak));
  }
  if (dead) forceNewNext = true;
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
    if (isDeadSessionError(err)) {
      // Stop Manager auto-reconnect storm; we schedule a clean forceNew ourselves
      try {
        s.io?.reconnecting && (s.io._reconnecting = false);
        s.disconnect();
      } catch {
        /* ignore */
      }
      softResetSocket('session-dead');
    }
  });

  s.on('disconnect', (reason) => {
    if (/io server disconnect|ping timeout|transport close|transport error/i.test(String(reason))) {
      noteSocketFailure(reason);
      softResetSocket(`disconnect:${reason}`);
    }
  });

  try {
    const engine = manager.engine;
    if (engine && !engine.__gendaEngineGuard) {
      engine.__gendaEngineGuard = true;
      engine.on('error', (err) => {
        noteSocketFailure(err);
        if (isDeadSessionError(err)) softResetSocket('engine-error');
      });
    }
  } catch {
    /* ignore */
  }

  manager.on('error', (err) => {
    noteSocketFailure(err);
    if (isDeadSessionError(err)) softResetSocket('manager-error');
  });
}

export function getSocket() {
  bindPageLifecycle();
  if (Date.now() < pausedUntil) {
    if (socket) return socket;
  }
  if (!socket) {
    const useForceNew = forceNewNext;
    forceNewNext = false;
    socket = io(SOCKET_URL, {
      path: '/socket.io',
      transports: ['polling'],
      upgrade: false,
      forceNew: useForceNew,
      multiplex: !useForceNew,
      rememberUpgrade: false,
      autoConnect: !!cachedAuthToken && Date.now() >= pausedUntil,
      // Manual recovery via softResetSocket — avoids 400 reconnect loops on cPanel
      reconnection: false,
      reconnectionAttempts: 0,
      reconnectionDelay: 8000,
      reconnectionDelayMax: 60000,
      randomizationFactor: 0.4,
      timeout: 14000,
      withCredentials: false,
      auth: (cb) => {
        cb({ token: cachedAuthToken || '' });
      },
      // Auth via handshake packet only — query token made sid/400 noise louder on cPanel
      query: {},
    });
    attachTransportGuards(socket);
    bumpGeneration();
  } else if (!socket.connected && cachedAuthToken && Date.now() >= pausedUntil) {
    try {
      if (socket.io?.opts) {
        socket.io.opts.auth = { token: cachedAuthToken };
        socket.io.opts.query = {};
      }
      socket.auth = { token: cachedAuthToken };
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
        if (socket.io?.engine) socket.io.engine.__gendaEngineGuard = false;
      }
      socket.disconnect();
      // Close underlying Manager so the next getSocket() cannot reuse a dead sid
      try {
        socket.close?.();
      } catch {
        /* ignore */
      }
    } catch {
      /* ignore */
    }
    socket = null;
  }
}
