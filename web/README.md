# Virtual FPGA Board in WebOS

The WebOS launcher opens the softfpga editor and its teaching board. The
browser runs Yosys, the FPGA model and schematic layout locally. The app reads
and saves the active Verilog or constraints tab through the current Files
workspace. Keep each design's `.v` and `.cst` or `.pcf` together in Files and open
them individually. Save As creates a new file. Revision-checked Save updates
a file opened or created by this editor.

The build requires Python 3.11 or later, Node and npm. Run these commands from
the softfpga repository with an empty build parent directory.

```sh
npm ci --prefix web --ignore-scripts --no-audit --no-fund
curl -fL https://registry.npmjs.org/@yowasp/yosys/-/yosys-0.66.1164.tgz -o /tmp/yosys-0.66.1164.tgz
curl -fL https://registry.npmjs.org/elkjs/-/elkjs-0.3.0.tgz -o /tmp/elkjs-0.3.0.tgz
python3 web/prepare-webos.py \
  --yosys /tmp/yosys-0.66.1164.tgz --elk /tmp/elkjs-0.3.0.tgz \
  --output build/webos/softfpga
```

Use `build/webos` as `source` with `apps` set to `["softfpga"]` in the
WebOS app builder configuration. The prepared directory includes the mount
entry, native editor, engine assets and a complete app asset manifest.
The source and license references are in [NOTICES.txt](legal/NOTICES.txt).
