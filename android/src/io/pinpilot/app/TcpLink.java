package io.pinpilot.app;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

final class TcpLink implements MainActivity.Transport {
    private final Socket socket = new Socket();
    private final MainActivity.Events events;
    private final ExecutorService writer=Executors.newSingleThreadExecutor();
    private volatile boolean closed;
    TcpLink(String ip, MainActivity.Events e) {
        events=e;
        new Thread(() -> {
            try {
                if(!ip.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"))throw new IOException();
                String[] parts=ip.split("\\.");
                byte[] address=new byte[4];
                for(int i=0;i<4;i++) {
                    int v=Integer.parseInt(parts[i]);
                    if(v>255)throw new IOException();
                    address[i]=(byte)v;
                }
                InetAddress target=InetAddress.getByAddress(address);
                if(!target.isSiteLocalAddress())throw new IOException();
                socket.connect(new InetSocketAddress(target,8765),4000);
                socket.setTcpNoDelay(true);
                socket.setSoTimeout(4200);
                events.post("open","");
                InputStream in=new BufferedInputStream(socket.getInputStream());
                StringBuilder line=new StringBuilder();
                while(!closed) {
                    int b=in.read();
                    if(b=='\n' && line.length()>0) {
                        events.post("frame",line.toString());line.setLength(0);
                    } else if(b<32 || b>126 || line.length()>=20) throw new IOException();
                    else line.append((char)b);
                }
            } catch(IOException e1) { if(!closed)events.post("error","Wi-Fi 连接失败或中断，请检查局域网地址"); }
        },"PinPilot TCP").start();
    }
    public void send(String frame) {
        if(closed)return;
        writer.execute(()->{
            try { if(!closed)socket.getOutputStream().write((frame+"\n").getBytes(StandardCharsets.US_ASCII)); }
            catch(IOException ex){if(!closed)events.post("error","Wi-Fi 写入失败");}
        });
    }
    public void close(){
        closed=true;
        writer.shutdownNow();
        try {socket.close();}catch(IOException ignored){}
    }
}
