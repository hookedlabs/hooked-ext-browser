import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDriver, NO_APP, NO_SESSION } from '../lib/driver.js';
import { snapshotScript, clickScript, typeScript, scrollScript, evalScript } from '../lib/scripts.js';

const AsyncFunction = (async () => {}).constructor;

// A fake desktop app: answers each step from `page`, a little state machine.
function fakeApp(page, handlers = {}) {
  const seen = [];
  let driver;
  const broadcast = (name, payload) => {
    const cmd = payload.browserCommand;
    seen.push({ name, ...cmd });
    setTimeout(() => {
      const h = handlers[cmd.op];
      if (h) return driver.answer({ id: cmd.id, ...h(cmd) });
      if (cmd.op === 'info') return driver.answer({ id: cmd.id, ok: true, data: { ...page } });
      if (cmd.op === 'navigate') { page.url = cmd.url; page.title = 'New'; }
      driver.answer({ id: cmd.id, ok: true, data: {} });
    }, 1);
  };
  driver = createDriver({ broadcast, pollMs: 5, loadMs: 500, stepMs: 200 });
  return { driver, actions: driver.forSession('s1'), seen };
}

test('every script compiles as an async function body', () => {
  for (const body of [snapshotScript(), clickScript('e1'), typeScript('e2', 'a "quoted" \\ text', true), scrollScript('down'), evalScript('return 1')]) {
    assert.doesNotThrow(() => new AsyncFunction(body));
  }
  assert.throws(() => scrollScript('left'));
});

test('refs and texts are embedded as JSON, never as code', () => {
  const body = typeScript("e1'); alert(1); ('", "x'); alert(2); ('");
  assert.ok(body.includes(JSON.stringify("e1'); alert(1); ('")));
  assert.ok(!/\nalert\(/.test(body));
});

test('open navigates, waits for the new page and says where it is', async () => {
  const { driver, actions, seen } = fakeApp({ url: 'about:blank', title: '', loading: false });
  const text = await actions.open({ url: 'https://example.com/' });
  assert.match(text, /^Opened New — https:\/\/example\.com\//);
  assert.deepEqual(seen.slice(0, 2).map((s) => s.op), ['info', 'navigate']);
  assert.ok(seen.every((s) => s.session === 's1'));
  assert.equal(driver.pending(), 0);
});

test('open refuses anything but http(s)', async () => {
  const { actions } = fakeApp({ url: '', title: '', loading: false });
  await assert.rejects(actions.open({ url: 'file:///etc/passwd' }), /http/);
});

test('a script error reaches the agent, and eval returns JSON', async () => {
  const { actions } = fakeApp({ url: 'https://a/', title: 'A', loading: false }, {
    eval: (cmd) => (cmd.js.includes('data-hooked-ref="') && cmd.js.includes('"e9"')
      ? { ok: true, data: JSON.stringify({ error: 'No element e9 on this page' }) }
      : { ok: true, data: JSON.stringify({ n: 3 }) }),
  });
  await assert.rejects(actions.click({ ref: 'e9' }), /No element e9/);
  assert.equal(await actions.eval({ code: 'return {n: 3}' }), '{\n  "n": 3\n}');
});

test('no app: the step times out with a message that says what to open', async () => {
  const driver = createDriver({ broadcast: () => {}, stepMs: 20 });
  await assert.rejects(driver.forSession('s1').snapshot(), (e) => e.message === NO_APP);
  assert.equal(driver.pending(), 0);
});

test('an unknown or late answer is ignored', () => {
  const driver = createDriver({ broadcast: () => {} });
  assert.equal(driver.answer({ id: 'nope', ok: true }), false);
  assert.equal(driver.answer({}), false);
});

test('a call from no known session has no browser', () => {
  const driver = createDriver({ broadcast: () => {} });
  assert.throws(() => driver.forSession(null), (e) => e.message === NO_SESSION);
});
