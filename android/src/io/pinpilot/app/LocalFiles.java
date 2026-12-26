package io.pinpilot.app;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** One user-selected file at a time. No storage permission or persistent URI grant. */
final class LocalFiles {
    interface Result { void deliver(String kind, String value); }
    private static final int PICK = 201;
    private final Activity activity;
    private final Result result;
    private final SharedPreferences prefs;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private String kind;
    private byte[] export;

    LocalFiles(Activity activity, Result result) {
        this.activity = activity;
        this.result = result;
        this.prefs = activity.getSharedPreferences("board_tls", Activity.MODE_PRIVATE);
    }

    String pem() { return prefs.getString("public", ""); }
    String fingerprint() { return prefs.getString("fingerprint", ""); }
    void removeCert() { prefs.edit().clear().apply(); }
    void close() { worker.shutdownNow(); }

    void open(String type, String content) {
        if (kind != null || worker.isShutdown()) return;
        boolean save = content != null;
        String mime = "csv".equals(type) ? "text/csv" : "application/json";
        if (save && (content.length()>512000 || !("json".equals(type) || "csv".equals(type)))) {
            result.deliver("error", "文件过大或格式不支持"); return;
        }
        if (!save && !("cert".equals(type) || "json".equals(type))) return;
        Intent picker = new Intent(save ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType(save ? mime : "*/*");
        picker.putExtra(Intent.EXTRA_LOCAL_ONLY,true);
        kind = type;
        if (save) {
            export = content.getBytes(StandardCharsets.UTF_8);
            picker.putExtra(Intent.EXTRA_TITLE, "PinPilot-" + System.currentTimeMillis() + "." + type);
        }
        try { activity.startActivityForResult(picker, PICK); }
        catch (RuntimeException e) { finish("error", "没有可用的文件选择器"); }
    }

    private void finish(String type, String value) {
        activity.runOnUiThread(() -> {
            kind = null;
            export = null;
            result.deliver(type, value);
        });
    }

    void receive(int request, int status, Intent intent) {
        if (request!=PICK || kind==null || worker.isShutdown()) return;
        Uri uri = intent == null ? null : intent.getData();
        if (status != Activity.RESULT_OK || uri == null || !"content".equals(uri.getScheme())) {
            finish("cancel", ""); return;
        }
        worker.execute(() -> {
            try {
                if (export != null) {
                    try (OutputStream out = activity.getContentResolver().openOutputStream(uri,"wt")) {
                        if (out == null) throw new IOException();
                        out.write(export);
                    }
                    finish("saved", kind);
                    return;
                }
                ByteArrayOutputStream data = new ByteArrayOutputStream();
                try (InputStream in = activity.getContentResolver().openInputStream(uri)) {
                    if (in == null) throw new IOException();
                    byte[] buf = new byte[1024];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        if (data.size()+n > ("cert".equals(kind)?8192:32768)) throw new IOException();
                        data.write(buf,0,n);
                    }
                }
                String text = data.toString("UTF-8");
                if ("cert".equals(kind)) {
                    String id = BoardTls.parse(text).fingerprint();
                    if (!prefs.edit().putString("public", text).putString("fingerprint", id).commit())
                        throw new IOException();
                    finish("cert", id);
                } else {
                    finish("json", text);
                }
            } catch (Exception e) {
                finish("error", "cert".equals(kind) ? "请选用有效的 pinpilot-public.pem 公钥证书" :
                        "无法读写文件，请检查类型、大小或存储空间");
            }
        });
    }
}
