// Accès à Firebase Realtime Database + Firebase Auth via l'API REST officielle.
// Aucune dépendance : `fetch` natif de Node.js (>=18). Aucun secret n'est stocké ici.
//
// Modèle de données identique au projet web ShyNet :
//   messages/<pushKey> = {
//     text: string, id: string(n°4 chiffres)|"SYSTEM", color: "#RRGGBB",
//     timestamp: number (ms, horodatage serveur via {".sv":"timestamp"}),
//     type: "normal"|"action"|"broadcast", special: string,
//     isAdmin: boolean, parentId?: pushKey
//   }

export const SERVER_TIMESTAMP = { '.sv': 'timestamp' };

export function getDatabaseUrl() {
  return (process.env.SHYNET_FIREBASE_DATABASE_URL
    || 'https://shynet-project-default-rtdb.firebaseio.com').replace(/\/+$/, '');
}

export function getApiKey() {
  return process.env.SHYNET_FIREBASE_API_KEY || '';
}

function buildUrl(path, { query = {}, auth } = {}) {
  const base = getDatabaseUrl();
  const clean = String(path).replace(/^\/+/, '');
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    params.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  if (auth) params.set('auth', auth);
  const qs = params.toString();
  return `${base}/${clean}.json${qs ? `?${qs}` : ''}`;
}

async function request(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers || {}) },
  });
  const bodyText = await res.text();
  let body = null;
  if (bodyText) {
    try { body = JSON.parse(bodyText); } catch { body = bodyText; }
  }
  if (!res.ok) {
    const msg = (body && (body.error || body.message)) || bodyText || res.statusText;
    const err = new Error(`Firebase ${res.status} : ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

/** GET sur un chemin de la base. */
export async function rtdbGet(path, { query = {}, auth } = {}) {
  return request(buildUrl(path, { query, auth }), { method: 'GET' });
}

/** POST (push) d'un objet ; renvoie { name: pushKey }. */
export async function rtdbPush(path, data, { auth } = {}) {
  return request(buildUrl(path, { auth }), { method: 'POST', body: JSON.stringify(data) });
}

/** DELETE d'un chemin. */
export async function rtdbDelete(path, { auth } = {}) {
  return request(buildUrl(path, { auth }), { method: 'DELETE' });
}

/** Connexion email/mot de passe (identique à firebase.auth().signInWithEmailAndPassword). */
export async function signInWithPassword(email, password, apiKey = getApiKey()) {
  if (!apiKey) {
    throw new Error(
      "Clé API Firebase manquante. Renseigne SHYNET_FIREBASE_API_KEY (valeur `apiKey` du script.js d'origine) pour la modération admin."
    );
  }
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `HTTP ${res.status}`;
    throw new Error(`Connexion admin refusée : ${msg}`);
  }
  return body; // { idToken, refreshToken, expiresIn, localId, email, ... }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Streaming temps réel (Server-Sent Events) sur un chemin RTDB.
 * `onEvent({ event, data })` reçoit les événements `put`, `patch`, `keep-alive`, `cancel`, `auth_revoked`...
 * Reconnecte automatiquement tant que `signal` n'est pas interrompu.
 */
export async function stream(path, { auth, onEvent, signal, onReconnect } = {}) {
  const url = buildUrl(path, { query: {}, auth });
  let attempt = 0;
  while (!signal?.aborted) {
    try {
      await streamOnce(url, { onEvent, signal });
      // flux terminé proprement : on reconnecte
      attempt = 0;
    } catch (err) {
      if (signal?.aborted) return;
      attempt += 1;
      if (onReconnect) onReconnect(err, attempt);
      await sleep(Math.min(1000 * attempt, 10000));
      continue;
    }
    if (signal?.aborted) return;
    await sleep(500);
  }
}

async function streamOnce(url, { onEvent, signal } = {}) {
  const res = await fetch(url, {
    method: 'GET',
    headers: { accept: 'text/event-stream', 'cache-control': 'no-cache' },
    signal,
  });
  if (!res.ok) throw new Error(`Firebase stream HTTP ${res.status}`);
  if (!res.body) throw new Error('Firebase stream : pas de corps de réponse');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  // État de l'événement SSE en cours.
  let eventType = 'message';
  let dataLines = [];

  const dispatch = () => {
    if (dataLines.length > 0) {
      const rawData = dataLines.join('\n');
      let data = rawData;
      try { data = JSON.parse(rawData); } catch { /* garder la chaîne brute */ }
      try { onEvent({ event: eventType, data }); } catch { /* ne pas casser le flux */ }
    }
    eventType = 'message';
    dataLines = [];
  };

  const handleLine = (line) => {
    if (line === '') { dispatch(); return; }      // fin d'événement
    if (line.startsWith(':')) return;             // commentaire
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') eventType = value;
    else if (field === 'data') dataLines.push(value);
    // `retry` et `id` sont ignorés.
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let match;
      // Séparateurs de lignes : \r\n, \r, \n.
      while ((match = /\r\n|\r|\n/.exec(buffer)) !== null) {
        const line = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        handleLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer) handleLine(buffer);
    dispatch();
  } finally {
    try { reader.releaseLock(); } catch { /* noop */ }
  }
}
