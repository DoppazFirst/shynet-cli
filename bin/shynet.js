#!/usr/bin/env node
// ShyNet CLI — messagerie anonyme en temps réel (Firebase Realtime Database).
import { startChat, oneShotSend, printHistory } from '../src/chat.js';
import { isValidColor, DEFAULT_COLOR } from '../src/colors.js';

const VERSION = '1.0.0';

const HELP = `ShyNet CLI v${VERSION}
Messagerie anonyme en temps réel — sans compte, sans pseudo, numéro aléatoire à 4 chiffres.

USAGE
  shynet [chat] [--nick <num>] [--color <#RRGGBB>] [--ephemeral]   lancer le chat temps réel
  shynet send <message...> [--nick <num>] [--color <#RRGGBB>]      envoyer un message et quitter
  shynet history [n]                                               afficher les n derniers messages (défaut 20)
  shynet --help                                                    cette aide
  shynet --version                                                 version

OPTIONS
  --nick <num>        numéro à 4 chiffres (1-4 chiffres) pour cette session
  --color <#RRGGBB>   couleur de ton pseudo
  --ephemeral         ne rien persister localement (identité jetable)
  --no-color          désactiver les couleurs ANSI

CONFIG (variables d'environnement, aucun secret committé)
  SHYNET_FIREBASE_DATABASE_URL   URL Firebase Realtime Database
                                 (défaut : https://shynet-project-default-rtdb.firebaseio.com)
  SHYNET_FIREBASE_API_KEY        clé API web Firebase — modération admin uniquement (/login)
  SHYNET_CONFIG                  chemin du fichier d'identité (défaut : ~/.shynet-cli.json)
  NO_COLOR                       désactiver les couleurs

COMMANDES DU CHAT (une fois lancé) : /help pour la liste complète.
`;

function parseArgs(argv) {
  const opts = { nick: undefined, color: undefined, ephemeral: false, noColor: false };
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (a === '--version' || a === '-v') { opts.version = true; continue; }
    if (a === '--nick' || a === '-n') { opts.nick = argv[++i]; continue; }
    if (a.startsWith('--nick=')) { opts.nick = a.slice('--nick='.length); continue; }
    if (a === '--color' || a === '-c') { opts.color = argv[++i]; continue; }
    if (a.startsWith('--color=')) { opts.color = a.slice('--color='.length); continue; }
    if (a === '--ephemeral' || a === '-e') { opts.ephemeral = true; continue; }
    if (a === '--no-color') { opts.noColor = true; continue; }
    rest.push(a);
  }
  return { opts, rest };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8').trim();
}

async function main() {
  const { opts, rest } = parseArgs(process.argv.slice(2));

  if (opts.noColor) process.env.NO_COLOR = '1';
  if (opts.help) { process.stdout.write(HELP); return; }
  if (opts.version) { process.stdout.write(`${VERSION}\n`); return; }

  if (opts.color && !isValidColor(opts.color)) {
    process.stderr.write(`Couleur invalide : ${opts.color} (attendu #RRGGBB, défaut ${DEFAULT_COLOR})\n`);
    process.exitCode = 1;
    return;
  }

  const command = rest[0] && !rest[0].startsWith('-') ? rest[0] : 'chat';

  try {
    if (command === 'send') {
      let message = rest.slice(1).join(' ').trim();
      if (!message && !process.stdin.isTTY) message = await readStdin();
      if (!message) { process.stderr.write('Usage: shynet send <message...>\n'); process.exitCode = 1; return; }
      const res = await oneShotSend(message, { nick: opts.nick, color: opts.color, ephemeral: opts.ephemeral });
      process.stdout.write(`Message envoyé (n°${res.id}${res.key ? `, clé ${res.key}` : ''}).\n`);
      return;
    }

    if (command === 'history') {
      const n = rest[1] ? Number(rest[1]) : 20;
      await printHistory(Number.isFinite(n) ? n : 20);
      return;
    }

    if (command === 'chat') {
      await startChat({ nick: opts.nick, color: opts.color, ephemeral: opts.ephemeral });
      return;
    }

    // `shynet <message...>` n'est PAS une commande : on indique l'aide.
    process.stderr.write(`Commande inconnue : ${command}\n\n${HELP}`);
    process.exitCode = 1;
  } catch (err) {
    process.stderr.write(`Erreur : ${err.message}\n`);
    process.exitCode = 1;
  }
}

main();
