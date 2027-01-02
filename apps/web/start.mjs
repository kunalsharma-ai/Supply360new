// Starts the web container: the app on port 3000, and beside it the website, which only the app can reach (src/proxy.ts).
import { spawn } from 'node:child_process';

const root = process.env.SITE_ROOT ?? '/site';
let child;
let ending = false;
const website = () => {
  child = spawn(process.execPath, ['apps/site/server.js'], {
    cwd: root,
    env: { ...process.env, PORT: '3100', HOSTNAME: '127.0.0.1' },
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    if (ending) return;
    console.error(JSON.stringify({ level: 'error', msg: 'website stopped, starting it again', code }));
    setTimeout(website, 2000);
  });
};
website();
for (const s of ['SIGTERM', 'SIGINT'])
  process.on(s, () => {
    ending = true;
    child?.kill(s);
  });
process.on('exit', () => child?.kill());
await import(process.env.WEB_SERVER ?? './apps/web/server.js');
