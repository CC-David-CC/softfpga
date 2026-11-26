#!/usr/bin/env python3
"""Prepare the upstream softfpga editor and verified Yosys package for WebOS."""

import argparse
import ast
import base64
import hashlib
import html
import json
from pathlib import Path
import re
import shutil
import subprocess
import tarfile

APP = Path(__file__).resolve().parent.parent
YOSYS_SHA512 = "RBHkEZMh/YFQESEPs+meeb2/9X1Y/F4AGsRJgQ4s6l10jNU6LjHYfPP4SGMkCRFYSsFBHbJQzoG88iin0MvIRA=="
ELK_SHA512 = "bcO8RCIssdly316ou76QLsiuu1NCLbhhZwK/iuOdKTyQzKdCeX7sdIJOUdSsjlIDB203TN4NBpTiq4ugmLjR+Q=="
NETLISTSVG_SHA256 = "105d62fae18bdc220e3f3bbbb75947ac3061ed92afe5023848d90756d88fcd8f"
YOSYS_FILES = (
    "bundle.js", "yosys-resources.0.tar", "yosys.core.wasm",
    "yosys.core2.wasm", "yosys.core3.wasm", "yosys.core4.wasm",
)


def source_for_workspace():
    markup = (APP / "index.html").read_text(encoding="utf-8")
    script = re.search(r'<script type="module">(.*?)</script>', markup, re.DOTALL)
    if script is None or len(re.findall(r"<script\b", markup)) != 1:
        raise ValueError("Expected the upstream single-file app.")
    code = script[1]
    markup = markup[:script.start()] + '<script type="module" src="./softfpga.mjs"></script>' + markup[script.end():]
    markup = re.sub(r'<link\b[^>]*https://fonts\.googleapis\.com[^>]*>\n?', "", markup)
    appearance = (APP / "web" / "appearance.css").read_text(encoding="utf-8")
    markup = replace_once(markup, "</head>", "<style>\n" + appearance + "</style>\n</head>")
    markup = replace_once(markup, '  <div class="tb-spacer"></div>',
        '  <button id="show-fpga-board" class="phone-section-link">Board</button>\n'
        '  <div class="tb-spacer"></div>')
    markup = replace_once(markup, '<span>FPGA Board</span>',
        '<span>FPGA Board</span><button id="show-fpga-editor" class="phone-section-link">Editor</button>')
    markup = replace_once(
        markup,
        '  <button onclick="saveFile()"><span class="tb-btn-icon">💾</span>Save</button>',
        '  <button onclick="saveFile()"><span class="tb-btn-icon">💾</span>Save</button>'
        '\n  <button id="save-copy" hidden onclick="saveCopy()">Save As</button>',
    )
    bindings = []

    def external_handler(match):
        event, expression = match.groups()
        expression = html.unescape(expression)
        call = re.fullmatch(r"(\w+)\((.*?)\)", expression)
        if call is None:
            raise ValueError(f"Unknown upstream event handler: {expression}")
        name, argument = call.groups()
        dynamic = argument == "this.value"
        args = [] if not argument or dynamic else [ast.literal_eval(argument)]
        identifier = f"data-webos-hook-{len(bindings)}"
        bindings.append([identifier, event, name, args, dynamic])
        return identifier + '=""'

    markup = re.sub(r'\bon(click|dblclick|input|change)="([^"]+)"', external_handler, markup)
    if re.search(r'\son[a-z]+\s*=', markup, re.IGNORECASE):
        raise ValueError("The viewer still has an inline event handler.")

    loader_start = code.index("// ---- download meter ")
    loader_end = code.index("async function compileVerilog", loader_start)
    local_yosys = '''
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const element = document.createElement('script');
    element.src = src;
    element.onload = resolve;
    element.onerror = () => reject(Error('Could not load ' + src));
    document.head.appendChild(element);
  });
}

async function loadYosys() {
  if (!yosysRun) {
    setStatus('compiling');
    log('Loading local Yosys ' + YOSYS_VERSION + '…', 'inf');
    const {runYosys} = await import('./yosys/bundle.js');
    yosysRun = runYosys;
  }
  return yosysRun;
}

'''
    code = code[:loader_start] + local_yosys + code[loader_end:]
    progress_start = code.index("      if (yosysFromPack)")
    progress_end = code.index("      progress(msg);", progress_start) + len("      progress(msg);")
    code = code[:progress_start] + "      progress('Starting Yosys… ' + sec + ' s');" + code[progress_end:]
    code = """import DOMPurify from './purify.es.mjs';
import {openSchematic} from './schematic-window.mjs';
""" + code
    code = replace_once(code, "window.newFile = function() {", "window.newFile = function(confirmed) {")
    code = replace_once(code, "if (dirty && !window.confirm", "if (dirty && !confirmed && !window.confirm")
    code = replace_once(code, "loadExample(k);", "(window.webosLoadExample || loadExample)(k);")
    pin_rule = (
        "buf.cst.trim() && buf.cst !== board.cstDefault && "
        "board.cstExt === next.cstExt && board.family === next.family"
    )
    code = replace_once(code, "window.setBoard = function(id) {", (
        "function keepPinConstraints(next) { return " + pin_rule + "; }\n"
        "window.setBoard = function(id) {"
    ))
    code = replace_once(code, "const keepPins = " + pin_rule + ";", "const keepPins = keepPinConstraints(next);")
    code = replace_once(code, "    const yj = await compileVerilog(src);", """    const sourceBoard = board;
    const yj = await compileVerilog(src, sourceBoard.family);
    syncBuf();
    if (buf.verilog.trim() !== src || board !== sourceBoard) {
      setStatus('ready');
      throw Error('Design or board changed during synthesis. Synthesize again.');
    }""")
    code = replace_once(code, "async function compileVerilog(src)", "async function compileVerilog(src, family)")
    code = replace_once(code, "SYN_SCRIPTS[board.family]", "SYN_SCRIPTS[family]")
    code = replace_once(code, "  area.innerHTML = res.svg;", """  area.replaceChildren(DOMPurify.sanitize(res.svg, {
    USE_PROFILES: {svg: true},
    FORBID_TAGS: ['a', 'image', 'foreignObject', 'animate', 'animateTransform', 'set'],
    RETURN_DOM_FRAGMENT: true,
  }));""")
    popup = code.index("  const page = ", code.index("window.synOpenWindow"))
    popup_end = code.index("\n}", popup)
    code = code[:popup] + """  if (!syn.svg || !openSchematic(syn.svg, title, res.stat)) {
    log('The browser blocked the new tab. Allow pop-ups for this page and try again.', 'warn');
  }""" + code[popup_end:]
    code = replace_once(code, '${net}</td>', '${synEsc(net)}</td>')
    code = replace_once(code, '${c.name}<tspan', '${synEsc(c.name)}<tspan')
    code = replace_once(code, ' data-ch="${c.name}"', '')
    code = replace_once(code, "${n||'const0'}</span>", "${synEsc(n||'const0')}</span>")
    code = replace_once(code, '${lut.comment}</span>', '${synEsc(lut.comment)}</span>')
    code += f"""
for (const [attribute, event, method, args, dynamic] of {json.dumps(bindings)}) {{
  const control = document.querySelector('[' + attribute + ']');
  control.addEventListener(event, () => window[method](...(dynamic ? [control.value] : args)));
}}
"""
    code += (APP / "web" / "editor-files.js").read_text(encoding="utf-8")
    return markup, code


def replace_once(code, before, after):
    if code.count(before) != 1:
        raise ValueError("Unexpected upstream source near " + before)
    return code.replace(before, after, 1)


def check_npm(source, expected):
    with source.open("rb") as stream:
        digest = base64.b64encode(hashlib.file_digest(stream, "sha512").digest()).decode("ascii")
    if digest != expected:
        raise ValueError(f"{source.name} must match the pinned npm distribution.")


def copy_package(source, files):
    with tarfile.open(source) as archive:
        for name, path in files.items():
            with archive.extractfile(name) as contents, path.open("wb") as destination:
                shutil.copyfileobj(contents, destination)


def copy_yosys(source, output):
    check_npm(source, YOSYS_SHA512)
    output.mkdir()
    copy_package(source, {"package/gen/" + name: output / name for name in YOSYS_FILES})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--yosys", type=Path, required=True)
    parser.add_argument("--elk", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    markup, code = source_for_workspace()
    args.output.mkdir(parents=True, exist_ok=False)
    native = args.output / "native"
    native.mkdir()
    copy_yosys(args.yosys, native / "yosys")
    check_npm(args.elk, ELK_SHA512)
    copy_package(args.elk, {"package/lib/elk.bundled.js": native / "elk.bundled.js"})
    (native / "index.html").write_text(markup, encoding="utf-8")
    (native / "softfpga.mjs").write_text(code, encoding="utf-8")
    resources = native / "yosys" / "yosys-resources.0.tar"
    resources.rename(resources.with_suffix(".data"))
    loader = resources.with_name("bundle.js")
    loader.write_text(replace_once(loader.read_text(encoding="utf-8"), resources.name, resources.with_suffix(".data").name), encoding="utf-8")
    bundle = APP / "netlistsvg.bundle.js"
    if hashlib.sha256(bundle.read_bytes()).hexdigest() != NETLISTSVG_SHA256:
        raise ValueError("netlistsvg must match the pinned upstream browser bundle.")
    web = APP / "web"
    subprocess.run(["node", web / "prepare-schematic.mjs", bundle, native / bundle.name], check=True)
    for name in ("schematic-window.mjs", "schematic-window.css"):
        shutil.copyfile(web / name, native / name)
    shutil.copyfile(web / "node_modules/dompurify/dist/purify.es.mjs", native / "purify.es.mjs")
    legal = args.output / "legal"
    shutil.copytree(web / "legal", legal)
    shutil.copyfile(web / "mount.mjs", args.output / "index.mjs")
    shutil.copyfile(web / "workspace.css", args.output / "workspace.css")
    assets = sorted(
        f.relative_to(args.output).as_posix()
        for folder in (native, legal)
        for f in folder.rglob("*")
        if f.is_file()
    )
    (args.output / "app.json").write_text(json.dumps({"assets": assets}, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
