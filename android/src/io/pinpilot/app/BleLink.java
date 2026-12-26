package io.pinpilot.app;

import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.ParcelUuid;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.UUID;

/** One scanner or one GATT session. State mutations run on the activity's handler. */
final class BleLink extends BluetoothGattCallback implements MainActivity.Transport {
    private static final UUID SERVICE = uuid(0), RX = uuid(1), TX = uuid(2);
    private static final UUID CCC = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static UUID uuid(int n) {
        return UUID.fromString("95ec200" + n + "-5a67-4b62-8ae1-c04d9ebd803a");
    }

    private final Context context;
    private final Handler ui;
    private final MainActivity.Events events;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic rx;
    private BluetoothLeScanner scanner;
    private boolean closed, subscribed, writing;
    private Outbound pending;

    BleLink(Context context, MainActivity.Events events, Handler ui) {
        this.context = context;
        this.events = events;
        this.ui = ui;
    }

    private BluetoothAdapter adapter() {
        BluetoothAdapter adapter = context.getSystemService(BluetoothManager.class).getAdapter();
        if (adapter == null || !adapter.isEnabled()) throw new IllegalStateException();
        return adapter;
    }

    private final ScanCallback scanCb = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult result) {
            try {
                events.post("found", result.getDevice().getAddress());
            } catch (RuntimeException ex) {
                error();
            }
        }
        @Override public void onScanFailed(int code) {
            events.post("error", "蓝牙扫描失败（" + code + "），请稍后重试");
        }
    };

    private void error() {
        events.post("error", "蓝牙连接异常，请确认蓝牙、权限和板端服务");
    }

    private void stopScan() {
        if (scanner == null) return;
        try { scanner.stopScan(scanCb); } catch (RuntimeException ignored) {}
        scanner = null;
    }

    void scan() {
        try {
            scanner = adapter().getBluetoothLeScanner();
            ScanFilter filter = new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build();
            scanner.startScan(Collections.singletonList(filter), new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scanCb);
            ui.postDelayed(() -> {
                if (!closed) {
                    stopScan();
                    events.post("scanEnd", "");
                }
            }, 9000);
        } catch (RuntimeException e) {
            error();
        }
    }

    void connect(String mac) {
        try {
            gatt = adapter().getRemoteDevice(mac).connectGatt(context, false, this,
                    BluetoothDevice.TRANSPORT_LE);
            if (gatt == null) error();
        } catch (RuntimeException e) {
            error();
        }
    }

    private void run(BluetoothGatt g, Runnable action) {
        ui.post(() -> {
            if (closed || gatt != g) return;
            try { action.run(); } catch (RuntimeException e) { error(); }
        });
    }

    @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
        run(g, () -> {
            if (status != BluetoothGatt.GATT_SUCCESS ||
                state != BluetoothProfile.STATE_CONNECTED || !g.discoverServices()) error();
        });
    }

    @SuppressWarnings("deprecation")
    private static boolean enableNotifications(BluetoothGatt g, BluetoothGattDescriptor d) {
        byte[] enabled = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
        if (Build.VERSION.SDK_INT >= 33)
            return g.writeDescriptor(d, enabled) == BluetoothStatusCodes.SUCCESS;
        return d.setValue(enabled) && g.writeDescriptor(d);
    }

    @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
        run(g, () -> {
            BluetoothGattService service = g.getService(SERVICE);
            if (status != BluetoothGatt.GATT_SUCCESS || service == null) { error(); return; }
            rx = service.getCharacteristic(RX);
            BluetoothGattCharacteristic tx = service.getCharacteristic(TX);
            if (rx == null || tx == null ||
                (rx.getProperties() & BluetoothGattCharacteristic.PROPERTY_WRITE) == 0 ||
                (tx.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) == 0 ||
                !g.setCharacteristicNotification(tx, true)) {
                events.post("error", "板端未提供 PinPilot 写入与通知特征");
                return;
            }
            BluetoothGattDescriptor d = tx.getDescriptor(CCC);
            if (d == null || !enableNotifications(g, d)) error();
        });
    }

    @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) {
        run(g, () -> {
            if (subscribed || status != BluetoothGatt.GATT_SUCCESS ||
                !CCC.equals(d.getUuid()) || !TX.equals(d.getCharacteristic().getUuid())) {
                error();
                return;
            }
            subscribed = true;
            events.post("open", "");
        });
    }

    @SuppressWarnings("deprecation")
    @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
        if (Build.VERSION.SDK_INT < 33) onCharacteristicChanged(g, c, c.getValue());
    }

    @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] bytes) {
        if (!TX.equals(c.getUuid())) return;
        final String frame = bytes != null && bytes.length > 0 && bytes.length <= 20
            ? new String(bytes, StandardCharsets.US_ASCII) : null;
        run(g, () -> {
            if (subscribed && frame != null) events.post("frame", frame);
            else error();
        });
    }

    @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
        run(g, () -> {
            if (!writing || status != BluetoothGatt.GATT_SUCCESS || !RX.equals(c.getUuid())) {
                error();
                return;
            }
            writing = false;
            drain();
        });
    }

    @SuppressWarnings("deprecation")
    private void drain() {
        // A notification can arrive before Android completes its previous write.
        if (writing || pending == null || closed) return;
        Outbound frame = pending;
        pending = null;
        if (frame.expired()) { events.post("error", Outbound.EXPIRED); return; }
        byte[] data = frame.text.getBytes(StandardCharsets.US_ASCII);
        writing = true;
        int mode = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT;
        if (Build.VERSION.SDK_INT >= 33) {
            if (gatt.writeCharacteristic(rx, data, mode) != BluetoothStatusCodes.SUCCESS) error();
        } else {
            rx.setWriteType(mode);
            if (!rx.setValue(data) || !gatt.writeCharacteristic(rx)) error();
        }
    }

    @Override public void send(Outbound frame) {
        try {
            if (pending != null || !subscribed) { error(); return; }
            pending = frame;
            drain();
        } catch (RuntimeException e) {
            error();
        }
    }

    @Override public void close() {
        closed = true;
        pending = null;
        stopScan();
        if (gatt != null) {
            try { gatt.disconnect(); } catch (RuntimeException ignored) {}
            try { gatt.close(); } catch (RuntimeException ignored) {}
            gatt = null;
        }
    }
}
