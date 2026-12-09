// 在人设工作台中选取本轮 AI 使用的角色卡字段与世界书条目。
export function createPersonaMaterialPicker({ host, root, node, button, field, onChange, onStateChange }) {
  let loaded, fieldIds = new Set(), entryIds = new Set(), turn = 0, trigger, pending = false;
  const enabled = node('input');
  enabled.type = 'checkbox';
  const status = node('small', 'pcm-persona-hint');
  const details = node('details', 'pcm-persona-materials');
  details.open = true;
  const dialog = node('dialog', 'pcm-persona-material-dialog');
  const heading = node('h3');
  heading.id = 'pcm-persona-material-heading';
  dialog.setAttribute('aria-labelledby', heading.id);
  const content = node('div', 'pcm-persona-material-content');
  const close = button('关闭', () => dialog.close());
  const search = node('input');
  search.type = 'search';
  search.placeholder = '搜索角色';
  search.setAttribute('aria-label', '搜索角色');
  dialog.append(heading, search, content, close);
  root.append(dialog);

  function show(title, opener, searchable) {
    trigger = opener;
    heading.textContent = title;
    content.replaceChildren();
    search.value = '';
    search.hidden = !searchable;
    search.oninput = null;
    dialog.showModal();
    if (searchable) search.focus();
    return ++turn;
  }

  function sync() {
    actionRow.hidden = !enabled.checked;
    status.hidden = !enabled.checked || !status.textContent;
    choose.disabled = !enabled.checked || pending;
    configure.disabled = !enabled.checked || pending || !loaded;
  }

  function selectable(text, selected, select) {
    const checkbox = node('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selected;
    checkbox.addEventListener('change', () => {
      select(checkbox.checked);
      onChange();
    });
    const control = field(text, checkbox);
    control.classList.add('pcm-persona-material-check');
    return control;
  }

  function entryKey(book, entry) {
    return JSON.stringify([book.name, entry.id]);
  }

  const choose = button('选择角色', async () => {
    const request = show('选择角色', choose, true);
    content.textContent = '正在读取角色列表…';
    try {
      const { characters } = await host.request('persona-character-list');
      if (request !== turn || !dialog.open) return;
      const render = () => {
        const query = search.value.trim().toLocaleLowerCase();
        const list = characters.filter(item => item.name.toLocaleLowerCase().includes(query));
        content.replaceChildren();
        for (const item of list) content.append(button(item.name, async () => {
          if (request !== turn || !dialog.open) return;
          const selection = ++turn;
          pending = true;
          search.hidden = true;
          sync();
          onStateChange();
          content.textContent = '正在读取角色卡和世界书…';
          try {
            const { character, warnings } = await host.request('persona-character-material', { id: item.id });
            if (selection !== turn || !dialog.open) return;
            loaded = character;
            fieldIds = new Set(character.fields.map(item => item.id));
            entryIds = new Set(character.books.flatMap(book => book.entries
              .filter(entry => entry.enabled !== false).map(entry => entryKey(book, entry))));
            choose.textContent = character.name;
            choose.setAttribute('aria-label', '选择角色：' + character.name);
            status.textContent = (warnings || []).join(' · ');
            onChange();
            dialog.close();
          } catch (error) {
            if (selection === turn && dialog.open) content.textContent = '读取失败：' + error.message;
          } finally {
            if (selection === turn) {
              pending = false;
              sync();
              onStateChange();
            }
          }
        }));
        if (!list.length) content.textContent = '没有匹配的角色。';
      };
      search.oninput = render;
      render();
    } catch (error) {
      if (request === turn && dialog.open) content.textContent = '读取失败：' + error.message;
    }
  });

  const configure = button('世界书设置', () => {
    show('世界书设置', configure, false);
    if (loaded.fields.length) content.append(node('h4', '', '角色卡'));
    for (const item of loaded.fields) {
      const row = node('details');
      row.append(node('summary', '', item.label), selectable('读取此字段', fieldIds.has(item.id), checked => {
        if (checked) fieldIds.add(item.id);
        else fieldIds.delete(item.id);
      }), node('div', 'pcm-persona-material-text', item.content));
      content.append(row);
    }
    content.append(node('h4', '', '世界书'));
    if (!loaded.books.length) content.append(node('p', '', '此角色没有可读取的世界书。'));
    for (const book of loaded.books) {
      const group = node('details');
      group.open = true;
      group.append(node('summary', '', book.name));
      for (const entry of book.entries) {
        const key = entryKey(book, entry), item = node('details');
        const row = node('div', 'pcm-persona-material-entry');
        item.append(node('summary', '', entry.name), node('div', 'pcm-persona-material-text', entry.content));
        const control = selectable('读取 ' + entry.name, entryIds.has(key), checked => {
          if (checked) entryIds.add(key);
          else entryIds.delete(key);
        });
        control.querySelector('input').setAttribute('aria-label', '读取 ' + entry.name);
        control.firstChild.hidden = true;
        row.append(control, item);
        group.append(row);
      }
      if (!book.entries.length) group.append(node('p', '', '此世界书没有条目。'));
      content.append(group);
    }
  });

  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    turn++;
    pending = false;
    sync();
    onStateChange();
    trigger?.focus();
  });
  enabled.addEventListener('change', () => {
    sync();
    onChange();
  });
  const actionRow = node('div', 'pcm-persona-actions pcm-persona-material-actions');
  const chooseField = field('选择角色卡', choose);
  chooseField.classList.add('pcm-persona-material-character');
  actionRow.append(chooseField, configure);
  const enabledField = field('读取角色卡', enabled);
  enabledField.classList.add('pcm-persona-material-check');
  details.append(node('summary', '', '材料设置'), enabledField, actionRow, status);
  sync();
  return {
    element: details,
    get enabled() { return enabled.checked; },
    get pending() { return pending; },
    capture() {
      if (!enabled.checked || !loaded) return null;
      const fields = loaded.fields.filter(item => fieldIds.has(item.id));
      const books = loaded.books.map(book => ({
        name: book.name,
        entries: book.entries.filter(entry => entryIds.has(entryKey(book, entry)))
          .map(({ id, name, content }) => ({ id, name, content }))
      })).filter(book => book.entries.length);
      return fields.length || books.length ? { id: loaded.id, name: loaded.name, fields, books } : null;
    },
    destroy() {
      turn++;
      dialog.remove();
    }
  };
}
