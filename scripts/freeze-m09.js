'use strict';
// Local Git checkpoint. No push, no force, no automatic removal of tracked files.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
function git(args, optional = false) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) {
    if (optional && !r.error) return null;
    throw Error(`Git command failed: git ${args[0]}. ${r.stderr?.trim() || r.error?.message || ''}`);
  }
  return r.stdout.trim();
}
function forbidden(p) {
  const name = p.replace(/\\/g, '/');
  if (/(^|\/)\.env(?:\.|$)/i.test(name) && !/(^|\/)\.env\.example$/i.test(name)) return true;
  return /(^|\/)(node_modules|\.mail-inbox|docs\/screenshots|backups|\.qa)(\/|$)|(^|\/)\.db-setup-|\.(eml|dump|bak)$/i.test(name);
}
function files(args) { return git(args).split('\0').filter(Boolean); }
function main() {
  const top = git(['rev-parse', '--show-toplevel'], true);
  if (!top || fs.realpathSync(top).toLowerCase() !== fs.realpathSync(root).toLowerCase()) {
    throw Error('Project is not a separate Git repository. Do not commit the parent uni repository. Report this message.');
  }
  const tracked = files(['ls-files', '-z']).filter(forbidden);
  if (tracked.length) throw Error('Sensitive/generated paths already tracked. No commit made. Review: ' + tracked.join(', '));
  if (git(['diff', '--cached', '--name-only'])) throw Error('Existing staged changes detected. No commit made. Report git status.');
  if (git(['rev-parse', '--verify', 'refs/tags/v1.0.0-rc.1'], true)) throw Error('RC tag already exists. No tag was changed.');
  if (git(['rev-parse', '--verify', 'refs/heads/qa'], true)) throw Error('QA branch already exists. No branch was changed.');
  if (git(['branch', '--show-current']) !== 'coursework') {
    if (git(['rev-parse', '--verify', 'refs/heads/coursework'], true)) throw Error('coursework exists but is not checked out. No branch was changed.');
    git(['switch', '-c', 'coursework']);
  }
  const ignore = path.join(root, '.gitignore');
  const previous = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  const marker = '# Coursework private/generated files';
  if (!previous.includes(marker)) fs.appendFileSync(ignore, '\n' + marker + '\n.env\n.env.*\n!.env.example\n.mail-inbox/\n.db-setup-*.sql\n*.eml\n*.dump\n*.bak\n/backups/\n/docs/screenshots/\n');
  // Add application sources, not private evidence or M09 tooling.
  const paths = ['.gitignore','src','public','database','server','package.json','package-lock.json','README.md','BOOKING.md',
    ...['M04','M05','M06','M07','M08'].map(x=>`docs/${x}.md`),
    ...['04','05','06','07'].map(x=>`scripts/verify-m${x}.mjs`)].filter(p=>fs.existsSync(path.join(root,p)));
  git(['add','-A','--',...paths,':(exclude)server/verify-m09.js']);
  const unsafe = files(['diff','--cached','--name-only','-z']).filter(forbidden);
  if (unsafe.length) throw Error('Unsafe staged paths detected. No commit made. Review: '+unsafe.join(', '));
  if (git(['diff','--cached','--name-only'])) git(['commit','-m','Freeze coursework MVP after M08']);
  git(['tag','v1.0.0-rc.1']);
  git(['switch','-c','qa']);
  console.log('Feature Freeze: PASS');
  console.log('RC tag: v1.0.0-rc.1');
  console.log('QA branch: '+git(['branch','--show-current']));
  console.log('Commit: '+git(['rev-parse','--short','HEAD']));
  console.log('Local only; no push. Screenshots, .env and inbox excluded.');
}
try { main(); } catch (err) { console.error('Freeze stopped: '+err.message); process.exitCode=1; }
