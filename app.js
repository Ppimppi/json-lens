'use strict';

const $ = (id) => document.getElementById(id);
const source = $('source');
const output = $('output');
const search = $('search');
const actions = ['copy', 'pretty', 'compact', 'download'];
let parsed;
let leaves = [];
let ready = false;
const MAX_BYTES = 1024 * 1024;
const SAMPLE = {
  success: true,
  user: { id: 101, name: 'Developer', active: true, tags: ['frontend', 'API'] },
  projects: [{ title: 'JSON Lens', progress: 100 }, { title: 'Next Project', progress: 35 }],
  error: null
};

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

// JSON 경로는 일반 키에 점 표기, 특수 키에는 대괄호 표기를 사용한다.
function childPath(path, key, isArray) {
  if (isArray) return `${path}[${key}]`;
  return /^[A-Za-z_$][\w$]*$/.test(key)
    ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

// 반복문으로 구조를 순회하여 최하위 필드 및 최대 깊이를 계산한다.
function inspect(value) {
  const stack = [{ value, path: '$', depth: 0 }];
  const result = [];
  let maxDepth = 0;
  while (stack.length) {
    const node = stack.pop();
    const type = typeOf(node.value);
    maxDepth = Math.max(maxDepth, node.depth);
    if (type === 'object' || type === 'array') {
      const entries = Object.entries(node.value);
      if (entries.length) {
        for (let i = entries.length - 1; i >= 0; i--) {
          const [key, child] = entries[i];
          stack.push({ value: child, path: childPath(node.path, key, type === 'array'), depth: node.depth + 1 });
        }
        continue;
      }
    }
    result.push({ path: node.path, type, value: JSON.stringify(node.value) });
  }
  return { leaves: result, maxDepth };
}

function status(message, kind = '') {
  $('status').textContent = message;
  $('status').className = `status ${kind}`;
}

function updateSize() {
  const size = new TextEncoder().encode(source.value).length;
  $('bytes').textContent = size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`;
  return size;
}

function resetResult() {
  ready = false;
  parsed = undefined;
  leaves = [];
  output.value = '';
  search.value = '';
  search.disabled = true;
  actions.forEach(id => { $(id).disabled = true; });
  ['validity', 'fields', 'depth'].forEach(id => { $(id).textContent = '—'; });
  $('validity').className = '';
  renderRows();
}

function renderRows() {
  const body = $('rows');
  body.replaceChildren();
  const term = search.value.trim().toLowerCase();
  const filtered = leaves.filter(row => [row.path, row.type, row.value].some(item => item.toLowerCase().includes(term)));
  const visible = filtered.slice(0, 1000);
  if (!visible.length) {
    const td = body.insertRow().insertCell();
    td.colSpan = 3;
    td.className = 'empty';
    td.textContent = ready ? '검색 결과가 없습니다.' : '분석할 데이터가 없습니다.';
  }
  // 사용자 입력을 HTML로 해석하지 않도록 textContent만 사용한다.
  const fragment = document.createDocumentFragment();
  for (const row of visible) {
    const tr = document.createElement('tr');
    const path = tr.insertCell(); path.textContent = row.path;
    const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = row.type;
    tr.insertCell().append(tag);
    tr.insertCell().textContent = row.value;
    fragment.append(tr);
  }
  body.append(fragment);
  $('count').textContent = ready
    ? `${filtered.length.toLocaleString()}개 검색 / 전체 ${leaves.length.toLocaleString()}개${filtered.length > 1000 ? ' · 처음 1,000개 표시' : ''}`
    : '최하위 필드와 빈 객체·배열을 표시합니다.';
}

function analyze(save = false) {
  resetResult();
  if (updateSize() > MAX_BYTES) {
    status('1 MB 이하의 JSON만 분석할 수 있습니다.', 'error'); return;
  }
  if (!source.value.trim()) {
    status('JSON 데이터를 입력해 주세요.', 'error'); return;
  }
  try {
    parsed = JSON.parse(source.value);
  } catch (error) {
    $('validity').textContent = 'INVALID';
    $('validity').className = 'error';
    status(`JSON 문법 오류: ${error.message}`, 'error'); return;
  }
  try {
    // JSON.stringify의 범위를 벗어나는 깊은 구조나 숫자 오버플로를 처리한다.
    const formatted = JSON.stringify(parsed, (key, value) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('표현 범위를 벗어난 숫자가 포함되어 있습니다.');
      return value;
    }, 2);
    const result = inspect(parsed);
    leaves = result.leaves;
    output.value = formatted;
    ready = true;
    $('validity').textContent = 'VALID';
    $('validity').className = 'success';
    $('fields').textContent = leaves.length.toLocaleString();
    $('depth').textContent = result.maxDepth;
    search.disabled = false;
    actions.forEach(id => { $(id).disabled = false; });
    renderRows();
    status('분석 완료. 아래 탐색기에서 필드 경로와 값을 검색할 수 있습니다.', 'success');
    if (save === true) window.Toolkit?.record({source:source.value,output:output.value,meta:{fields:leaves.length,depth:result.maxDepth}});
  } catch (error) {
    resetResult();
    status(`JSON 문법은 유효하지만 처리할 수 없습니다: ${error.message}`, 'error');
  }
}

$('analyze').addEventListener('click', () => analyze(true));
$('sample').addEventListener('click', () => { source.value = JSON.stringify(SAMPLE); analyze(); });
$('clear').addEventListener('click', () => { source.value = ''; resetResult(); updateSize(); status('JSON을 입력한 뒤 분석하기를 눌러 주세요.'); source.focus(); });
source.addEventListener('input', () => { resetResult(); updateSize(); status('입력이 변경되었습니다. 다시 분석해 주세요.'); });
source.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); analyze(true); } });
search.addEventListener('input', renderRows);
$('pretty').addEventListener('click', () => { if (ready) output.value = JSON.stringify(parsed, null, 2); });
$('compact').addEventListener('click', () => { if (ready) output.value = JSON.stringify(parsed); });
$('copy').addEventListener('click', async () => {
  if (!ready) return;
  try { await navigator.clipboard.writeText(output.value); status('정렬 결과를 복사했습니다.', 'success'); }
  catch { output.focus(); output.select(); status('자동 복사를 사용할 수 없습니다. 선택된 내용을 직접 복사해 주세요.'); }
});
$('download').addEventListener('click', () => {
  if (!ready) return;
  const url = URL.createObjectURL(new Blob([output.value], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = 'json-lens.json';
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
updateSize();


window.toolAdapter={restore(r){source.value=r.source;analyze(false);},labels:["Source JSON","Formatted JSON"]};
