package io.pinpilot.app;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.Intent;
import android.os.*;
import android.view.*;
import android.webkit.*;
import java.io.*;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private WebView web;
    private LocalFiles files;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Transport current;
    private int generation;
    private int permissionRequest = -1;
    private boolean foreground;

    interface Events { void post(String kind, String value); }
    interface Transport { void send(Outbound frame); void close(); }

    @Override public void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        files = new LocalFiles(this, this::fileResult);
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setSaveFormData(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "PinHost");
        setContentView(web);
        try (InputStream in = getAssets().open("index.html"); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int size;
            while ((size = in.read(buf)) > 0) out.write(buf,0,size);
            web.loadDataWithBaseURL("https://pinpilot.invalid/",out.toString("UTF-8"),"text/html","utf-8",null);
        } catch(IOException e) { throw new IllegalStateException(e); }
    }

    private void fileResult(String kind, String value) {
        if (web != null) web.evaluateJavascript("window.pinFile?.(" +
                JSONObject.quote(kind) + "," + JSONObject.quote(value) + ")", null);
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        files.receive(request, result, data);
    }
    private void event(int seq,String kind,String value) {
        ui.post(() -> {
            if (seq != generation || web == null) return;
            if ("scanEnd".equals(kind) || "error".equals(kind)) {
                if (current != null) current.close();
                current = null;
            }
            web.evaluateJavascript("window.pinEvent?.("+seq+","+JSONObject.quote(kind)+","+JSONObject.quote(value)+")",null);
        });
    }
    private void disconnect() {
        generation = -1;
        permissionRequest = -1;
        if(current != null) current.close();
        current = null;
    }
    private Events begin(int seq) {
        disconnect();
        generation = seq;
        return (type,value) -> event(seq,type,value);
    }
    private String[] permissions() {
        return Build.VERSION.SDK_INT >= 31 ?
            new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_CONNECT} :
            new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
    }
    private boolean granted() {
        for(String p : permissions()) if(checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }
    private void scan(int seq) {
        Events events = begin(seq);
        if(!granted()) {
            permissionRequest = seq;
            requestPermissions(permissions(), 101);
            return;
        }
        BleLink link = new BleLink(this, events, ui);
        current = link;
        link.scan();
    }
    @Override public void onRequestPermissionsResult(int request,String[] p,int[] result) {
        super.onRequestPermissionsResult(request,p,result);
        if(request!=101 || permissionRequest<0)return;
        int seq=permissionRequest;
        permissionRequest=-1;
        if(granted())scan(seq);
        else event(seq,"error","未授予蓝牙扫描权限");
    }
    public final class Bridge {
        @JavascriptInterface public void tap() {
            ui.post(() -> {if(web!=null)web.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK);});
        }
        @JavascriptInterface public void theme(boolean dark) {
            ui.post(() -> {
                getWindow().setStatusBarColor(dark?0xff0b1017:0xfff1f4f9);
                getWindow().setNavigationBarColor(dark?0xff161f2c:0xffffffff);
                getWindow().getDecorView().setSystemUiVisibility(dark?0:
                    View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
            });
        }
        @JavascriptInterface public String certificate() { return files.fingerprint(); }
        @JavascriptInterface public void removeCertificate() {
            ui.post(() -> {
                if (foreground && current == null) {
                    files.removeCert();
                    fileResult("cert", "");
                }
            });
        }
        @JavascriptInterface public void document(String kind, String content) {
            ui.post(() -> {
                if (foreground && current == null) files.open(kind, content);
                else fileResult("error", "请先断开设备连接");
            });
        }
        @JavascriptInterface public void wifi(int seq,String ip,boolean tls) {
            ui.post(() -> {
                if(!foreground)return;
                Events e = begin(seq);
                if (tls && files.pem().isEmpty()) {
                    e.post("error", "请先导入板卡证书");
                    return;
                }
                current = new TcpLink(ip, tls ? files.pem() : null, e);
            });
        }
        @JavascriptInterface public void scan(int seq) {
            ui.post(() -> {if(foreground)MainActivity.this.scan(seq);});
        }
        @JavascriptInterface public void ble(int seq,String mac) {
            ui.post(() -> {
                if(!foreground)return;
                Events e = begin(seq);
                BleLink link = new BleLink(MainActivity.this,e,ui);
                current=link;
                link.connect(mac);
            });
        }
        @JavascriptInterface public void send(int seq,String frame) {
            if (frame == null) return;
            Outbound outbound = new Outbound(frame);
            ui.post(() -> {
                if(!foreground||seq!=generation||current==null)return;
                if(!frame.matches("[A-Za-z0-9 !+]{1,20}")) {event(seq,"error","帧格式错误");return;}
                current.send(outbound);
            });
        }
        @JavascriptInterface public void disconnect() { ui.post(MainActivity.this::disconnect); }
    }
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.pinBack?.()", value -> {
            if(!"true".equals(value))finish();
        });
    }
    @Override protected void onResume(){super.onResume();foreground=true;web.onResume();}
    @Override protected void onPause(){
        foreground=false;
        if(permissionRequest<0){
            disconnect();
            web.evaluateJavascript("window.pinPause?.()",null);
        }
        web.onPause();
        super.onPause();
    }
    @Override protected void onDestroy(){
        files.close();disconnect();web.destroy();web=null;
        super.onDestroy();
    }
}
