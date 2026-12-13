import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const staged = process.argv.includes('--staged');
const selection = staged ? ['--cached'] : ['--cached', '--others', '--exclude-standard'];
const candidates = new Set(execFileSync('git', ['ls-files', '-z', ...selection], {
  encoding: 'utf8',
}).split('\0').filter(Boolean));

const sensitivePath = /(^|\/)(?:\.env(?!\.example$)(?:\.|$)|(?:secrets|tokens|auth_export|firebase-export[^/]*)\/|(?:service[-_]?account[^/]*|tokens?|firebase-export-metadata)\.json$)|(?:firebase-adminsdk|credentials)[^/]*\.json$|\.(?:pem|key|p12|pfx|p8|jks|token)$/i;
const imagePath = /\.(?:png|jpe?g)$/i;
const localStoragePath = /(?:^|\/)(?:grafana\.db(?:-\w+)?|(?:pg(?:_demo)?|grafana|loki|prometheus|tempo)_data\/)|\.(?:sqlite3?|pgdump(?:\.enc)?|key\.dpapi)$/i;
const sensitiveContents = [
  ['clave privada PEM', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['cuenta de servicio', /"private_key"\s*:\s*"-----BEGIN/],
  ['token de GitHub', /\b(?:gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[a-zA-Z0-9_]{40,})\b/],
  ['token JWT', /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/],
  ['clave de API Google configurada', /\bAIza[A-Za-z0-9_-]{35}\b/],
  ['secreto OAuth de Google', /\bGOCSPX-[A-Za-z0-9_-]{20,}\b/],
  ['credenciales en una URL de PostgreSQL', /\bpostgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@/i],
  ['contraseña Grafana literal', /^[ \t]*(?:GF_SECURITY_ADMIN_PASSWORD|GRAFANA_ADMIN_PASSWORD)[ \t]*[:=][ \t]*["']?[A-Za-z0-9][A-Za-z0-9_!@%+./=-]*["']?[ \t]*\r?$/m],
  ['credencial PostgreSQL literal', /^[ \t]*(?:PGPASSWORD|POSTGRES_PASSWORD|POSTGRES_APP_PASSWORD|POSTGRES_MIGRATION_PASSWORD|EMULATOR_POSTGRES_PASSWORD)[ \t]*[:=][ \t]*["']?(?![ \t"'\r\n#$])\S.+$/m],
];
const failures = [];

for (const file of candidates) {
  if (!staged && !existsSync(file)) continue;
  if (sensitivePath.test(file) || localStoragePath.test(file)) failures.push(`${file}: ruta de archivo sensible`);
  if (imagePath.test(file)) continue;
  const contents = staged
    ? execFileSync('git', ['show', `:${file}`], { encoding: 'utf8' })
    : readFileSync(file, 'utf8');
  for (const [label, pattern] of sensitiveContents) {
    if (pattern.test(contents)) failures.push(`${file}: ${label}`);
  }
  if (!file.endsWith('.md')) continue;
  for (const match of contents.matchAll(/!?\[[^\]]*\]\((?!https?:\/\/|#)([^\s)]+)\)/g)) {
    const target = match[1].split('#')[0];
    const absolute = resolve(file, '..', target);
    const relative = absolute.slice(process.cwd().length + 1).replaceAll('\\', '/');
    if (staged ? !candidates.has(relative) : !existsSync(absolute)) failures.push(`${file}: enlace local roto (${target})`);
    if (imagePath.test(target) && !candidates.has(relative)) {
      failures.push(`${file}: imagen fuera del conjunto publicable (${target})`);
    }
  }
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Sin coincidencias en ${candidates.size} archivos candidatos. Enlaces locales comprobados.`);
}
