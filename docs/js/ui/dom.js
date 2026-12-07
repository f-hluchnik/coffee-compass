/** Tiny DOM helpers. */

export const $ = (id) => document.getElementById(id);

/** Create an element: `h('span', { className: 'x', text: 'hi', title: '…', dataset: {…} }, ...children)`. */
export function h(tag, { className, text, title, type, dataset, aria } = {}, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (title) node.title = title;
  if (type) node.type = type;
  if (dataset) Object.assign(node.dataset, dataset);
  if (aria) for (const [k, v] of Object.entries(aria)) node.setAttribute(`aria-${k}`, String(v));
  if (children.length) node.append(...children);
  return node;
}
