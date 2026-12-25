/*
 * What a browser_* tool does, as steps for the desktop app. Each step goes out as a
 * `browserCommand` event (`{ id, session, op, url?, js? }`); the app runs it on that session's web
 * view and answers at POST /api/browser/result. `createDriver({ broadcast })` keeps the steps
 * waiting for their answer; `driver.forSession(id)` gives the actions of one session's browser.
 */
import { randomUUID } from 'node:crypto';
import { snapshotScript, clickScript, typeScript, scrollScript, evalScript } from './scripts.js';

export const NO_APP =
  'No hooked desktop app answered. The browser lives in the macOS desktop app: open it, with the Browser extension on.';
export const NO_SESSION =
  'The browser belongs to a session that hooked launched: this one is not (no launch key), so it has none.';
const STEP_MS = 15_000;
const LOAD_MS = 20_000;
const MAX_TEXT = 20_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createDriver({ broadcast, stepMs = STEP_MS, loadMs = LOAD_MS, pollMs = 250 }) {
  const waiting = new Map(); // id -> { resolve, reject, timer }

  function step(session, op, extra = {}) {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error(NO_APP)); }, stepMs);
      waiting.set(id, { resolve, reject, timer });
      broadcast('browserCommand', { browserCommand: { id, session, op, ...extra } });
    });
  }

  /** An answer of the app: true when it was awaited. */
  function answer({ id, ok, data, error } = {}) {
    const w = typeof id === 'string' ? waiting.get(id) : null;
    if (!w) return false;
    waiting.delete(id);
    clearTimeout(w.timer);
    if (ok) w.resolve(data);
    else w.reject(new Error(typeof error === 'string' && error ? error : 'the step failed'));
    return true;
  }

  function forSession(session) {
    if (typeof session !== 'string' || !session) throw new Error(NO_SESSION);
    const step1 = (op, extra) => step(session, op, extra);
    // A script's JSON answer; `{ error }` from the script is a failure the agent reads.
    async function run(js) {
      const raw = await step1('eval', { js });
      let out;
      try { out = JSON.parse(raw); } catch { return raw; }
      if (out && typeof out === 'object' && typeof out.error === 'string') throw new Error(out.error);
      return out;
    }

    const info = () => step1('info');

    // Waits for the page to finish loading: after a navigation (`from`, the address before it, until
    // the address changed or a second went by) or after a click that may or may not navigate.
    async function settle(from) {
      const t0 = Date.now();
      await sleep(Math.min(150, pollMs));
      let last = await info();
      while (Date.now() - t0 < loadMs) {
        const moved = from === undefined || last.url !== from || Date.now() - t0 > 1000;
        if (!last.loading && moved) return last;
        await sleep(pollMs);
        last = await info();
      }
      return { ...last, slow: true };
    }

    const where = (p) => `${p.title || '(no title)'} — ${p.url}${p.slow ? ' (still loading)' : ''}`;

    const actions = {
      async open({ url }) {
        if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new Error('url: an http(s) URL is expected');
        const before = await info();
        await step1('navigate', { url });
        return `Opened ${where(await settle(before.url))}. Call browser_snapshot to read it.`;
      },
      async snapshot() {
        const out = await run(snapshotScript(MAX_TEXT));
        return out.text;
      },
      async click({ ref }) {
        if (!ref) throw new Error('ref is required (from browser_snapshot)');
        await run(clickScript(ref));
        return `Clicked ${ref}. Now on ${where(await settle())}.`;
      },
      async type({ ref, text, submit = false }) {
        if (!ref || typeof text !== 'string') throw new Error('ref and text are required');
        await run(typeScript(ref, text, !!submit));
        return `Typed into ${ref}${submit ? ' and pressed Enter' : ''}. Now on ${where(await settle())}.`;
      },
      async scroll({ to = 'down' }) {
        const out = await run(scrollScript(to));
        return `Scrolled ${to} (y = ${out.y}). Call browser_snapshot to read what shows.`;
      },
      async back() {
        const before = await info();
        await step1('back');
        return `Went back to ${where(await settle(before.url))}.`;
      },
      async eval({ code }) {
        if (typeof code !== 'string' || !code.trim()) throw new Error('code is required');
        const out = JSON.stringify(await run(evalScript(code)), null, 2) ?? 'null';
        return out.length > MAX_TEXT ? out.slice(0, MAX_TEXT) + '\n… (cut)' : out;
      },
      async screenshot() {
        return step1('screenshot');
      },
    };

    return actions;
  }

  return { answer, forSession, pending: () => waiting.size };
}
