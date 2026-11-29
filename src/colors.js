// Couleurs ANSI + validation des couleurs hexadécimales (#RRGGBB, comme ShyNet).

const ANSI_RESET = '\x1b[0m';
const ANSI_BOLD = '\x1b[1m';
const ANSI_BOLD_OFF = '\x1b[22m';
const ANSI_ITALIC = '\x1b[3m';
const ANSI_ITALIC_OFF = '\x1b[23m';
const ANSI_DIM = '\x1b[2m';
const ANSI_DIM_OFF = '\x1b[22m';

// Séquences d'échappement ANSI / OSC à retirer du texte entrant (anti-injection terminal).
// eslint-disable-next-line no-control-regex
// OSC (\x1b]...\x07 / \x1b\\) AVANT CSI, sinon la branche CSI capture "\x1b]".
const ANSI_PATTERN = /(?:\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x9d[^\x07\x9c]*(?:\x07|\x9c)|[\x1b\x9b][[\]()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><~])/g;
// eslint-disable-next-line no-control-regex
const CONTROL_PATTERN = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;

export const DEFAULT_COLOR = '#ae00ff';

export function supportsColor() {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return true;
  return Boolean(process.stdout && process.stdout.isTTY);
}

/** Vrai si `value` est une couleur hexadécimale #RRGGBB (regex identique au web : /^#[0-9A-F]{6}$/i). */
export function isValidColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function hexToRgb(hex) {
  const clean = String(hex).replace(/^#/, '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

/** Colore `text` en 24-bit ANSI avec la couleur hex `hex`, si le terminal le permet. */
export function paint(text, hex, { enabled = supportsColor() } = {}) {
  if (!enabled || !isValidColor(hex)) return String(text);
  const { r, g, b } = hexToRgb(hex);
  return `\x1b[38;2;${r};${g};${b}m${text}${ANSI_RESET}`;
}

export function bold(text, { enabled = supportsColor() } = {}) {
  if (!enabled) return String(text);
  return `${ANSI_BOLD}${text}${ANSI_BOLD_OFF}`;
}

export function italic(text, { enabled = supportsColor() } = {}) {
  if (!enabled) return String(text);
  return `${ANSI_ITALIC}${text}${ANSI_ITALIC_OFF}`;
}

export function dim(text, { enabled = supportsColor() } = {}) {
  if (!enabled) return String(text);
  return `${ANSI_DIM}${text}${ANSI_DIM_OFF}`;
}

/** Retire les séquences ANSI et caractères de contrôle d'une chaîne (sauf \n \t). */
export function stripAnsi(text) {
  return String(text)
    .replace(ANSI_PATTERN, '')
    .replace(CONTROL_PATTERN, '');
}

/** Nettoie un texte reçu du réseau avant affichage terminal. */
export function sanitizeText(text) {
  return stripAnsi(String(text ?? ''));
}

/**
 * Applique le formatage `**gras**` de ShyNet (comme formatMessageText côté web),
 * après avoir assaini le texte. N'interprète rien d'autre.
 */
export function renderMessageText(text, { enabled = supportsColor() } = {}) {
  const safe = sanitizeText(text);
  if (!enabled) return safe.replace(/\*\*(.*?)\*\*/gs, '$1');
  return safe.replace(/\*\*(.*?)\*\*/gs, (_, inner) => bold(inner, { enabled }));
}
