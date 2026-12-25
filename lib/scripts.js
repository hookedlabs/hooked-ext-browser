/*
 * The scripts the desktop app runs in the browser page, each the body of an async function that
 * returns a JSON string (WKWebView's callAsyncJavaScript). They run in the page's own world, so
 * the page sees the same DOM changes a person would make.
 *
 * A snapshot marks every element an agent can act on with `data-hooked-ref="e<N>"` and lists the
 * page as one line per heading, text block or control. A click or a typed text names its target by
 * that ref: a ref is only valid until the next snapshot.
 */

/** The page outline, at most `max` characters. */
export function snapshotScript(max = 15000) {
  return `
const MAX = ${Number(max) || 15000};
document.querySelectorAll('[data-hooked-ref]').forEach((e) => e.removeAttribute('data-hooked-ref'));
const ACT = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=option],[role=switch],[contenteditable=""],[contenteditable=true]';
const TXT = 'h1,h2,h3,h4,h5,h6,p,li,td,th,dt,dd,label,blockquote,pre,figcaption,legend';
const clean = (t, m = 160) => String(t || '').replace(/\\s+/g, ' ').trim().slice(0, m);
const shown = (el) => {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return false;
  const s = getComputedStyle(el);
  return s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0';
};
const name = (el) => clean(el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.getAttribute('alt') || el.querySelector('img[alt]')?.alt || '', 100);
let n = 0, size = 0, cut = false;
const lines = [];
const push = (line) => { if (size + line.length > MAX) { cut = true; return; } lines.push(line); size += line.length + 1; };
const done = new Set();
for (const el of document.body ? document.body.querySelectorAll(ACT + ',' + TXT) : []) {
  if (cut) break;
  if (!shown(el)) continue;
  if (el.matches(ACT)) {
    const ref = 'e' + (++n);
    el.setAttribute('data-hooked-ref', ref);
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role');
    if (tag === 'a' || role === 'link') {
      const href = el.getAttribute('href') || '';
      push('[' + ref + '] link "' + name(el) + '"' + (href && !href.startsWith('javascript:') ? ' -> ' + clean(href, 200) : ''));
    } else if (tag === 'input') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      const label = clean((el.labels && el.labels[0] && el.labels[0].innerText) || el.getAttribute('aria-label') || el.placeholder || el.name, 80);
      if (type === 'checkbox' || type === 'radio') push('[' + ref + '] ' + type + ' "' + label + '"' + (el.checked ? ' checked' : ''));
      else if (type === 'submit' || type === 'button' || type === 'reset') push('[' + ref + '] button "' + clean(el.value || label, 80) + '"');
      else push('[' + ref + '] input ' + type + ' "' + label + '"' + (type === 'password' ? (el.value ? ' value=•••' : '') : (el.value ? ' value="' + clean(el.value, 80) + '"' : '')));
    } else if (tag === 'textarea') {
      push('[' + ref + '] textarea "' + clean(el.getAttribute('aria-label') || el.placeholder || el.name, 80) + '"' + (el.value ? ' value="' + clean(el.value, 120) + '"' : ''));
    } else if (tag === 'select') {
      const opts = [...el.options].slice(0, 12).map((o) => clean(o.text, 40)).join(' | ');
      push('[' + ref + '] select "' + clean(el.getAttribute('aria-label') || el.name, 60) + '" = "' + clean(el.selectedOptions[0]?.text, 60) + '" options: ' + opts);
    } else if (el.isContentEditable) {
      push('[' + ref + '] editable "' + clean(el.getAttribute('aria-label') || el.innerText, 100) + '"');
    } else {
      push('[' + ref + '] ' + (role || 'button') + ' "' + name(el) + '"' + (el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true' ? ' selected' : ''));
    }
    done.add(el);
    continue;
  }
  // A text block: once, without what its controls already say.
  if (el.parentElement && el.parentElement.closest(TXT) && done.has(el.parentElement.closest(TXT))) continue;
  if (el.querySelector(ACT) && !/^H[1-6]$/.test(el.tagName)) continue;
  const t = clean(el.innerText, 300);
  if (!t) continue;
  done.add(el);
  const h = /^H([1-6])$/.exec(el.tagName);
  push(h ? '#'.repeat(Number(h[1])) + ' ' + t : t);
}
const head = ['Page: ' + clean(document.title, 200), 'URL: ' + location.href];
const below = Math.max(0, document.documentElement.scrollHeight - innerHeight - scrollY);
if (below > 50) head.push('(' + Math.round(below) + ' px of the page below the visible part)');
if (cut) lines.push('… (cut at ' + MAX + ' characters)');
return JSON.stringify({ text: head.join('\\n') + '\\n\\n' + lines.join('\\n'), refs: n });
`;
}

const target = (ref) => `
const el = document.querySelector('[data-hooked-ref="' + ${JSON.stringify(String(ref))} + '"]');
if (!el) return JSON.stringify({ error: 'No element ' + ${JSON.stringify(String(ref))} + ' on this page: take a new browser_snapshot.' });
el.scrollIntoView({ block: 'center', inline: 'center' });
`;

/** Clicks the element `ref`, as a person would. */
export function clickScript(ref) {
  return `${target(ref)}
const r = el.getBoundingClientRect();
const at = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
el.dispatchEvent(new PointerEvent('pointerdown', at));
el.dispatchEvent(new MouseEvent('mousedown', at));
if (typeof el.focus === 'function') el.focus();
el.dispatchEvent(new PointerEvent('pointerup', at));
el.dispatchEvent(new MouseEvent('mouseup', at));
el.click();
return JSON.stringify({ ok: true });
`;
}

/** Puts `text` in the field `ref` (an option's text or value for a select), then presses Enter when `submit`. */
export function typeScript(ref, text, submit = false) {
  return `${target(ref)}
const text = ${JSON.stringify(String(text))};
el.focus();
if (el instanceof HTMLSelectElement) {
  const o = [...el.options].find((o) => o.value === text || o.text.trim() === text);
  if (!o) return JSON.stringify({ error: 'No option "' + text + '" in this select.' });
  el.value = o.value;
} else if (el.isContentEditable) {
  document.execCommand('selectAll', false);
  document.execCommand('insertText', false, text);
} else if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
  // The prototype's setter: frameworks such as React watch the value through it.
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
} else {
  return JSON.stringify({ error: 'Element ' + ${JSON.stringify(String(ref))} + ' is not a field.' });
}
el.dispatchEvent(new Event('input', { bubbles: true }));
el.dispatchEvent(new Event('change', { bubbles: true }));
if (${submit ? 'true' : 'false'}) {
  const k = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
  const go = el.dispatchEvent(new KeyboardEvent('keydown', k));
  el.dispatchEvent(new KeyboardEvent('keypress', k));
  el.dispatchEvent(new KeyboardEvent('keyup', k));
  if (go && el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
}
return JSON.stringify({ ok: true });
`;
}

/** Scrolls the page by a screen (`down`, `up`) or to an end (`top`, `bottom`). */
export function scrollScript(to) {
  const by = { down: 'scrollBy(0, innerHeight * 0.85)', up: 'scrollBy(0, -innerHeight * 0.85)', top: 'scrollTo(0, 0)', bottom: 'scrollTo(0, document.documentElement.scrollHeight)' }[to];
  if (!by) throw new Error('scroll: down, up, top or bottom');
  return `${by};\nreturn JSON.stringify({ ok: true, y: Math.round(scrollY) });`;
}

/** The agent's own code, as an async function body: what it returns, as JSON. */
export function evalScript(code) {
  return `const __value = await (async () => {\n${String(code)}\n})();\nreturn JSON.stringify(__value === undefined ? null : __value);`;
}
