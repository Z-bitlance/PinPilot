package io.pinpilot.app;

import java.io.*;
import java.net.Socket;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;

public final class TlsProbe {
    public static void main(String[] args) throws Exception {
        BoardTls identity = BoardTls.parse(new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.US_ASCII));
        System.out.println(identity.fingerprint());
        try (Socket raw = new Socket("127.0.0.1", Integer.parseInt(args[1]))) {
            raw.setSoTimeout(3000);
            try (Socket stream = identity.handshake(raw)) {
                OutputStream output = stream.getOutputStream();
                BufferedReader reader = new BufferedReader(new InputStreamReader(stream.getInputStream(), StandardCharsets.US_ASCII));
                for (String cmd: new String[]{"HTestOnly", "C0", "+", "W3 S 91", "!"}) {
                    output.write((cmd+"\n").getBytes(StandardCharsets.US_ASCII));
                    output.flush();
                    System.out.println(reader.readLine());
                }
            }
        }
    }
}
