// Appended to the upstream module by prepare-webos.py.
const webosFrame = window.frameElement;
const webosFiles = webosFrame?.softfpgaFiles;

if (webosFiles) {
  const editable = ['verilog', 'cst'];
  const files = new Map();
  const clean = new Map();
  const editor = document.getElementById('editor');
  document.getElementById('show-fpga-board').addEventListener('click', () => {
    document.querySelector('.col-board').scrollIntoView({block: 'start'});
  });
  document.getElementById('show-fpga-editor').addEventListener('click', () => {
    document.querySelector('.toolbar').scrollIntoView({block: 'start'});
  });
  const resetEditor = window.newFile;
  const selectTab = window.setMode;
  const changeBoard = window.setBoard;
  const edit = window.onEdit;
  const boundFile = () => files.get(mode);
  let pending = false;

  function remember(tab) {
    clean.set(tab, buf[tab]);
  }

  function dirty(tab) {
    return buf[tab] !== clean.get(tab) || (files.has(tab) && files.get(tab).name !== fnBuf[tab]);
  }

  function state() {
    syncBuf();
    return {dirty: editable.some(dirty), pending};
  }

  function bindActive() {
    const file = boundFile();
    webosFiles.bind(file?.name === fnBuf[mode] ? file : null);
  }

  function snapshot() {
    syncBuf();
    return editable.map(tab => [buf[tab], fnBuf[tab]]);
  }

  async function confirmReplace(tabs, message) {
    const before = snapshot();
    if (tabs.some(dirty) && !await webosFiles.confirm(message)) return false;
    const after = snapshot();
    if (before.some(([text, name], index) => text !== after[index][0] || name !== after[index][1])) {
      throw Error('A file changed while you were choosing. Try again.');
    }
    return true;
  }

  async function fileAction(action) {
    if (pending) return;
    pending = true;
    try {
      await action();
    } catch (error) {
      if (error.name !== 'AbortError') {
        webosFiles.status(error.message);
        log(error.message, 'err');
      }
    } finally {
      pending = false;
    }
  }

  function invalidate(tab) {
    detachEmu();
    laForgetPins();
    if (tab === 'verilog') {
      synthNl = null;
      window.__lastNetlist = null;
      synSetSource(null);
    }
    setNext(synthNl ? 'pnr' : 'synth');
  }

  async function load(file, replace = true) {
    const tab = file.name.toLowerCase().endsWith('.v') ? 'verilog' : 'cst';
    if (replace && !await confirmReplace([tab], 'Discard unsaved changes to ' + fnBuf[tab] + '?')) return;
    syncBuf();
    invalidate(tab);
    buf[tab] = file.text;
    fnBuf[tab] = file.name;
    files.set(tab, file);
    mode = tab;
    editor.value = file.text;
    remember(tab);
    renderTabs();
    updateLineNums();
    bindActive();
    webosFiles.status('Opened ' + file.name + ' from Files.');
  }

  function save(asCopy = false) {
    return fileAction(async () => {
      syncBuf();
      const tab = mode;
      const name = fnBuf[tab];
      const text = buf[tab];
      const ext = tab === 'cst' ? name.match(/\.(cst|pcf)$/i)?.[0] ?? board.cstExt
        : tab === 'netlist' && name.endsWith('.vg') ? '.vg' : '.v';
      const current = files.get(tab);
      const same = !asCopy && current?.name === name;
      const file = await webosFiles.save({name, text, ext, current: same ? current : null});
      if (!file) return;
      if (tab !== 'netlist') {
        syncBuf();
        files.set(tab, file);
        clean.set(tab, text);
        fnBuf[tab] = file.name;
        renderTabs();
        bindActive();
      }
      webosFiles.status('Saved ' + file.name + ' in Files.');
    });
  }

  window.openFile = () => fileAction(async () => {
    const file = await webosFiles.pick();
    if (file) await load(file);
  });
  window.saveFile = () => save();
  window.saveCopy = () => save(true);
  window.setMode = tab => {
    selectTab(tab);
    bindActive();
  };
  window.onEdit = () => {
    syncBuf();
    edit();
    if (emu || mode === 'verilog' && synthNl) invalidate(mode);
    bindActive();
  };
  window.renameFile = tab => fileAction(async () => {
    const name = await webosFiles.rename(fnBuf[tab], tab === 'cst' ? board.cstExt : '.v');
    if (name) {
      fnBuf[tab] = name;
      renderTabs();
      bindActive();
    }
  });
  window.newFile = () => fileAction(async () => {
    if (!await confirmReplace(editable, 'Discard unsaved changes and start a new design?')) return;
    resetEditor(true);
    files.clear();
    editable.forEach(remember);
    bindActive();
  });
  window.webosLoadExample = name => fileAction(async () => {
    if (!await confirmReplace(editable, 'Discard unsaved changes and open the example?')) return;
    loadExample(name);
    files.clear();
    // The example has its own two files and should be saved explicitly.
    clean.clear();
    bindActive();
  });
  window.setBoard = id => fileAction(async () => {
    const next = BOARDS[id];
    const select = document.getElementById('board-sel');
    select.value = board.id;
    if (!next || next === board) return;
    syncBuf();
    const replacingPins = !keepPinConstraints(next);
    if (replacingPins && !await confirmReplace(['cst'], 'Discard the unsaved pin constraints and switch board?')) return;
    changeBoard(id);
    if (replacingPins) {
      files.delete('cst');
      remember('cst');
    }
    bindActive();
  });

  editable.forEach(remember);
  document.getElementById('save-copy').hidden = false;
  webosFiles.connect({load: file => load(file, false), state});
}
