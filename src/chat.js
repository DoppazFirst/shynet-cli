// Chat interactif temps réel — reproduction CLI fidèle de ShyNet (web Firebase).
import readline from 'node:readline';
import { rtdbPush, rtdbDelete, stream, SERVER_TIMESTAMP } from './firebase.js';
import {
  loadIdentity, saveIdentity, generateUniqueId, isNumberTaken,
  sanitizeNumberInput, randomNumber,
} from './identity.js';
import {
  DEFAULT_COLOR, isValidColor, paint, bold, italic, dim,
  sanitizeText, renderMessageText, supportsColor,
} from './colors.js';
import { safeCalc } from './calc.js';

const FART_COOLDOWN_MS = 60000;
const VERSION = '1.0.0';

// Nettoie un identifiant inconnu avant affichage (anti-injection terminal).
function safeId(v) { return sanitizeText(v).replace(/[^\w#-]/g, '').slice(0, 32); }
function safeKey(v) { return sanitizeText(v).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64); }

function hhmmss(ts) {
  const d = typeof ts === 'number' ? new Date(ts) : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export async function startChat({ nick, color, ephemeral = false } = {}) {
  const colorEnabled = supportsColor();
  const P = (t, hex) => paint(t, hex, { enabled: colorEnabled });

  // --- Identité ---
  const persisted = await loadIdentity({ persist: !ephemeral });
  const state = {
    id: persisted.id,
    color: isValidColor(color) ? color : persisted.color || DEFAULT_COLOR,
    isModo: false,
    idToken: null,
    adminEmail: null,
    lastFart: persisted.lastFart || 0,
    known: new Set(),
    messages: new Map(),
    pendingConfirm: null,
    consumingPassword: false,
    isInitialLoad: true,
    ephemeral,
  };

  if (isValidColor(color)) state.color = color;

  // Numéro : --nick > persisté > généré unique.
  if (nick !== undefined && nick !== null && nick !== '') {
    const sanitized = sanitizeNumberInput(nick);
    if (sanitized) state.id = sanitized;
  }
  if (!state.id) {
    state.id = await generateUniqueId({ auth: undefined }).catch(() => randomNumber());
  }
  if (nick || !persisted.id) await persist(state);

  // --- readline ---
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '',
    terminal: process.stdin.isTTY,
  });

  function promptStr() {
    const tag = state.isModo ? `${P('MODÉRATEUR', '#00ff00')} ` : '';
    return `${tag}${P(`n°${state.id}`, state.color)} ${dim('›', { enabled: colorEnabled })} `;
  }
  function updatePrompt() {
    try {
      rl.setPrompt(promptStr());
      rl.prompt(true);
    } catch { /* readline déjà fermé */ }
  }
  function print(line = '') {
    // Efface la ligne courante, imprime, redessine le prompt + saisie en cours.
    if (process.stdout.isTTY) process.stdout.write('\x1b[2K\r');
    process.stdout.write(`${line}\n`);
    if (process.stdout.isTTY) rl.prompt(true);
  }

  // readline a imprimé le message saisi + un saut de ligne : on remonte effacer la
  // copie « message envoyé » pour ne pas l'afficher en double (la copie du chat reste).
  function eraseSubmittedEcho() {
    if (!process.stdout.isTTY) return;
    process.stdout.write('\x1b[1A\x1b[2K\r');
  }

  // --- En-tête ---
  const banner = [
    '',
    `  ${P('ShyNet', '#ae00ff')} ${dim('— messagerie anonyme en temps réel', { enabled: colorEnabled })}`,
    `  ${dim(`v${VERSION} · CLI`, { enabled: colorEnabled })}`,
    '',
    `  Tu es ${P(`n°${state.id}`, state.color)}. Personne ne sait qui tu es.`,
    `  Tape un message + Entrée. ${bold('/help', { enabled: colorEnabled })} pour les commandes, ${bold('/quit', { enabled: colorEnabled })} pour partir.`,
    '',
  ].join('\n');
  process.stdout.write(banner);

  // --- Rendu d'un message ---
  function renderExtrait(text, len = 20) {
    const t = sanitizeText(text).replace(/\n/g, ' ');
    return t.length > len ? `${t.slice(0, len)}...` : t;
  }

  function printMessage(key, msg, { alert = true } = {}) {
    if (!msg || typeof msg !== 'object') return;
    const k = safeKey(key);
    const isSystem = msg.id === 'SYSTEM';
    const adminBadge = (msg.isAdmin || isSystem) ? `${P('[ADMIN]', '#ff0000')} ` : '';
    const who = isSystem ? P('SYSTEM', '#ff0000') : P(`n°${safeId(msg.id) || '?'}`, isValidColor(msg.color) ? msg.color : DEFAULT_COLOR);
    const mine = msg.id === state.id ? ` ${dim('(moi)', { enabled: colorEnabled })}` : '';
    const time = dim(hhmmss(msg.timestamp), { enabled: colorEnabled });
    const tag = dim(`[${k}]`, { enabled: colorEnabled });

    // Contexte de réponse.
    let reply = '';
    if (msg.parentId && state.messages.has(msg.parentId)) {
      const pmsg = state.messages.get(msg.parentId);
      const pcolor = isValidColor(pmsg.color) ? pmsg.color : DEFAULT_COLOR;
      reply = `\n    ${dim('↪', { enabled: colorEnabled })} ${P(`n°${safeId(pmsg.id) || '?'}`, pcolor)}${dim(':', { enabled: colorEnabled })} ${dim(renderExtrait(pmsg.text), { enabled: colorEnabled })}`;
    }

    const isAction = msg.type === 'action';
    const body = renderMessageText(msg.text, { enabled: colorEnabled });
    const bodyFmt = isAction ? italic(dim(body, { enabled: colorEnabled }), { enabled: colorEnabled }) : body;

    // Alerte broadcast (comme la modale web), sauf chargement initial.
    if (msg.type === 'broadcast' && alert && !state.isInitialLoad) {
      print(`\n${P('⚠ ALERTE', '#ff0000')} ${renderMessageText(msg.text, { enabled: colorEnabled })}\n`);
    }

    const sep = isAction ? ' ' : `${dim(':', { enabled: colorEnabled })} `;
    print(`${time} ${tag} ${adminBadge}${who}${mine}${sep}${bodyFmt}${reply}`);
  }

  // --- Suivi Firebase (child_added / child_removed + snapshot initial) ---
  function keyFromPath(path) {
    const p = String(path || '');
    if (!p.startsWith('/')) return null;
    const rest = p.slice(1);
    if (rest === '') return null;
    const top = rest.split('/')[0];
    return top || null;
  }

  function addKnown(key, msg, { render = true } = {}) {
    if (state.known.has(key)) { state.messages.set(key, msg); return; }
    state.known.add(key);
    state.messages.set(key, msg);
    if (render) printMessage(key, msg);
  }

  function removeKnown(key) {
    const k = safeKey(key);
    if (!state.known.has(key)) return;
    state.known.delete(key);
    state.messages.delete(key);
    print(`${dim(hhmmss(Date.now()), { enabled: colorEnabled })} ${dim(`[${k}]`, { enabled: colorEnabled })} ${dim('— message supprimé', { enabled: colorEnabled })}`);
  }

  function handleSnapshot(full) {
    state.known.clear();
    state.messages.clear();
    const entries = Object.entries(full || {}).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    // Remplir d'abord la map (pour le contexte des réponses), puis rendre.
    for (const [k, v] of entries) { state.known.add(k); state.messages.set(k, v); }
    for (const [k, v] of entries) printMessage(k, v, { alert: false });
    state.isInitialLoad = false;
  }

  function applyPatch(data) {
    const path = String(data?.path || '/');
    const patch = data?.data;
    if (path === '/') {
      for (const [k, v] of Object.entries(patch || {})) {
        if (v === null) removeKnown(k);
        else if (v && typeof v === 'object') { const cur = state.messages.get(k) || {}; state.messages.set(k, { ...cur, ...v }); state.known.add(k); }
      }
      return;
    }
    const key = keyFromPath(path);
    if (!key) return;
    if (patch === null) { removeKnown(key); return; }
    // mise à jour de champ silencieuse ; on ne fusionne que des objets
    if (patch && typeof patch === 'object') {
      const cur = state.messages.get(key) || {};
      state.messages.set(key, { ...cur, ...patch });
    }
  }

  function onFirebaseEvent({ event, data }) {
    if (event === 'put') {
      const path = data?.path;
      const val = data?.data;
      if (path === '/') { handleSnapshot(val); return; }
      const key = keyFromPath(path);
      if (!key) return;
      // chemins imbriqués (/key/field) : mise à jour silencieuse
      if (String(path).slice(1).split('/').length > 1) { applyPatch({ path, data: val }); return; }
      if (val === null) removeKnown(key);
      else addKnown(key, val, { render: true });
    } else if (event === 'patch') {
      applyPatch(data);
    } else if (event === 'cancel' || event === 'auth_revoked') {
      print(dim('(flux Firebase interrompu — reconnexion…)', { enabled: colorEnabled }));
    }
  }

  // --- Envoi ---
  async function sendMessage(text, { isAction = false, specialType = 'normal', parentId } = {}) {
    const messageData = {
      text: String(text),
      id: state.id,
      color: state.color,
      timestamp: SERVER_TIMESTAMP,
      type: isAction ? 'action' : 'normal',
      special: specialType,
      isAdmin: state.isModo,
    };
    if (parentId) messageData.parentId = parentId;
    await rtdbPush('messages', messageData, { auth: state.idToken || undefined });
  }

  // --- Persistance identité ---
  async function persist(s) {
    if (s.ephemeral) return;
    try { await saveIdentity({ id: s.id, color: s.color, lastFart: s.lastFart || 0 }, { persist: true }); } catch { /* noop */ }
  }

  // --- Admin ---
  async function doLogin(email, password) {
    const { signInWithPassword } = await import('./firebase.js');
    try {
      const res = await signInWithPassword(email, password);
      state.isModo = true;
      state.idToken = res.idToken;
      state.adminEmail = res.email || email;
      print(P('MODÉRATEUR ACTIVÉ', '#00ff00'));
      restartStream(); // re-authentifie le flux temps réel
    } catch (err) {
      print(P(`Erreur : ${err.message}`, '#ff4444'));
    } finally {
      updatePrompt();
    }
  }

  function askPassword(promptText) {
    return new Promise((resolve) => {
      if (!process.stdin.isTTY) { resolve(''); return; }
      state.consumingPassword = true;
      process.stdout.write(promptText);
      const orig = rl._writeToOutput;
      rl._writeToOutput = () => {}; // masque l'écho du mot de passe
      rl.once('line', (line) => {
        rl._writeToOutput = orig;
        state.consumingPassword = false;
        process.stdout.write('\n');
        resolve(line);
      });
    });
  }

  async function doDelete(key, { confirmed = false } = {}) {
    if (!state.isModo) { print(P('Accès refusé : réservé aux modérateurs.', '#ff4444')); return; }
    const k = safeKey(key);
    if (!k) { print('Usage: /delete <clé>'); return; }
    if (!state.known.has(k)) { print(P(`Message introuvable : [${k}]`, '#ff4444')); return; }
    if (!confirmed) {
      state.pendingConfirm = { key: k };
      print(`Supprimer ce message pour tout le monde ? ${bold(`/oui`, { enabled: colorEnabled })} pour confirmer, autre chose pour annuler.`);
      return;
    }
    try {
      await rtdbDelete(`messages/${k}`, { auth: state.idToken || undefined });
      print(dim(`Message [${k}] supprimé.`, { enabled: colorEnabled }));
    } catch (err) {
      print(P(`Erreur suppression : ${err.message}`, '#ff4444'));
    }
  }

  // --- Commandes slash (parité web `handleCommands`) ---
  async function handleCommands(text) {
    if (!text.startsWith('/')) return false;
    const args = text.split(' ');
    const cmd = args[0].toLowerCase();

    // /alert — diffusion admin
    if (cmd === '/alert') {
      if (!state.isModo || !state.idToken) { print(P('Accès refusé : réservé aux modérateurs.', '#ff4444')); return true; }
      const alertMsg = text.replace('/alert', '').trim();
      if (!alertMsg) { print('Usage: /alert [message]'); return true; }
      await rtdbPush('messages', {
        text: alertMsg, id: 'SYSTEM', color: '#ff0000',
        timestamp: SERVER_TIMESTAMP, type: 'broadcast', isAdmin: true,
      }, { auth: state.idToken });
      return true;
    }

    // /subway — spécifique au web (YouTube), sans équivalent CLI
    if (cmd === '/subway') { print(dim('(/subway : spécifique à la version web, non disponible en CLI)', { enabled: colorEnabled })); return true; }

    // /nick
    if (cmd === '/nick' && args[1]) {
      let newNum;
      if (args[1].toLowerCase() === 'random') {
        newNum = await generateUniqueId({ auth: state.idToken || undefined }).catch(() => randomNumber());
      } else {
        newNum = sanitizeNumberInput(args[1]);
        if (newNum) {
          const taken = await isNumberTaken(newNum, { auth: state.idToken || undefined });
          if (taken) { print(P('Pris !', '#ff4444')); return true; }
        }
      }
      if (newNum) {
        state.id = newNum;
        await persist(state);
        print(`Tu es maintenant ${P(`n°${state.id}`, state.color)}.`);
        updatePrompt();
      }
      return true;
    }

    // /color
    if (cmd === '/color' && args[1]) {
      const newColor = args[1];
      if (isValidColor(newColor)) {
        state.color = newColor;
        await persist(state);
        updatePrompt();
        print(`Couleur : ${P(newColor, newColor)}`);
      }
      return true;
    }

    // /fart — cooldown 60s
    if (cmd === '/fart') {
      const now = Date.now();
      if (now - state.lastFart < FART_COOLDOWN_MS) {
        print(P(`Cooldown: ${Math.ceil((FART_COOLDOWN_MS - (now - state.lastFart)) / 1000)}s`, '#ff4444'));
      } else {
        state.lastFart = now;
        await persist(state); // web : localStorage lastFartTime
        await sendMessage('vient de péter bruyamment... 💨', { isAction: true, specialType: 'fart' });
      }
      return true;
    }

    // /disco — effet purement visuel web ; version CLI minimale
    if (cmd === '/disco') { print(dim('(/disco : effet visuel web, sans effet en CLI)', { enabled: colorEnabled })); return true; }

    if (cmd === '/shrug') { await sendMessage('¯\\_(ツ)_/¯'); return true; }
    if (cmd === '/tableflip') { await sendMessage('(╯°□°）╯︵ ┻━┻'); return true; }
    if (cmd === '/unflip') { await sendMessage('┬─┬ノ( º _ ºノ)'); return true; }
    if (cmd === '/roll') { await sendMessage(`🎲 lance un dé : **${Math.floor(Math.random() * 6) + 1}**`); return true; }
    if (cmd === '/flip') { await sendMessage(`🪙 lance une pièce : **${Math.random() < 0.5 ? 'PILE' : 'FACE'}**`); return true; }
    if (cmd === '/clear') { if (process.stdout.isTTY) process.stdout.write('\x1b[2J\x1b[0f'); return true; }
    if (cmd === '/me' && args.length > 1) { await sendMessage(args.slice(1).join(' '), { isAction: true }); return true; }

    // /calc — évaluateur arithmétique SÛR (pas d'eval)
    if (cmd === '/calc' && args.length > 1) {
      try {
        const expr = args.slice(1).join('');
        const res = safeCalc(expr);
        await sendMessage(`🧮 Calcul : ${expr} = **${res}**`);
      } catch {
        print(P('Calcul invalide', '#ff4444'));
      }
      return true;
    }

    // /reply <clé> <message...> (équivalent du bouton ↪ web)
    if (cmd === '/reply' && args[1]) {
      const key = safeKey(args[1]);
      const body = args.slice(2).join(' ').trim();
      if (!key || !body) { print('Usage: /reply <clé> <message...>'); return true; }
      await sendMessage(body, { parentId: key });
      return true;
    }

    // --- Modération admin ---
    if (cmd === '/login') {
      const email = args[1];
      let password = args[2];
      if (!email) { print('Usage: /login <email> [mot_de_passe]'); return true; }
      if (!password) {
        if (process.stdin.isTTY) password = await askPassword('Mot de passe (masqué) : ');
        else { print('Usage: /login <email> <mot_de_passe> (stdin non interactif)'); return true; }
      }
      if (!password) { print(P('Remplis les champs admin !', '#ff4444')); return true; }
      await doLogin(email, password);
      return true;
    }

    if (cmd === '/logout') {
      state.isModo = false; state.idToken = null; state.adminEmail = null;
      print('Modération désactivée.');
      restartStream(); // revient à un flux non authentifié
      updatePrompt();
      return true;
    }

    if (cmd === '/delete') {
      await doDelete(args[1], { confirmed: false });
      return true;
    }

    // --- CLI ---
    if (cmd === '/help') { printHelp(); return true; }
    if (cmd === '/whoami') { print(`Tu es ${P(`n°${state.id}`, state.color)}${state.isModo ? ` ${P('(modérateur)', '#00ff00')}` : ''}.`); return true; }
    if (cmd === '/quit' || cmd === '/exit') { shutdown(); return true; }

    return false; // comme le web : commande inconnue => message normal
  }

  function printHelp() {
    const lines = [
      '',
      bold('ShyNet CLI — commandes', { enabled: colorEnabled }),
      '',
      '  Envoyer : écrire un message + Entrée',
      '  /reply <clé> <msg...>   répondre à un message (clé affichée [..])',
      '  /me <texte>             message d\'action',
      '',
      bold('Identité', { enabled: colorEnabled }),
      '  /nick <num|random>      choisir ton numéro à 4 chiffres',
      '  /color <#RRGGBB>        choisir ta couleur',
      '  /whoami                 afficher ton identité',
      '',
      bold('Commandes', { enabled: colorEnabled }),
      '  /shrug  /tableflip  /unflip  /roll  /flip',
      '  /calc <expr>            calcul (+ - * / % parenthèses) posté au chat',
      '  /fart                   💨 (cooldown 60s)',
      '  /clear                  effacer l\'écran (local)',
      '  /disco /subway          effets web (non applicables en CLI)',
      '',
      bold('Modération (admin)', { enabled: colorEnabled }),
      '  /login <email> [mdp]    connexion Firebase Auth (mdp masqué)',
      '  /alert <message>        diffusion broadcast (ADMIN)',
      '  /delete <clé>           supprimer un message (ADMIN, confirmation)',
      '  /logout                 se déconnecter',
      '',
      '  /help   /quit',
      '',
      dim('Note web : une commande /... inconnue est envoyée comme message normal.', { enabled: colorEnabled }),
      '',
    ];
    print(lines.join('\n'));
  }

  // --- Boucle d'entrée (traitement SÉRIALISÉ : pas de course async) ---
  const controller = new AbortController();
  let streamAbort = new AbortController(); // flux SSE séparé (re-auth après /login)
  let streaming = null;
  let lineQueue = Promise.resolve();

  function shutdown() {
    controller.abort();
    streamAbort.abort();
    try { rl.close(); } catch { /* noop */ }
  }

  // --- Flux temps réel ---
  function startStream() {
    const sc = streamAbort;
    streaming = stream('messages', {
      auth: state.idToken || undefined,
      signal: sc.signal,
      onEvent: onFirebaseEvent,
      onReconnect: () => { /* silencieux : reconnexion auto */ },
    }).catch((err) => {
      if (!sc.signal.aborted && !controller.signal.aborted) print(P(`Flux Firebase : ${err.message}`, '#ff4444'));
    });
  }

  // Relancer le flux (comme le re-auth automatique des listeners Firebase web).
  function restartStream() {
    streamAbort.abort();
    streamAbort = new AbortController();
    startStream();
  }

  async function processLine(line) {
    const text = line.trim();

    // Confirmation en attente (/delete ...)
    if (state.pendingConfirm) {
      const pc = state.pendingConfirm;
      state.pendingConfirm = null;
      const yes = ['/oui', 'oui', 'o', 'y', 'yes'].includes(text.toLowerCase());
      if (yes) await doDelete(pc.key, { confirmed: true });
      else print(dim('Suppression annulée.', { enabled: colorEnabled }));
      updatePrompt();
      return;
    }

    if (!text) { updatePrompt(); return; }

    try {
      const consumed = await handleCommands(text);
      if (!consumed) await sendMessage(text);
    } catch (err) {
      print(P(`Erreur : ${err.message}`, '#ff4444'));
    }
    updatePrompt();
  }

  rl.on('line', (line) => {
    if (state.consumingPassword) return; // la ligne est consommée par askPassword
    eraseSubmittedEcho(); // efface la copie « message envoyé » (écho readline), on garde la copie du chat
    lineQueue = lineQueue.then(() => processLine(line)).catch((err) => print(P(`Erreur : ${err.message}`, '#ff4444')));
  });

  rl.on('SIGINT', () => shutdown());
  rl.on('close', () => { controller.abort(); streamAbort.abort(); });

  // Message initial : signaler la connexion.
  print(dim('Connexion à Firebase…', { enabled: colorEnabled }));

  // Démarrage du streaming temps réel (tolérant aux pannes réseau).
  startStream();

  updatePrompt();

  // Attendre la fermeture.
  await new Promise((resolve) => {
    rl.on('close', resolve);
    controller.signal.addEventListener('abort', () => { try { rl.close(); } catch { /* noop */ } resolve(); }, { once: true });
  });
  controller.abort();
  streamAbort.abort();
  try { await lineQueue; } catch { /* noop */ }
  try { await streaming; } catch { /* noop */ }
  print(dim('À bientôt. 👋', { enabled: colorEnabled }));
}

// --- Sous-commandes non interactives ---

export async function oneShotSend(message, { nick, color, ephemeral = false } = {}) {
  const persisted = await loadIdentity({ persist: !ephemeral });
  let id = persisted.id;
  if (nick) { const s = sanitizeNumberInput(nick); if (s) id = s; }
  if (!id) { id = await generateUniqueId({}).catch(() => randomNumber()); }
  const msgColor = isValidColor(color) ? color : persisted.color || DEFAULT_COLOR;
  if (!ephemeral) { try { await saveIdentity({ id, color: msgColor, lastFart: persisted.lastFart || 0 }, { persist: true }); } catch { /* noop */ } }

  const res = await rtdbPush('messages', {
    text: String(message),
    id,
    color: msgColor,
    timestamp: SERVER_TIMESTAMP,
    type: 'normal',
    special: 'normal',
    isAdmin: false,
  });
  return { id, key: res?.name };
}

export async function printHistory(n = 20, { out = process.stdout } = {}) {
  const { rtdbGet } = await import('./firebase.js');
  const count = Math.max(1, Math.min(1000, Number(n) || 20));
  const data = await rtdbGet('messages', { query: { orderBy: '"$key"', limitToLast: count } });
  const entries = Object.entries(data || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const enabled = supportsColor();
  for (const [key, msg] of entries) {
    const time = hhmmss(msg.timestamp);
    const who = msg.id === 'SYSTEM' ? 'SYSTEM' : `n°${safeId(msg.id) || '?'}`;
    const color = isValidColor(msg.color) ? msg.color : DEFAULT_COLOR;
    const badge = (msg.isAdmin || msg.id === 'SYSTEM') ? '[ADMIN] ' : '';
    const body = renderMessageText(msg.text, { enabled });
    const painted = msg.id === 'SYSTEM' ? paint(who, '#ff0000', { enabled }) : paint(who, color, { enabled });
    out.write(`${time} [${safeKey(key)}] ${badge}${painted}: ${body}\n`);
  }
  return entries.length;
}
