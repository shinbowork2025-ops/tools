/** JAN複数リストの移行、作成上限、名前変更、削除を検査する。 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(join(root, 'tools/jan-scanner/js/list-store.js'), 'utf8');
const context = vm.createContext({ globalThis: {}, Date, Math });
vm.runInContext(source, context);
const store = context.globalThis.JanListStore;
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const migrated = store.normalizeState(null, [{ jan: '4901234567894', addedAt: '2026-06-26T00:00:00Z' }]);
assert(migrated.lists.length === 1, '旧データが1リストへ移行されない');
assert(migrated.lists[0].name === 'リスト1', '移行後の既定名が違う');
assert(migrated.lists[0].items[0].memo === '', '移行項目にメモ欄がない');

for (let index = 0; index < 5; index += 1) {
  assert(store.addList(migrated), '6個までリストを作成できない');
}
assert(migrated.lists.length === 6, 'リスト数が6にならない');
assert(store.addList(migrated) === null, '7個目のリストを作成できてしまう');

const active = store.getActiveList(migrated);
assert(store.renameList(migrated, active.id, '売場確認'), 'タブ名を変更できない');
assert(store.getActiveList(migrated).name === '売場確認', '変更したタブ名が保持されない');
assert(store.deleteList(migrated, active.id), 'リストを削除できない');
assert(migrated.lists.length === 5, '削除後のリスト数が違う');

console.log('OK  旧単一リストをリスト1へ移行');
console.log('OK  最大6リスト、名前変更、削除を確認');

// 複数タブで同じ保存領域を共有し、storageイベントが遅れた場合も検査する。
const app = await readFile(join(root, 'tools/jan-scanner/js/app.js'), 'utf8');
const consensus = await readFile(join(root, 'tools/jan-scanner/js/scan-consensus.js'), 'utf8');
const key = 'jan-scan-memo-v2';
const legacyKey = 'jan-scan-memo-v1';
const data = new Map();
let writes = 0;
const localStorage = {
  getItem: name => data.get(name) ?? null,
  setItem(name, value) { writes++; data.set(name, value); },
  removeItem: name => data.delete(name)
};
const savedItems = () => JSON.parse(data.get(key)).lists[0].items;

function openTab() {
  const elements = {};
  const timers = new Set();
  function element() {
    return {
      dataset: {}, classList: { add() {}, remove() {} },
      getContext() {}, append() {}, appendChild() {}, select() {}, setAttribute() {},
      addEventListener(name, callback) { this[name] = callback; },
      set id(value) { elements[value] = this; }
    };
  }
  const window = element();
  const document = {
    body: element(), createElement: element,
    getElementById(id) { return elements[id] ??= element(); }
  };
  const tab = vm.createContext({
    window, document, localStorage, navigator: {}, confirm: () => true,
    requestAnimationFrame() {},
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  });
  for (const script of [source, consensus, app]) vm.runInContext(script, tab);
  return {
    add(jan) { elements.manualInput.value = jan; elements.addBtn.click(); },
    memo(id, value) {
      const field = elements[`memo-${id}`];
      field.value = value;
      field.input();
    },
    flush() { for (const fn of [...timers]) { timers.delete(fn); fn(); } },
    close() { window.beforeunload?.(); window.pagehide?.(); },
    sync() { window.storage({ key }); },
    elements
  };
}

const first = openTab();
const idle = openTab();
const delayed = openTab();
assert(writes === 0, '未編集の起動で書き込みが発生した');
first.add('4901234567894');
const id = savedItems()[0].id;
const afterAdd = writes;
idle.close();
assert(writes === afterAdd && savedItems()[0]?.id === id, '未編集タブの終了で登録が失われた');
first.memo(id, '棚A');
delayed.add('4901087202812');
assert(savedItems().length === 2, '古いタブでの追加が既存の登録を消した');
first.close();
assert(savedItems().length === 2 && savedItems()[1].memo === '棚A', '終了時のメモ保存が別タブの追加と競合した');

const writer = openTab();
delayed.sync();
assert(delayed.elements[`memo-${id}`].value === '棚A', '別タブのメモが反映されない');
delayed.memo(id, '先に入力');
writer.memo(id, '先に保存');
writer.flush();
delayed.flush();
assert(savedItems()[1].memo === '先に保存', '古いメモの遅延保存が新しいメモを上書きした');
assert(delayed.elements.status.textContent.includes('別の画面'), 'メモの競合が通知されない');
writer.add('4902424431117');
delayed.elements.clearBtn.click();
assert(savedItems().length === 3, '古いタブで未確認の追加分まで削除できた');
console.log('OK  JANの複数タブでの追加・終了・メモ編集・削除の競合を確認');

data.clear();
data.set(legacyKey, JSON.stringify([{ jan: '4901234567894', memo: '移行前' }]));
openTab();
assert(!data.has(legacyKey) && savedItems()[0].memo === '移行前', '旧リストの実データが移行されない');
console.log('OK  JAN起動時は旧データの移行時だけ書き込み');
