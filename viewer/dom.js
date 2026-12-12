export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children);
  return node;
}

export function button(label, handler, attributes = {}) {
  const control = element('button', {type: 'button', ...attributes}, label);
  control.addEventListener('click', handler);
  return control;
}

export function notice(host, message, error = false) {
  host.dataset.kind = error ? 'error' : 'info';
  host.textContent = message;
}

export function citation(note) {
  return note.accession + ' · 第' + note.version + '版 · ' + note.page + '页 ' + note.paragraph + '段';
}

export function originBadge(note) {
  const label = note.origin
    ? (note.originTitle ? '原据 · ' + note.originTitle : '独立原据')
    : '按当版页段独立计';
  return element('p', {
    class: 'citation origin-badge',
    'data-origin': note.origin ?? 'legacy',
    'data-origin-series': note.originSeries ?? '',
  }, label + (note.originSeries ? ' · ' + note.originSeries : ''));
}

export function renderedNotes(notes, actions) {
  const list = element('ul', {class: 'notes'});
  for (const note of notes) {
    const item = element('li', {},
      element('p', {class: 'citation'}, citation(note)),
      element('blockquote', {}, note.quote),
      originBadge(note),
      element('p', {}, note.explanation));
    if (actions) item.append(actions(note));
    list.append(item);
  }
  return list;
}
