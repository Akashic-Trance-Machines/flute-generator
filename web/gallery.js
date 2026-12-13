// Gallery of printed flutes, read from gallery/gallery.json (see README).
const $ = (s) => document.querySelector(s);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids.flat().filter((k) => k != null && k !== ''));
  return e;
}
// Accepts a bare YouTube id or any youtube.com / youtu.be link.
function youtubeId(v) {
  if (!v) return '';
  const m = String(v).match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/) || String(v).match(/^([\w-]{11})$/);
  return m ? m[1] : '';
}
function youtube(v, title) {
  const id = youtubeId(v);
  if (!id) return null;
  return el('div', { class: 'yt' },
    el('iframe', {
      src: `https://www.youtube-nocookie.com/embed/${id}`,
      title: title || 'Video',
      loading: 'lazy',
      allow: 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
      referrerpolicy: 'strict-origin-when-cross-origin',
      allowfullscreen: '',
    }));
}
const fileSize = (n) => (!n ? '' : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);

function card(f) {
  const base = `gallery/${f.id}/`;
  const photos = (f.photos || []).map((p) => (typeof p === 'string' ? { file: p } : p));
  const pics = photos.length
    ? el('div', { class: 'pics' }, photos.map((p) => el('a', { href: base + p.file, target: '_blank' }, el('img', { src: base + p.file, alt: p.caption || f.title, loading: 'lazy', title: p.caption || '' }))))
    : el('div', { class: 'pics none' }, 'Photos coming');
  const files = el('ul', { class: 'files' });
  for (const x of f.files || []) {
    files.append(el('li', {}, el('a', { href: base + x.file, download: x.file }, x.label || x.file), ' ', el('span', { class: 'muted' }, fileSize(x.size))));
  }
  return el('article', { class: 'flute', id: f.id },
    pics,
    el('div', { class: 'info' },
      el('h2', {}, f.title),
      el('p', { class: 'facts' }, f.facts),
      f.about ? el('p', {}, f.about) : null,
      f.printed ? el('p', { class: 'muted' }, el('b', {}, 'Printed: '), f.printed) : null,
      youtube(f.video, f.title),
      el('p', {}, el('a', { class: 'open', href: `./?design=${encodeURIComponent(base + f.design)}` }, 'Open in the generator')),
      el('h3', {}, 'Files'),
      files));
}

async function main() {
  let list;
  try {
    list = await (await fetch('gallery/gallery.json', { cache: 'no-cache' })).json();
  } catch {
    $('#flutes').append(el('p', {}, 'The gallery could not be loaded.'));
    return;
  }
  const v = list.video && youtube(list.video.youtube, list.video.title);
  if (v) {
    $('#video').append(list.video.title ? el('h2', {}, list.video.title) : null, v);
    $('#video').hidden = false;
  }
  $('#flutes').append(...(list.flutes || []).map(card));
}
main();
