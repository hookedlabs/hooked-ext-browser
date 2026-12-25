'use strict';
// The browser_* tools: each one is a POST to /api/browser/command, which drives the browser of the
// session in the hooked desktop app (its Browser tab) and answers with plain text. The launch key
// tells hooked which session calls.

const ref = { type: 'string', description: 'The ref of an element, as browser_snapshot lists it (e.g. "e12")' };

module.exports = ({ httpRequest }) => {
  const call = (action, args = {}) => async (a) => {
    const launchKey = process.env.HOOKED_LAUNCH_KEY || '';
    const r = await httpRequest('POST', '/api/browser/command', { action, ...args, ...(a || {}), launchKey });
    if (!r.ok) return r;
    return { ok: true, data: r.data && r.data.text ? r.data.text : '' };
  };
  const tool = (name, description, properties, required, action) => ({
    name,
    description,
    inputSchema: { type: 'object', properties, required, additionalProperties: false },
    run: call(action),
  });
  return {
    tools: [
      tool('browser_open',
        'Opens a URL in this session\'s browser in the hooked desktop app (its Browser tab, which the user sees). ' +
        'The browsers of all sessions share their cookies: sites the user signed in to stay signed in. Then call browser_snapshot to read the page.',
        { url: { type: 'string', description: 'An http(s) URL' } }, ['url'], 'open'),
      tool('browser_snapshot',
        'Reads the page open in the hooked browser: its title, URL, headings, text and every link, button and field, ' +
        'each with a ref (e.g. [e12]) for browser_click and browser_type. Refs change with every snapshot.',
        {}, [], 'snapshot'),
      tool('browser_click',
        'Clicks an element of the page by its ref from the last browser_snapshot, then waits for the page to load.',
        { ref }, ['ref'], 'click'),
      tool('browser_type',
        'Puts text in a field (input, textarea, editable zone, or the option of a select) by its ref from the last ' +
        'browser_snapshot. With submit, presses Enter afterwards (a search, a form).',
        { ref, text: { type: 'string', description: 'The text to put in the field' }, submit: { type: 'boolean', description: 'Press Enter afterwards' } },
        ['ref', 'text'], 'type'),
      tool('browser_scroll',
        'Scrolls the page by a screen (down, up) or to an end (top, bottom).',
        { to: { type: 'string', enum: ['down', 'up', 'top', 'bottom'] } }, [], 'scroll'),
      tool('browser_back', 'Goes back to the previous page of the hooked browser.', {}, [], 'back'),
      tool('browser_screenshot',
        'Takes a picture of the page as the browser shows it and saves it as a PNG: the answer gives the path, read ' +
        'that file to see it. Use it when the layout matters; browser_snapshot is cheaper for text.',
        {}, [], 'screenshot'),
      tool('browser_eval',
        'Runs JavaScript in the page, as the body of an async function: `return` a JSON value (e.g. ' +
        '`return [...document.querySelectorAll("h2")].map(h => h.innerText)`). For what browser_snapshot does not show.',
        { code: { type: 'string', description: 'The function body' } }, ['code'], 'eval'),
    ],
  };
};
