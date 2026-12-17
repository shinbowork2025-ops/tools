import fs from 'node:fs';
import vm from 'node:vm';

const workerPath = 'tools/pesticide-search/js/full-data-worker.js';
const dataPath = 'tools/pesticide-search/js/data.js';
const workerSource = fs.readFileSync(workerPath, 'utf8');
const dataSource = fs.readFileSync(dataPath, 'utf8');
const posted = [];
let messageHandler;

const context = {
  console,
  addEventListener(type, handler) {
    if (type === 'message') messageHandler = handler;
  },
  postMessage(message) {
    posted.push(message);
  }
};
context.self = context;
context.importScripts = source => {
  if (source !== 'data.js') throw new Error(`予期しないWorker依存: ${source}`);
  vm.runInContext(dataSource, context, { filename: dataPath, timeout: 120000 });
};
vm.createContext(context);
vm.runInContext(workerSource, context, { filename: workerPath, timeout: 120000 });

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log(`OK  ${message}`);
}

const ready = posted.shift();
assert(ready?.type === 'READY', 'Workerが索引準備完了を通知');
assert(ready.productCounts.length > 100, '全農薬の商品索引を作成');
assert(ready.cropCounts.length > 100, '全農薬の作物索引を作成');
assert(typeof messageHandler === 'function', 'Workerの検索受付を登録');

const [productName, productCount] = ready.productCounts.find(([, count]) => count > 1);
messageHandler({ data: { id: 1, type: 'PRODUCT', name: productName } });
const productResult = posted.shift();
assert(productResult.id === 1 && productResult.rows.length === productCount, '農薬名検索が該当行だけを返す');
assert(productResult.rows.every(row => row[3] === productName), '農薬名検索結果を分離');

const [cropName, cropCount] = ready.cropCounts.find(([, count]) => count > 1);
messageHandler({ data: { id: 2, type: 'CROP', name: cropName } });
const cropResult = posted.shift();
assert(cropResult.id === 2 && cropResult.rows.length === cropCount, '作物検索が該当行だけを返す');

// 作物検索では同じグループでも、同等品判定には括弧内の条件まで含める。
function sampleRow(id, crop) {
  return [id, '用途', '種類', `商品${id}`, '登録者', crop, '対象', '', '', '', '', '', '', ''];
}
const samples = [
  sampleRow('1', '作物(品種Aを除く)'),
  sampleRow('2', '作物(品種Aを除く)'),
  sampleRow('3', '作物(品種Bを除く)'),
  sampleRow('4', '作物')
];
vm.runInNewContext(workerSource, { self: context, DATA: samples, importScripts() {} }, { filename: workerPath });
const sampleReady = posted.shift();
assert(sampleReady.cropCounts.length === 1 && sampleReady.cropCounts[0][1] === samples.length, '作物検索では括弧内の条件をまとめる');
messageHandler({ data: { id: 3, type: 'PRODUCT', name: '商品1' } });
const { equivalents } = posted.shift();
assert(equivalents.some(row => row[0] === '2'), '同じ除外条件の別商品を同等品候補に含める');
assert(!equivalents.some(row => row[0] === '3' || row[0] === '4'), '除外条件が異なる商品や条件のない商品を同等品候補から外す');

console.log('全農薬Workerの分離索引・検索検査に成功');
