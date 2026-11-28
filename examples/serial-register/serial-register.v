module serial_register(input wire clk, input wire reset, input wire serial_in,
                       output reg [7:0] q);
    always @(posedge clk) begin
        if (reset)
            q <= 8'h00;
        else
            q <= {q[6:0], serial_in};
    end
endmodule
