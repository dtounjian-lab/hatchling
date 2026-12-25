// One graphics test at a time on this machine, whoever runs it and from whichever worktree (a test with two windows is one).
//   node /Users/devontounjian/Sites/turtle_game/tools/turn.mjs [--max minutes] node tools/play-test.mjs ...
// Waits its turn (first come, first served), runs the command, and closes every test browser the command left open, also when
// it fails or runs too long (12 minutes unless told otherwise). It only ever closes browsers its own command started.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const DIR = '/Users/devontounjian/Sites/turtle_game/.shots/turns';
fs.mkdirSync(DIR, { recursive: true });
let args = process.argv.slice(2), max = 12, soon = false;
if (args[0] === '--next') { soon = true; args = args.slice(1); } // (the director's only: right after the one that is running)
if (args[0] === '--max') { max = +args[1]; args = args.slice(2); }
if (!args.length) { console.log(fs.readdirSync(DIR).sort().map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join('\n') || 'nobody is testing'); process.exit(0); }
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return false; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const first = soon ? fs.readdirSync(DIR).map((f) => parseInt(f, 10)).sort((a, b) => a - b)[0] : 0;
const me = `${first ? first + 1 : Date.now()}-${process.pid}`, mine = path.join(DIR, me);
fs.writeFileSync(mine, `${process.pid} ${path.basename(process.cwd())}: ${args.join(' ').slice(0, 90)}`);
const leave = () => { try { fs.unlinkSync(mine); } catch (e) { /* gone already */ } };
const started = new Set(); // every process that came from the command, at whatever depth
const table = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { maxBuffer: 1 << 26 }).toString().split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => [+m[1], +m[2], m[3]]);
const look = () => { const T = table(); for (let more = true; more;) { more = false; for (const [p, pp] of T) if (!started.has(p) && started.has(pp)) { started.add(p); more = true; } } return T; };
const sweep = () => { for (const [p, , cmd] of look()) if (started.has(p) && p !== process.pid && /headless|puppeteer_dev_chrome_profile/.test(cmd)) { try { process.kill(p, 'SIGTERM'); } catch (e) { /* gone */ } } };
process.on('exit', leave);
let child = null;
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { if (child) { sweep(); child.kill('SIGTERM'); } leave(); process.exit(130); });
for (let said = false; ; await wait(400)) {
  const q = fs.readdirSync(DIR).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).filter((f) => { const pid = +f.split('-')[1]; if (alive(pid)) return true; try { fs.unlinkSync(path.join(DIR, f)); } catch (e) { /* gone */ } return false; });
  if (q[0] === me) break;
  if (!said) { said = true; console.log(`waiting for ${q.indexOf(me)} other test${q.indexOf(me) === 1 ? '' : 's'}`); }
}
child = spawn(args[0], args.slice(1), { stdio: 'inherit' });
started.add(child.pid);
const watch = setInterval(look, 1000), late = setTimeout(() => { console.log(`stopped after ${max} minutes`); sweep(); child.kill('SIGTERM'); }, max * 60000);
child.on('exit', (code) => { clearInterval(watch); clearTimeout(late); sweep(); process.exit(code ?? 1); });
child.on('error', (e) => { console.log(String(e)); process.exit(1); });
