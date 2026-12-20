// npm run dev / npm run deploy, gerando o site fora do Google Drive.
//   node tools/cf.mjs dev      → build + wrangler dev (http://localhost:8787)
//   node tools/cf.mjs deploy   → build + wrangler deploy
// A sincronização do Drive trava arquivos de dist/ e o build falha (EPERM ou ERR_FS_CP_DIR_TO_NON_DIR).
// Aqui o build vai pra pasta temporária do sistema, e o wrangler recebe uma cópia do wrangler.jsonc
// apontando pra ela. O estado local do dev (cache etc.) continua em .wrangler/ do projeto.
// Na Cloudflare (Workers Builds) nada disso é usado: lá o build grava em dist/ normalmente.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const cmd = process.argv[2];
if (!['dev', 'deploy'].includes(cmd)) { console.error('Uso: node tools/cf.mjs dev|deploy'); process.exit(1); }

const BASE = join(tmpdir(), 'na-minha-tela');
const OUT = join(BASE, 'dist');
mkdirSync(BASE, { recursive: true });

const build = spawnSync(process.execPath, ['build.mjs'], { cwd: ROOT, env: { ...process.env, OUT_DIR: OUT }, stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

// wrangler.jsonc só tem comentários de linha inteira: tira e lê como JSON.
const conf = JSON.parse(readFileSync(join(ROOT, 'wrangler.jsonc'), 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n'));
conf.main = join(ROOT, conf.main);
conf.assets.directory = OUT;
const confPath = join(BASE, 'wrangler.json');
writeFileSync(confPath, JSON.stringify(conf, null, 2));
// O wrangler procura o .dev.vars ao lado da configuração.
if (existsSync(join(ROOT, '.dev.vars'))) copyFileSync(join(ROOT, '.dev.vars'), join(BASE, '.dev.vars'));

const args = ['--yes', 'wrangler@4', cmd, '-c', confPath];
if (cmd === 'dev') args.push('--persist-to', join(ROOT, '.wrangler', 'state'));
const quote = (a) => (/\s/.test(a) ? `"${a}"` : a);
const child = spawn('npx', args.map(quote), { cwd: ROOT, stdio: 'inherit', shell: true });
child.on('exit', (code) => process.exit(code ?? 0));
