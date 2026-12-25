export function h(tag, cls = '', ...children) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...children.filter((c) => c !== undefined && c !== null));
  return e;
}

export function button(text, cls, onClick) {
  const b = h('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** 圖片元素；沒有網址就回傳 null */
export function picture(url) {
  if (!url) return null;
  const im = h('img');
  im.src = url; im.alt = '';
  return im;
}
