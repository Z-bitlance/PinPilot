package io.pinpilot.app;

import java.io.*;
import java.net.Socket;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;

/** Test the APK's actual TLS policy with both CPython and Unix MicroPython peers. */
public final class TlsProbe {
    private final OutputStream output;
    private final BufferedReader input;

    private TlsProbe(Socket stream) throws IOException {
        output = stream.getOutputStream();
        input = new BufferedReader(new InputStreamReader(stream.getInputStream(), StandardCharsets.US_ASCII));
    }

    private String exchange(String frame) throws IOException {
        output.write((frame + "\n").getBytes(StandardCharsets.US_ASCII));
        String reply = input.readLine();
        if (reply == null) throw new EOFException("Connection ended before reply");
        System.out.println(reply);
        return reply;
    }

    private void check(String frame, String expected) throws IOException {
        String reply = exchange(frame);
        if (!reply.equals(expected)) throw new AssertionError("Unexpected reply: " + reply);
    }

    private void extended(String test) throws IOException {
        check("HTestOnly", "P2 C3 5 1 0");
        String[] pins = {"C0 AI", "C1 IA", "C3 SPO", "C4 SPO", "C5 SPO"};
        for (int i = 0; i < pins.length; i++) check("C" + i, pins[i]);
        check("L0", "L3 S 60 120");
        output.write(new byte[]{'R', '0', ' '});
        String raw = exchange("A");
        if (!raw.matches("V0 A [0-9]{1,5}") || Integer.parseInt(raw.substring(5)) > 65535)
            throw new AssertionError("Invalid ADC sample");
        check("+", "+");
        check("W3 S 91", "V3 S 91");
        switch (test) {
            case "stop":
                check("!", "!");
                break;
            case "range":
                check("W3 S 155", "E LIMIT");
                break;
            case "timeout":
                output.write('K');
                if (!"E TIME".equals(input.readLine())) throw new AssertionError("Expected lease expiry");
                break;
            default:
                throw new IllegalArgumentException("Unknown test");
        }
    }

    public static void main(String[] args) throws Exception {
        BoardTls identity = BoardTls.parse(new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.US_ASCII));
        System.out.println(identity.fingerprint());
        try (Socket raw = new Socket("127.0.0.1", Integer.parseInt(args[1]))) {
            raw.setSoTimeout(4000);
            try (Socket stream = identity.handshake(raw)) {
                TlsProbe probe = new TlsProbe(stream);
                if (args.length > 2) probe.extended(args[2]);
                else for (String cmd: new String[]{"HTestOnly", "C0", "+", "W3 S 91", "!"})
                    probe.exchange(cmd);
            }
        }
    }
}
