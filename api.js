/*
 * /api/browser routes.
 *   command  POST { action, launchKey, ...args } from a browser_* tool: runs it on the browser of
 *            the calling session in the desktop app, and answers { text } (a screenshot: { text, path }).
 *   result   POST { id, ok, data | error } from the desktop app: the answer to one step.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createDriver } from './lib/driver.js';

const KEEP_SHOTS = 30;

export default (ctx) => {
  const driver = createDriver({ broadcast: ctx.broadcast });
  const shots = path.join(ctx.hookedDir, 'browser', 'screenshots');

  function saveShot(b64) {
    fs.mkdirSync(shots, { recursive: true });
    const file = path.join(shots, `${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
    fs.writeFileSync(file, Buffer.from(String(b64), 'base64'));
    const old = fs.readdirSync(shots).filter((f) => f.endsWith('.png')).sort().slice(0, -KEEP_SHOTS);
    for (const f of old) fs.rmSync(path.join(shots, f), { force: true });
    return file;
  }

  return {
    command: {
      async POST(request) {
        const body = (await ctx.readJson(request)) || {};
        try {
          const actions = driver.forSession(ctx.sessionIdForLaunchKey(body.launchKey));
          const action = Object.hasOwn(actions, body.action) ? actions[body.action] : null;
          if (!action) return ctx.json({ error: `unknown action ${body.action}` }, { status: 400 });
          if (body.action === 'screenshot') {
            const file = saveShot(await action(body));
            return ctx.json({ text: `Screenshot saved to ${file}. Read that file to see the page.`, path: file });
          }
          return ctx.json({ text: await action(body) });
        } catch (e) {
          return ctx.json({ error: e.message || String(e) }, { status: 502 });
        }
      },
    },
    result: {
      async POST(request) {
        const known = driver.answer((await ctx.readJson(request)) || {});
        return ctx.json({ ok: known });
      },
    },
  };
};
