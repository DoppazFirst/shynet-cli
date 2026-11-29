// Évaluateur arithmétique SÛR pour la commande /calc.
// Le projet web d'origine utilise `Function(...)` (eval) ; en CLI on refuse tout
// sauf nombres, opérateurs + - * / %, parenthèses et espaces. Aucune exécution de code.

export function safeCalc(expression) {
  const tokens = tokenize(String(expression));
  let pos = 0;

  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];

  function parseExpression() {
    let value = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = eat();
      const rhs = parseTerm();
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  }

  function parseTerm() {
    let value = parseFactor();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = eat();
      const rhs = parseFactor();
      if (op === '*') value *= rhs;
      else if (op === '/') value /= rhs;
      else value %= rhs;
    }
    return value;
  }

  function parseFactor() {
    // unaires + et -
    if (peek() === '+') { eat(); return parseFactor(); }
    if (peek() === '-') { eat(); return -parseFactor(); }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (tok === undefined) throw new Error('expression incomplète');
    if (tok === '(') {
      eat();
      const value = parseExpression();
      if (eat() !== ')') throw new Error('parenthèse manquante');
      return value;
    }
    if (typeof tok === 'number') { eat(); return tok; }
    throw new Error(`token inattendu : ${tok}`);
  }

  const result = parseExpression();
  if (pos !== tokens.length) throw new Error('expression invalide');
  if (!Number.isFinite(result)) throw new Error('résultat non fini');
  return result;
}

function tokenize(str) {
  const tokens = [];
  let i = 0;
  while (i < str.length) {
    const c = str[i];
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i += 1; continue; }
    if (c === '+' || c === '-' || c === '*' || c === '/' || c === '%' || c === '(' || c === ')') {
      tokens.push(c); i += 1; continue;
    }
    // nombre (entier ou décimal, notation .5 / 5. / 5.5), exposant optionnel
    const numMatch = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(str.slice(i));
    if (numMatch && numMatch[0] !== '') {
      tokens.push(Number(numMatch[0]));
      i += numMatch[0].length;
      continue;
    }
    throw new Error(`caractère invalide : ${c}`);
  }
  return tokens;
}
