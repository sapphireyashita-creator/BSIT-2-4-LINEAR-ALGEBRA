const $ = (id) => document.getElementById(id);

const SCREENS = [
  'startScreen',
  'calculatorScreen',
  'loadingScreen',
  'initialMatrixScreen',
  'stepScreen',
  'rrefScreen',
  'solutionScreen',
  'deliveringScreen',
  'endScreen',
];

function showScreen(id) {
  SCREENS.forEach((name) => {
    const screen = $(name);
    if (screen) screen.classList.toggle('hidden', name !== id);
  });
}

const MIN_LOADING_MS = 3000;   
const DELIVERING_MS = 4000;    

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const state = {
  matrix: [],         
  steps: [],          
  rref: [],          
  augmented: false,   
  system: null,       
  stepIndex: 0,
  currentDetail: [],  
};

async function computeRref(matrix, augmented) {
  const res = await fetch('/api/rref', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matrix, augmented }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'SERVER ERROR');
  return data;
}

const startScreen = $('startScreen');

$('startBtn')?.addEventListener('click', () => {
  const btn = $('startBtn');
  btn.disabled = true;
  startScreen.style.transition = 'opacity 0.5s ease';
  startScreen.style.opacity = '0';

  setTimeout(() => {
    showScreen('calculatorScreen');
    startScreen.style.opacity = '';
    btn.disabled = false;
  }, 500);
});

const rowsInput = $('rowsInput');
const colsInput = $('colsInput');
const matrixGrid = $('matrixGrid');
const monitorOutput = $('monitorOutput');

const MAX_DIM = 8;
const clampDim = (value) => Math.min(MAX_DIM, Math.max(1, parseInt(value, 10) || 1));

const ENTRY_RE = /^[+-]?(\d+\.?\d*|\.\d+)(\/[+-]?(\d+\.?\d*|\.\d+))?$/;

function isValidEntry(text) {
  if (text === '') return true;            
  if (!ENTRY_RE.test(text)) return false;
  const parts = text.split('/');
  if (parts.length === 2 && Number(parts[1]) === 0) return false;  
  return true;
}

function findInvalidCell() {
  return [...matrixGrid.querySelectorAll('.matrix-cell')]
    .find((cell) => !isValidEntry(cell.value.trim())) || null;
}

function setMonitor(text, isError = false) {
  if (!monitorOutput) return;
  const div = document.createElement('div');
  div.className = isError ? 'monitor-placeholder monitor-error' : 'monitor-placeholder';
  div.textContent = text;
  monitorOutput.replaceChildren(div);
}

function buildMatrixInputs() {
  const rows = clampDim(rowsInput.value);
  const cols = clampDim(colsInput.value);

  rowsInput.value = rows;
  colsInput.value = cols;

  matrixGrid.style.setProperty('--rows', rows);
  matrixGrid.style.setProperty('--cols', cols);

  matrixGrid.innerHTML = '';
  matrixGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const input = document.createElement('input');
      input.type = 'text';
      input.autocomplete = 'off';
      input.maxLength = 12;
      input.className = 'pill-input matrix-cell';
      input.dataset.row = r;
      input.dataset.col = c;
      input.addEventListener('input', () => {
        input.classList.remove('invalid');
        if (monitorOutput.querySelector('.monitor-error')) setMonitor('READY FOR MATRIX...');
      });
      matrixGrid.appendChild(input);
    }
  }
}

function readMatrix() {
  const rows = clampDim(rowsInput.value);
  const cols = clampDim(colsInput.value);
  const cells = matrixGrid.querySelectorAll('.matrix-cell');

  const matrix = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const raw = cells[r * cols + c].value.trim();
      row.push(raw === '' ? '0' : raw);   // blank cell counts as 0
    }
    matrix.push(row);
  }
  return matrix;
}

[rowsInput, colsInput].forEach((box) => {
  const prop = box === rowsInput ? '--rows' : '--cols';
  const currentSize = () => matrixGrid.style.getPropertyValue(prop);

  box.addEventListener('input', () => {
    if (box.value === '') return;             

    const size = Number(box.value);
    if (size < 1 || size > MAX_DIM) {
      setMonitor('INVALID! ENTER 1 TO 8 ONLY.', true);
      box.value = currentSize();              
      box.select();
      return;
    }

    buildMatrixInputs();
    setMonitor('READY FOR MATRIX...');
  });

  box.addEventListener('blur', () => {
    if (box.value === '') box.value = currentSize();
  });

  box.addEventListener('focus', () => box.select());
});

function clearInputs() {
  matrixGrid.querySelectorAll('.matrix-cell').forEach((cell) => {
    cell.value = '';
    cell.classList.remove('invalid');
  });
  setMonitor('READY FOR MATRIX...');
}

$('resetBtn')?.addEventListener('click', clearInputs);

function renderBoardGrid(container, matrix, augmented = false) {
  if (!container) return;

  const rows = matrix.length || 1;
  const cols = matrix[0]?.length || 1;

  container.style.setProperty('--rows', rows);
  container.style.setProperty('--cols', cols);
  container.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;

  container.innerHTML = '';

  matrix.forEach((row) => {
    row.forEach((value, c) => {
      const cell = document.createElement('div');
      cell.className = 'board-pill';

      if (augmented && cols > 1 && c === cols - 1) cell.classList.add('const-col');
      cell.textContent = value;
      container.appendChild(cell);
    });
  });
}

function fillDetail(lines) {
  const box = $('stepDetailText');
  box.replaceChildren();
  lines.forEach((line) => {
    const p = document.createElement('p');
    p.textContent = line;
    box.appendChild(p);
  });
}

function renderStepView(index) {
  const step = state.steps[index];
  if (!step) return;

  $('stepTitle').textContent = step.title;
  $('stepSubtitle').textContent = step.subtitle;
  $('stepOp').innerHTML = step.opHtml;
  renderBoardGrid($('stepMatrixGrid'), step.matrix, state.augmented);

  state.currentDetail = step.detail || [];
  fillDetail([]);
  $('stepDetail').classList.add('hidden');
  $('stepWhyBtn').textContent = 'HOW?';
  $('stepWhyBtn').style.visibility = state.currentDetail.length ? 'visible' : 'hidden';

  const isLast = index === state.steps.length - 1;
  $('stepBackBtn').innerHTML = index === 0 ? '&larr; INITIAL' : '&larr; BACK';
  $('stepNextBtn').innerHTML = isLast ? 'RREF &rarr;' : 'NEXT &rarr;';
}

function showRref() {
  renderBoardGrid($('rrefMatrixGrid'), state.rref, state.augmented);

  $('rrefEndBtn').innerHTML = state.system ? 'SOLUTION &rarr;' : 'END &rarr;';
  showScreen('rrefScreen');
}

function showStep(index) {
  state.stepIndex = index;
  renderStepView(index);
  showScreen('stepScreen');
}

function setTextWithSubscripts(el, text) {
  text.split(/(x\d+)/).forEach((part) => {
    if (/^x\d+$/.test(part)) {
      el.appendChild(document.createTextNode('x'));
      const sub = document.createElement('sub');
      sub.textContent = part.slice(1);
      el.appendChild(sub);
    } else if (part) {
      el.appendChild(document.createTextNode(part));
    }
  });
}

function showSolution() {
  const box = $('solutionBox');
  box.replaceChildren();

  const head = document.createElement('p');
  head.className = 'solution-status';
  setTextWithSubscripts(head, state.system.headline);
  box.appendChild(head);

  state.system.lines.forEach((line) => {
    const p = document.createElement('p');
    p.className = 'solution-line';
    setTextWithSubscripts(p, line);
    box.appendChild(p);
  });

  showScreen('solutionScreen');
}

async function startDelivery() {
  showScreen('deliveringScreen');
  await wait(DELIVERING_MS);
  showScreen('endScreen');
}

let computing = false;

$('computeBtn')?.addEventListener('click', async () => {
  if (computing) return;


  const cells = [...matrixGrid.querySelectorAll('.matrix-cell')];
  if (cells.every((cell) => cell.value.trim() === '')) {
    setMonitor('NO INPUT! PLEASE ENTER YOUR MATRIX.', true);
    cells[0].focus();
    return;
  }

  const bad = findInvalidCell();
  if (bad) {
    bad.classList.add('invalid');
    bad.focus();
    setMonitor('INVALID ENTRY. TRY 3, 0.5 OR 1/2', true);
    return;
  }

  const augmented = $('augCheck').checked;
  if (augmented && clampDim(colsInput.value) < 2) {
    setMonitor('SYSTEM NEEDS 2+ COLUMNS', true);
    return;
  }

  computing = true;
  state.matrix = readMatrix();
  state.augmented = augmented;
  showScreen('loadingScreen');

  try {
    const [result] = await Promise.all([
      computeRref(state.matrix, augmented),
      wait(MIN_LOADING_MS),
    ]);

    state.steps = result.steps;
    state.rref = result.rref;
    state.system = result.system || null;

    renderBoardGrid($('initialMatrixGrid'), state.matrix, state.augmented);
    showScreen('initialMatrixScreen');
  } catch (err) {
    console.error(err);
    setMonitor(err.message || 'OOPS! TRY AGAIN', true);
    showScreen('calculatorScreen');
  } finally {
    computing = false;
  }
});

$('initialNextBtn')?.addEventListener('click', () => {
  if (state.steps.length === 0) showRref();
  else showStep(0);
});

$('stepBackBtn')?.addEventListener('click', () => {
  if (state.stepIndex > 0) showStep(state.stepIndex - 1);
  else showScreen('initialMatrixScreen');
});

$('stepWhyBtn')?.addEventListener('click', () => {
  const box = $('stepDetail');
  const btn = $('stepWhyBtn');
  const opening = box.classList.contains('hidden');

  if (opening) fillDetail(state.currentDetail);
  box.classList.toggle('hidden', !opening);
  btn.textContent = opening ? 'HIDE' : 'HOW?';
});

$('stepNextBtn')?.addEventListener('click', () => {
  if (state.stepIndex < state.steps.length - 1) showStep(state.stepIndex + 1);
  else showRref();
});

$('rrefBackBtn')?.addEventListener('click', () => {
  if (state.steps.length === 0) showScreen('initialMatrixScreen');
  else showStep(state.steps.length - 1);
});

$('rrefEndBtn')?.addEventListener('click', () => {
  if (state.system) showSolution();
  else startDelivery();
});

$('solutionBackBtn')?.addEventListener('click', showRref);
$('solutionEndBtn')?.addEventListener('click', startDelivery);

$('tryAgainBtn')?.addEventListener('click', () => {
  clearInputs();
  showScreen('calculatorScreen');
});

$('quitBtn')?.addEventListener('click', () => {
  showScreen('startScreen');
});

buildMatrixInputs();