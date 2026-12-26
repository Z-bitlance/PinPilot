package io.pinpilot.app;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.concurrent.*;
import javax.net.ssl.SSLException;

final class TcpLink implements MainActivity.Transport {
    private final Socket socket = new Socket();
    private final MainActivity.Events events;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private volatile boolean closed;
    private volatile OutputStream output;

    TcpLink(String ip, String pem, MainActivity.Events events) {
        this.events = events;
        new Thread(() -> connect(ip, pem), "PinPilot TCP").start();
    }

    private static InetAddress address(String ip) throws IOException {
        if (!ip.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) throw new IOException();
        String[] parts = ip.split("\\.");
        byte[] address = new byte[4];
        for (int i = 0; i < 4; i++) {
            int v = Integer.parseInt(parts[i]);
            if (v > 255 || !String.valueOf(v).equals(parts[i])) throw new IOException();
            address[i] = (byte)v;
        }
        InetAddress target = InetAddress.getByAddress(address);
        if (!target.isSiteLocalAddress()) throw new IOException();
        return target;
    }

    private void connect(String ip, String pem) {
        try {
            BoardTls identity = pem == null ? null : BoardTls.parse(pem);
            socket.connect(new InetSocketAddress(address(ip), identity == null ? 8765 : 8766), 4000);
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(4800);
            Socket stream = identity == null ? socket : identity.handshake(socket);
            if (closed) return;
            output = stream.getOutputStream();
            InputStream in = new BufferedInputStream(stream.getInputStream());
            // The pairing code stays on the phone until the TLS handshake succeeds.
            events.post("open", "");
            StringBuilder line = new StringBuilder();
            while (!closed) {
                int b = in.read();
                if (b == '\n' && line.length() > 0) {
                    events.post("frame", line.toString());
                    line.setLength(0);
                } else if (b < 32 || b > 126 || line.length() >= 20) {
                    throw new IOException();
                } else line.append((char)b);
            }
        } catch (SSLException | GeneralSecurityException | IllegalArgumentException ex) {
            if (!closed) events.post("error", "TLS 校验失败，请核对设备证书和有效期");
        } catch (IOException | SecurityException ex) {
            if (!closed) events.post("error", "Wi-Fi 连接失败或中断，请检查地址、连接模式和板端服务");
        } finally {
            close();
        }
    }

    public synchronized void send(Outbound frame) {
        if (closed || output == null) return;
        writer.execute(() -> {
            if (closed) return;
            if (frame.expired()) {
                events.post("error", Outbound.EXPIRED);
                close();
                return;
            }
            try {
                output.write((frame.text + "\n").getBytes(StandardCharsets.US_ASCII));
                output.flush();
            } catch (IOException ex) {
                if (!closed) events.post("error", "Wi-Fi 写入失败");
                close();
            }
        });
    }

    public synchronized void close() {
        if (closed) return;
        closed = true;
        writer.shutdownNow();
        try { socket.close(); } catch (IOException ignored) {}
    }
}
