// Checks for auth-worker/wrangler.toml, kept separate from the test file so the checks themselves can be tested.
// The goal: only two known, non-secret variables may live in the file, and nothing shaped like a secret may appear.

export const ALLOWED_VAR_NAMES = ['ALLOWED_DOMAINS', 'GITHUB_CLIENT_ID'];

// Hosting domains shared by many unrelated people. A wildcard on one of these (e.g. *.workers.dev) would let anyone
// else's site on that host receive an editor's token. An exact hostname on them, or a wildcard under a name that
// belongs to us (e.g. *.pittsfordrobotics3181.workers.dev), is fine.
const SHARED_HOSTING_SUFFIXES = [
  'workers.dev', 'pages.dev', 'github.io', 'githubusercontent.com', 'vercel.app', 'netlify.app', 'herokuapp.com',
  'web.app', 'firebaseapp.com', 'azurewebsites.net', 'onrender.com', 'fly.dev', 'surge.sh', 'glitch.me', 'repl.co',
  'gitlab.io', 'readthedocs.io', 'wixsite.com', 'blogspot.com', 'appspot.com', 'ngrok.io', 'ngrok-free.app',
];

const isValidLabel = (label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label);

/**
 * Cut a trailing `# comment` off a line, ignoring any `#` inside a quoted string.
 * @param {string} line - One line of TOML.
 * @returns {string} The line without its comment.
 */
const stripComment = (line) => {
  let quote = '';

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (quote) {
      // Basic strings ("...") allow backslash escapes; literal strings ('...') do not.
      if (char === '\\' && quote === '"') i += 1;
      else if (char === quote) quote = '';
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '#') {
      return line.slice(0, i);
    }
  }

  return line;
};

// Comments are ignored when reading names and values (the file's own comments mention GITHUB_CLIENT_SECRET to warn
// people off). They are NOT ignored when looking for secret-shaped values: a secret in a comment is still committed.
const withoutComments = (toml) =>
  toml
    .split('\n')
    .map(stripComment)
    .filter((line) => line.trim() !== '')
    .join('\n');

const unquote = (text) => text.trim().replace(/^(["'])(.*)\1$/s, '$2');

/**
 * Read the entries of a plain `[vars]` table.
 * @param {string} toml - File contents.
 * @returns {Record<string, string>} Variable names and their (unquoted) values.
 */
export const parseVars = (toml) => {
  const vars = {};
  let inVars = false;

  for (const line of withoutComments(toml).split('\n')) {
    if (/^\s*\[/.test(line)) {
      inVars = /^\s*\[\s*vars\s*\]\s*$/.test(line);
    } else if (inVars && line.includes('=')) {
      const [key, ...rest] = line.split('=');

      vars[unquote(key)] = unquote(rest.join('='));
    }
  }

  return vars;
};

/**
 * Find anything in the config that should not be there.
 * @param {string} toml - File contents.
 * @returns {string[]} Problems found; empty if the file is fine.
 */
export const configProblems = (toml) => {
  const problems = [];
  const text = withoutComments(toml);
  const vars = parseVars(toml);

  // Environments are not used. An [env.*] table could carry its own, unchecked variables.
  if (/^\s*\[\[?\s*"?'?env\b/m.test(text)) problems.push('[env.*] tables are not allowed: environments are not used, and they could override the checked variables');

  // Variables may only be declared in a plain [vars] table (not inline, dotted or per-environment), and only these two.
  if (/^\s*"?'?vars"?'?\s*[.=]/m.test(text) || /^\s*\[\s*(env\.[^\]]*\.)?"?vars[."\]]/m.test(text.replace(/^\s*\[\s*vars\s*\]\s*$/gm, ''))) {
    problems.push('variables must be declared only in a plain [vars] table');
  }

  for (const name of Object.keys(vars)) {
    if (!ALLOWED_VAR_NAMES.includes(name)) problems.push(`unexpected variable "${name}" (only ${ALLOWED_VAR_NAMES.join(', ')} may be set here)`);
  }

  // Secret-shaped names anywhere, with or without quotes, in any case.
  if (/(secret|token|password|private[_ -]?key|credential)\w*["']?\s*=/i.test(text)) {
    problems.push('a setting with a secret-like name is set in the file; secrets belong in the Cloudflare dashboard');
  }

  // Secret-shaped values: a client secret is 40 hex characters. Checked against the raw file, comments included.
  if (/\b[0-9a-f]{40}\b/i.test(toml)) problems.push('a 40-character hex string (the shape of a client secret) is in the file, possibly in a comment');

  const domains = (vars.ALLOWED_DOMAINS ?? '').split(',').map((entry) => entry.trim()).filter(Boolean);

  if (domains.length === 0) problems.push('ALLOWED_DOMAINS must list at least one hostname');
  if (domains.includes('*')) problems.push('ALLOWED_DOMAINS must not be a bare wildcard');

  for (const entry of domains.filter((item) => item !== '*')) {
    const wildcard = entry.startsWith('*.');
    const host = wildcard ? entry.slice(2) : entry;
    const labels = host.split('.');

    if (host.length > 253 || labels.length < 2 || !labels.every(isValidLabel)) {
      problems.push(`"${entry}" in ALLOWED_DOMAINS is not a valid hostname (lowercase letters, digits and hyphens; no port, scheme or path)`);
    } else if (wildcard && SHARED_HOSTING_SUFFIXES.includes(host)) {
      problems.push(`"${entry}" is a wildcard on a shared hosting domain: any site on ${host} could receive an editor's token`);
    }
  }

  if (!/^Iv[0-9A-Za-z]{18,}$/.test(vars.GITHUB_CLIENT_ID ?? '')) problems.push('GITHUB_CLIENT_ID does not look like a GitHub App client ID');

  return problems;
};
