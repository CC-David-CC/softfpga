import './workspace.css';

const sourceTypes = ['.v', '.cst', '.pcf'];
const exportTypes = [...sourceTypes, '.vg'];
const revision = /^[a-f0-9]{64}$/;
const disallowedName = /[\\/:\u0000-\u001f]/;
const basename = path => path.split('/').at(-1);

function leafName(value) {
  if (!value || value === '.' || value === '..' || disallowedName.test(value)) throw Error('Enter a valid file name.');
  return value;
}

function pathInFiles(value, folder = false) {
  if (typeof value !== 'string') throw Error('Choose a location in My files.');
  const path = value.replace(/^(?:(?:webos|browser):)?\//, '');
  if (folder && !path) return path;
  path.split('/').forEach(leafName);
  if (path === '.app' || path.startsWith('.app/')) throw Error('Choose a location outside app settings.');
  if (!folder && !sourceTypes.some(ext => path.toLowerCase().endsWith(ext))) {
    throw Error('Choose a Verilog (.v) or pin constraints (.cst or .pcf) file.');
  }
  return path;
}

export function mount(host) {
  const owner = host.storage.workspaceOwner();
  const session = host.session();
  const lifetime = new AbortController();
  const signal = AbortSignal.any([lifetime.signal, host.signal]);
  const element = document.createElement('section');
  element.className = 'window-content softfpga-workspace';
  const frame = document.createElement('iframe');
  frame.title = 'Virtual FPGA Board editor';
  const footer = document.createElement('footer');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.textContent = 'Starting Virtual FPGA Board…';
  const notices = document.createElement('a');
  notices.href = new URL('./legal/NOTICES.txt', import.meta.url).href;
  notices.target = '_blank';
  notices.rel = 'noopener';
  notices.textContent = 'Source and licenses';
  footer.append(status, notices);
  element.append(frame, footer);

  const connected = Promise.withResolvers();
  const timer = setTimeout(() => connected.reject(Error('The FPGA editor took too long to start.')), 30000);
  connected.promise.catch(() => {});
  signal.addEventListener('abort', () => connected.reject(signal.reason), {once: true});
  let context, editor, bound, releaseWriter;
  let transferring = false;

  function workspace() {
    if (signal.aborted || owner !== host.storage.workspaceOwner() || session !== host.session() || !context?.valid()) {
      throw new DOMException('This Files workspace ended.', 'AbortError');
    }
    if (transferring) throw Error('Files are being transferred.');
    return context.files;
  }

  function report(message) {
    if (!signal.aborted) status.textContent = message;
  }

  async function read(path, expected) {
    const {data, sha256} = await workspace().read(path, {signal});
    workspace();
    if (!revision.test(sha256)) throw Error('Files returned an invalid revision.');
    if (expected && expected !== sha256) throw Error('The file changed. Open its current revision from Files.');
    return {path, name: basename(path), sha256, text: new TextDecoder('utf-8', {fatal: true}).decode(data)};
  }

  async function chooseName(name, ext, title) {
    workspace();
    const suggestion = name.toLowerCase().endsWith(ext.toLowerCase()) ? name : name.replace(/\.[^.]*$/, '') + ext;
    const value = await host.ui.prompt('File name', {title, value: suggestion, confirmLabel: 'Continue', signal});
    workspace();
    if (value == null) return null;
    const leaf = leafName(value.trim());
    const suffix = exportTypes.find(type => leaf.toLowerCase().endsWith(type));
    if (suffix && suffix !== ext.toLowerCase()) throw Error('Use the ' + ext + ' extension for this file.');
    return suffix ? leaf : leaf + ext;
  }

  function confirm(message) {
    workspace();
    return host.ui.confirm(message, {title: 'Unsaved changes', confirmLabel: 'Discard changes',
      cancelLabel: 'Keep editing', danger: true, signal});
  }

  frame.softfpgaFiles = {
    connect(value) {
      editor = value;
      connected.resolve();
    },
    status: report,
    confirm,
    bind(file) {
      workspace();
      const path = file?.path ?? null;
      const sha256 = file?.sha256 ?? null;
      if (bound?.path === path && bound?.sha256 === sha256 || !bound && !path) return;
      host.desktop.updateAccountFileBinding(host.w, {owner, path, sha256});
      bound = file;
    },
    async pick() {
      workspace();
      const selected = await host.storage.pickWorkspaceFile({extensions: sourceTypes, signal});
      return selected == null ? null : read(pathInFiles(selected));
    },
    rename: (name, ext) => chooseName(name, ext, 'Rename FPGA file'),
    async save({name, text, ext, current}) {
      if (typeof text !== 'string' || !exportTypes.includes(ext.toLowerCase())) throw Error('Choose an FPGA editor tab.');
      workspace();
      let path = current?.path;
      if (!path) {
        const folder = await host.storage.pickWorkspaceFile({foldersOnly: true, signal});
        if (folder == null) return null;
        const base = pathInFiles(folder, true);
        const chosen = await chooseName(name, ext, 'Save FPGA file');
        if (chosen == null) return null;
        path = base ? base + '/' + chosen : chosen;
      }
      let result;
      try {
        result = await workspace().write(path, new TextEncoder().encode(text), current?.sha256 ?? null, {signal});
      } catch (error) {
        if (error.status !== 409) throw error;
        throw Error(current ? 'This file changed in Files. Use Save As to keep both versions.' :
          'A file already has that name. Choose another name.');
      }
      workspace();
      if (!revision.test(result.sha256)) throw Error('Files did not confirm the save.');
      return {path, name: basename(path), sha256: result.sha256};
    },
  };

  const ready = (async () => {
    context = await host.storage.workspaceFileContext();
    if (context.owner !== owner) throw Error('The FPGA editor belongs to another Files workspace.');
    workspace();
    const launch = host.w.launchContext;
    frame.src = new URL('./native/index.html', import.meta.url).href;
    await connected.promise;
    workspace();
    releaseWriter = context.registerFileWriter?.(async () => {
      const {dirty, pending} = editor.state();
      if (dirty || pending) throw Error('Finish saving the FPGA files before transferring Files.');
      transferring = true;
      frame.inert = true;
      return () => { frame.inert = false; transferring = false; };
    });
    if (launch) {
      if (launch.storage !== 'account' || launch.owner !== owner) throw Error('Open the FPGA file from My files.');
      await editor.load(await read(pathInFiles(launch.path), launch.restore ? undefined : launch.sha256));
    } else {
      report('Open or save the Verilog and pin constraints tabs individually.');
    }
  })().finally(() => clearTimeout(timer));
  ready.catch(error => report(error.message));

  window.addEventListener('beforeunload', event => {
    const state = editor?.state();
    if (!state?.dirty && !state?.pending) return;
    event.preventDefault();
    event.returnValue = '';
  }, {signal});

  return {
    element,
    ready,
    focus: () => frame.focus(),
    async requestClose() {
      const state = editor?.state();
      if (state?.pending || transferring) {
        report('Finish the file operation before closing Virtual FPGA Board.');
        return false;
      }
      return !state?.dirty || confirm('Discard unsaved FPGA files?');
    },
    dispose() {
      lifetime.abort();
      releaseWriter?.();
    },
  };
}
