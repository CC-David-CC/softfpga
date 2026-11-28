# Clock a byte into the teaching board

Use the **softfpga board**. Paste the contents of serial-register.v into the design tab and serial-register.cst into the constraints tab. Choose **Synthesize** and **Place & Route**. The local iCE40 synthesis maps the eight register bits to flip-flops. Leave the board paused.

| Port | Board wiring |
| --- | --- |
| serial_in | Switch 0, pin 0 |
| reset | Switch 1, pin 1, active high |
| clk | Switch 2, pin 2, rising edge |
| q[0] through q[7] | LED0 through LED7, pins 8 through 15, active high |

Read the LEDs from left to right as q[7:0]. Set clock low before each row. Set reset and serial input, then switch clock on to capture and off to prepare the next edge. The output holds while setting data and on the falling edge. The placement warning about unused clock pin 16 is expected because this fixture clocks the register by hand.

| Rising edge | Reset | Serial input | Expected LEDs in hex |
| --- | --- | --- | --- |
| 1 | 1 | 0 | 00 |
| 2 | 0 | 1 | 01 |
| 3 | 1 | 1 | 00 |
| 4–11 | 0 | 1 0 1 0 0 1 0 1 | 01 02 05 0A 14 29 52 A5 |

On the third edge reset clears a known one. After the last edge LED7, LED5, LED2 and LED0 are lit. The register source and stimulus match the HDL Workbench serial-register example.

Select each editable tab and **Save As** into the same My files folder with the filenames above. Close the window. In a fresh Virtual FPGA Board window choose **Open** twice to load the .v and .cst, synthesize, place and repeat.
