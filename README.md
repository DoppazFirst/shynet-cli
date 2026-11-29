# ShyNet CLI

**ShyNet en ligne de commande** — messagerie **anonyme en temps réel**, sans compte, sans inscription, sans pseudo permanent.

> Version CLI de [**ShyNet**](https://github.com/DoppazFirst/DoppazFirst.github.io/tree/main/projects/shynet), ton projet web (`wobnet` → `projects/shynet`). ShyNet : *« une messagerie où personne n'a d'identité — tout le monde devient un parfait inconnu. Anonyme par conception. Pas de comptes, pas d'historique, pas de pseudo permanent. »*

Backend inchangé : **Firebase Realtime Database**. La CLI parle à la même base et respecte le **même modèle de données** que la version web, avec la même logique d'identité, de couleur, de réponses, de commandes `/...`, de modération : elle est **conçue pour interopérer** avec les navigateurs ouverts sur ShyNet. En pratique, la **lecture** live est vérifiée ; l'**écriture** et la **modération admin** dépendent des **règles de sécurité Firebase** du projet (non vérifiables sans droits d'écriture, et volontairement non testées contre la base live).

---

## Fonctionnalités

- **Anonymat total** : aucun compte ; chacun reçoit un **numéro aléatoire à 4 chiffres** (`n°1000`–`n°9999`, unique parmi les ~100 derniers messages), comme le web. Rien n'est stocké côté serveur à ton sujet.
- **Identité locale optionnelle** : ton numéro + ta couleur sont gardés dans `~/.shynet-cli.json` (jamais un mot de passe). `--ephemeral` pour ne rien persister. `/nick` + `/color` pour changer à la volée.
- **Temps réel** : streaming **Server-Sent Events** de Firebase (`child_added` / `child_removed` + patch), reconnexion automatique, chargement initial de l'historique.
- **Couleur** : couleur `#RRGGBB` du pseudo rendue en **ANSI 24-bit**, si le terminal le supporte (`NO_COLOR` pour désactiver).
- **`**gras**`** comme le web (`formatMessageText`), horodatage `HH:MM:SS`, clé du message affichée `[…]` pour la modération, indicateur `(moi)`, badge `[ADMIN]`.
- **Réponses** (`parentId`) avec contexte `↪ n°x : extrait…`, comme le bouton `↪` web.
- **Commandes `/...`** : parité avec le web (voir plus bas). Commande `/...` inconnue → **envoyée comme message normal** (comme le web).
- **Modération admin** : connexion **Firebase Auth** (`email` + mot de passe **masqué**, `idToken`), suppression avec **confirmation**, diffusion **`/alert`** (`type: broadcast`, `id: SYSTEM`, rouge). Aucune clé n'est committée : `SHYNET_FIREBASE_API_KEY`.
- **Sous-commandes scriptables** : `send`, `history`, plus mode `--ephemeral`, `--no-color`, `--nick`, `--color`.
- **Sécurité** : texte entrant **assaini** (séquences ANSI/OSC et caractères de contrôle retirés → anti-injection terminal), couleur validée `^#[0-9A-Fa-f]{6}$`, numéro nettoyé (`substring(0,4)` + chiffres), `/calc` avec **évaluateur arithmétique sûr** (**aucun `eval`/`Function`** — contrairement au `Function(...)` du web), aucun secret persisté, mot de passe admin non journalisé.

## Prérequis

- **Node.js ≥ 18** (utilise `fetch`, streams web, `node:test`). Testé sur Node 26. **Zéro dépendance.**

## Installation

**Zéro dépendance** : rien à `npm install`. **Node.js ≥ 18** requis.

### Lancer sans rien installer

```bash
git clone https://github.com/DoppazFirst/shynet-cli.git
cd shynet-cli
node bin/shynet.js --help
node bin/shynet.js chat
```

### Installer la commande `shynet`

```bash
git clone https://github.com/DoppazFirst/shynet-cli.git
cd shynet-cli
npm install -g . --prefix ~/.local
```

Puis, dans un **nouveau terminal** (ou `hash -r`) :

```bash
shynet --help
shynet
```

- `--prefix ~/.local` installe dans `~/.local`, **sans droits root**, et la commande atterrit dans `~/.local/bin`. Assure-toi que `~/.local/bin` est dans `PATH`.
- `npm link` nu échoue avec `EACCES` si le dossier système `/usr/lib/node_modules` n'est pas accessible. Alternatives : `sudo npm link`, ou `npm config set prefix ~/.local` puis `npm install -g .`.
- Après avoir modifié les sources, relancer `npm install -g . --prefix ~/.local` pour mettre à jour.

### Note shell **zsh**

En **zsh interactif**, `#` n'est **pas** un commentaire par défaut : ne colle pas de lignes `# ...`, ou active `setopt interactivecomments`.

## Utilisation

```bash
shynet
shynet chat --nick 4242 --color '#ae00ff'
shynet chat --ephemeral
shynet chat --no-color
shynet send "salut tout le monde" --nick 4242
echo "depuis un pipe" | shynet send
shynet history 30
shynet --help
shynet --version
```

- `shynet` lance le chat temps réel (défaut : `shynet chat`).
- `--ephemeral` : identité jetable, rien n'est écrit sur le disque.
- `send` / `history` : sous-commandes non interactives (scripts / pipes) ; `history` affiche les N derniers messages (lecture seule).

### Options

| Option | Effet |
| --- | --- |
| `--nick <num>`, `-n` | numéro à 1–4 chiffres pour cette session |
| `--color <#RRGGBB>`, `-c` | couleur du pseudo |
| `--ephemeral`, `-e` | ne rien persister localement |
| `--no-color` | désactiver les couleurs ANSI |
| `--help`, `-h` | aide |
| `--version`, `-v` | version |

## Commandes du chat

Une fois `shynet` lancé, `/help` liste tout. Envoyer un message = taper + Entrée.

### Envoi & réponses

| Commande | Effet |
| --- | --- |
| *(texte)* | envoyer un message |
| `/reply <clé> <message...>` | répondre (clé `[…]` affichée) — `parentId` |
| `/me <texte>` | message d'action (`type: action`) |

### Identité

| Commande | Effet |
| --- | --- |
| `/nick <num\|random>` | numéro à 4 chiffres (ou aléatoire non pris) — `Pris !` si déjà utilisé |
| `/color <#RRGGBB>` | ta couleur (`#ae00ff` par défaut) |
| `/whoami` | afficher ton identité |

### Commandes fun (identiques au web)

| Commande | Effet |
| --- | --- |
| `/shrug` | `¯\_(ツ)_/¯` |
| `/tableflip` | `(╯°□°）╯︵ ┻━┻` |
| `/unflip` | `┬─┬ノ( º _ ºノ)` |
| `/roll` | `🎲 lance un dé : **1-6**` |
| `/flip` | `🪙 lance une pièce : **PILE/FACE**` |
| `/calc <expr>` | `🧮 Calcul : expr = **res**`, arithmétique sûre `+ - * / % ()`, sans eval |
| `/fart` | `vient de péter bruyamment... 💨` (action, **cooldown 60 s**) |
| `/clear` | effacer l'écran (local) |
| `/me` | voir envoi |
| `/disco` | effet visuel **web**, sans effet en CLI |
| `/subway` | effet visuel **web** (YouTube), sans effet en CLI |

### Modération admin

Nécessite des droits **modérateur** sur Firebase Auth + règles RTDB qui autorisent la suppression.

| Commande | Effet |
| --- | --- |
| `/login <email> [mdp]` | connexion `signInWithPassword` ; sans mdp, **saisie masquée** ; `MODÉRATEUR ACTIVÉ` |
| `/logout` | se déconnecter |
| `/alert <message>` | **broadcast** `type: broadcast`, `id: SYSTEM`, rouge, `isAdmin` |
| `/delete <clé>` | supprimer un message pour tout le monde, **avec confirmation** (`/oui`) |

### CLI

| Commande | Effet |
| --- | --- |
| `/help` | aide |
| `/quit`, `/exit` | quitter (aussi `Ctrl+C`, `Ctrl+D`) |

> Une commande `/...` non reconnue est **envoyée comme message normal** (parité web).

## Configuration (environnement)

**Aucun secret n'est committé.** Variables lues au démarrage (ou `node --env-file=.env`, voir `.env.example`) :

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `SHYNET_FIREBASE_DATABASE_URL` | `https://shynet-project-default-rtdb.firebaseio.com` | base RTDB (non secrète) |
| `SHYNET_FIREBASE_API_KEY` | *(vide)* | clé API web Firebase — **modération admin uniquement** (`/login`). Valeur `apiKey` du `script.js` d'origine ; **non incluse ici**, à renseigner localement |
| `SHYNET_CONFIG` | `~/.shynet-cli.json` | chemin du fichier d'identité |
| `NO_COLOR` | *(non)* | désactiver les couleurs ANSI |

Tu peux pointer `SHYNET_FIREBASE_DATABASE_URL` vers **ta propre** instance ShyNet Firebase ; la CLI reste compatible tant que le modèle `messages` est le même.

### Identité locale

`~/.shynet-cli.json` : `{ "id": "4242", "color": "#ae00ff", "lastFart": 1732890000000 }`. `lastFart` = cooldown `/fart` persisté (comme `localStorage.lastFartTime` web). Ce n'est **pas** un secret ; `--ephemeral` ou `SHYNET_CONFIG` pour en changer. Rien d'autre (pas de mot de passe, pas de `idToken`) n'est écrit.

## Modèle de données Firebase

Nœud `messages/<pushKey>` (identique au web) :

```jsonc
{
  "text": "…",                 // texte (markdown **gras** minimal)
  "id": "4242",                // numéro anonyme | "SYSTEM" pour les broadcasts admin
  "color": "#ae00ff",          // #RRGGBB
  "timestamp": 1732890000000,  // ms, horodatage serveur envoyé {".sv":"timestamp"}
  "type": "normal",            // "normal" | "action" | "broadcast"
  "special": "normal",         // "normal" | "fart"
  "isAdmin": false,            // modérateur
  "parentId": "<pushKey>"      // optionnel : réponse
}
```

- Lecture : `GET /messages.json`, `?orderBy="$key"&limitToLast=100`, streaming `Accept: text/event-stream`.
- Écriture : `POST /messages.json` (push), `DELETE /messages/<key>.json`, `?auth=<idToken>` pour l'admin.
- Auth : `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=<API_KEY>`.

## Architecture

```
bin/shynet.js     CLI (argv, sous-commandes chat|send|history, aide, version)
src/chat.js       REPL temps réel, rendu, commandes /..., modération, persistance identité
src/firebase.js   API REST RTDB + Firebase Auth + streaming SSE + reconnexion (zéro dépendance)
src/identity.js   numéro 4 chiffres anonyme, unicité (100 derniers), persistance ~/.shynet-cli.json
src/colors.js     ANSI 24-bit, #RRGGBB, **gras**, assainissement anti-injection
src/calc.js       évaluateur arithmétique sûr pour /calc (aucun eval)
test/             tests node:test (calc, colors, identity)
```

## Tests

```bash
npm test
```

## Sécurité & anonymat

- L'anonymat dépend des **règles de sécurité Firebase** du projet. Ce projet web historique **expose** une clé API côté client et autorise la lecture/écriture publique du nœud `messages` ; **aucun contenu n'est anonymisé côté serveur** au-delà du numéro aléatoire. Voir [`script.js`](https://github.com/DoppazFirst/DoppazFirst.github.io/blob/main/projects/shynet/script.js) d'origine.
- **Ne commite jamais** `SHYNET_FIREBASE_API_KEY`, `.env`, ni `~/.shynet-cli.json`.
- Texte d'autrui **assaini** avant affichage terminal.
- `/calc` **sans `eval`**.
- Mot de passe admin : saisi masqué, jamais persisté ni loggé ; `idToken` en mémoire pour la session uniquement.
- **Réduire le risque** : durcir les règles Firebase (lecture publique si voulu, écriture limitée, suppression réservée aux comptes modérateurs).

## Différences avec la version web

- `/disco` et `/subway` : effets purement visuels web → reconnus mais sans effet en CLI.
- `/calc` : évaluateur **sûr** au lieu de `Function(...)`/eval.
- Réponse `/reply <clé> <msg>` en commande au lieu d'un bouton.
- Sons / animations web non reproduits.
- `/delete` demande une confirmation explicite.
- Ajouts CLI : `send`, `history`, `--ephemeral`, `--no-color`, `/logout`, `/whoami`, `/quit`.

## Licence

MIT.
