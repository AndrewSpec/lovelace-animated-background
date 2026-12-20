// Optional: node tests/browser-smoke.mjs (requires Firefox on PATH).
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
const clip = execFileSync('ffmpeg', ['-loglevel','error','-f','lavfi','-i','color=c=red:s=160x90:r=24:d=1','-c:v','libvpx','-f','webm','pipe:1']);
import { mkdtempSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
const page = read('browser-smoke.html').replace('</script>', `await fetch('/result',{method:'POST',body:result.textContent});</script>`);
const bundle = read('../dist/animated-background.js');
const server = createServer(async (req, res) => {
  if (req.url === '/result' && req.method === 'POST') {
    let result = '';
    for await (const chunk of req) result += chunk;
    res.end();
    server.emit('report', result);
  } else if (req.url === '/') res.writeHead(200, {'Content-Type':'text/html'}).end(page);
  else if (req.url === '/dist/animated-background.js') res.writeHead(200, {'Content-Type':'text/javascript'}).end(bundle);
  else if (req.url === '/clip.webm') res.writeHead(200, {'Content-Type':'video/webm'}).end(clip);
  else res.writeHead(404).end();
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const prefix = join(realpathSync(tmpdir()), 'animated-bg-');
const profile = mkdtempSync(prefix);
const proc = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `http://127.0.0.1:${server.address().port}/`], {stdio:'ignore'});
const closed = once(proc, 'close');
try {
  const [result] = await Promise.race([once(server, 'report', {signal:AbortSignal.timeout(20000)}), closed.then(() => ['Firefox exited before reporting'])]);
  console.log(result);
  if (result !== 'PASS') process.exitCode = 1;
} finally {
  proc.kill();
  server.closeAllConnections();
  server.close();
  await closed;
  if (profile.startsWith(prefix) && profile.length === prefix.length + 6 && realpathSync(profile) === profile) rmSync(profile, { recursive:true });
}
