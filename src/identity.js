// Identité anonyme ShyNet : numéro aléatoire à 4 chiffres + couleur.
// Aucun compte, aucun pseudo permanent ; l'identité locale est optionnelle.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { rtdbGet } from './firebase.js';
import { DEFAULT_COLOR, isValidColor } from './colors.js';

export const LAST_100 = 100;

export function configPath() {
  return process.env.SHYNET_CONFIG || join(homedir(), '.shynet-cli.json');
}

/** Numéro aléatoire à 4 chiffres (1000-9999), comme `Math.floor(1000 + Math.random()*9000)`. */
export function randomNumber() {
  return String(1000 + Math.floor(Math.random() * 9000));
}

/** Charge l'identité persistée ({ id, color }), ou des valeurs par défaut. */
export async function loadIdentity({ persist = true } = {}) {
  let stored = {};
  if (persist) {
    try {
      stored = JSON.parse(await readFile(configPath(), 'utf8'));
    } catch { /* fichier absent ou invalide */ }
  }
  return {
    id: typeof stored.id === 'string' && /^\d{1,4}$/.test(stored.id) ? stored.id : null,
    color: isValidColor(stored.color) ? stored.color : DEFAULT_COLOR,
    lastFart: typeof stored.lastFart === 'number' ? stored.lastFart : 0,
  };
}

/** Persiste l'identité (numéro + couleur). Ne stocke JAMAIS de mot de passe/token. */
export async function saveIdentity(identity, { persist = true } = {}) {
  if (!persist) return;
  const data = {
    id: identity.id ?? null,
    color: isValidColor(identity.color) ? identity.color : DEFAULT_COLOR,
    lastFart: typeof identity.lastFart === 'number' ? identity.lastFart : 0,
  };
  const path = configPath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

/** Numéros déjà utilisés dans les ~100 derniers messages (comme `getExistingIds`). */
export async function getExistingIds({ auth } = {}) {
  const data = await rtdbGet('messages', {
    auth,
    query: { orderBy: '"$key"', limitToLast: LAST_100 },
  });
  if (!data || typeof data !== 'object') return [];
  return Object.values(data)
    .map((m) => (m && typeof m === 'object' ? m.id : null))
    .filter((id) => typeof id === 'string');
}

/** Génère un numéro à 4 chiffres non utilisé dans les ~100 derniers messages. */
export async function generateUniqueId({ auth } = {}) {
  const existing = await getExistingIds({ auth }).catch(() => []);
  let candidate;
  do {
    candidate = randomNumber();
  } while (existing.includes(candidate));
  return candidate;
}

/** Vérifie qu'un numéro choisi (digits, max 4) n'est pas déjà pris. */
export async function isNumberTaken(num, { auth } = {}) {
  const existing = await getExistingIds({ auth }).catch(() => []);
  return existing.includes(num);
}

/** Nettoie un numéro saisi : `args.substring(0,4).replace(/\D/g,'')`. */
export function sanitizeNumberInput(raw) {
  return String(raw ?? '').substring(0, 4).replace(/\D/g, '');
}
