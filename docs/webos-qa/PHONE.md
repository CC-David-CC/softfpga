# Virtual FPGA Board on the Galaxy S10+

Open **Electronics → Virtual FPGA Board**, then choose **Examples → gates**.
Tap **Synthesize** and **Place & Route**. The Yosys result has two inputs and
two outputs. Tap **Board** on a phone to put the switches and LEDs on screen.

On the softfpga teaching board, switch 0 is input A and switch 1 is input B.
LED 0 shows Sum and LED 1 shows Carry. Test both switches off, each switch
on by itself, and both on. Only Sum lights with one switch on. Only Carry
lights with both on. The switches are 36 by 44 CSS pixels on the S10+. Files status contrast
in the dark layout is 13.32:1.

![Both inputs on with the actual half-adder Carry LED lit](phone-carry.png)

## Save and reopen the two source files

1. Tap **Editor** to return to the source tabs. Edit the Verilog and tap
   **Save**. Enter a bare name to save a `.v` file in **My files**.
2. Switch to the constraints tab and save it with the same bare name.
   The teaching board uses `.cst`. iCEBreaker uses `.pcf`.
3. Close the app. In **My files**, select the Verilog file and choose
   **Open With… → Virtual FPGA Board**. The default Open action uses
   Text Editor for generic Verilog.
4. Use **Open** inside Virtual FPGA Board to restore the corresponding
   pin file in the same window. Synthesize and route again. After editing,
   use **Save** to update the original file.

![The editable pin constraints saved with the inferred suffix](phone-save.png)

The app saves the two editable inputs separately. Signed-in files are
available in a fresh browser session. Guests use temporary My files
within the current session.

## Verification and build

The physical S10+ used Chrome 158.0.8127.92 at about 411 CSS pixels wide.
Desktop Chromium 158.0.8127.36 replayed the flow at 820 and 1300 CSS pixels.
The isolated sessions verified exact Verilog and constraints bytes,
cancelled Open without losing edits, and reopened and resaved the design.
The original HDL was run through actual Yosys and the virtual board.
The phone covered four of ten workflow groups. Desktop covered eight:
the same synthesis, pin placement, LED and editable Files workflows,
plus the Blink clock, logic analyzer trace and marker, Verilog netlist
export, and iCEBreaker PCF save and reopen. Schematic inspection and
the Tang Nano simulation workflow remain queued.

The WebOS build instructions and pinned npm inputs are in the
[build guide](../../web/README.md). The release retains the verified
Yosys, logic engine and schematic dependencies. The wrapper and prepared
app were rebuilt and compared against the retained payloads.

Runtime revision `0fc6de7ef384d294e75b4375a709f0aa649c6217` is live in
viewer `6cf99fdb32864e042400c0a0ff5a6a91a4ff1098062b763253771ab1509933eb`.
All 45 changed paths matched over HTTPS. The hosted S10+ guest exercised the
same half-adder truth table, saved both files, reopened them and checked
the LED after rerunning the revised Verilog. Both screenshots are from that
replay. All 12 shared Files association tests passed.

[WebOS release and rollback](https://github.com/CC-David-CC/WebOS/blob/webos/fpga-phone-files/deploy/ACTIVE-RELEASE.md#virtual-fpga-board-phone-controls-and-files)
