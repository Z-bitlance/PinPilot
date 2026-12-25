package io.pinpilot.app;

import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.os.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

@SuppressWarnings("deprecation")
final class BleLink extends BluetoothGattCallback implements MainActivity.Transport {
    private static final UUID SERVICE=uuid("0"), RX=uuid("1"), TX=uuid("2");
    private static final UUID CCC=UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static UUID uuid(String n){return UUID.fromString("95ec200"+n+"-5a67-4b62-8ae1-c04d9ebd803a");}
    private final Context context;
    private final Handler ui;
    private final MainActivity.Events events;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic rx;
    private BluetoothLeScanner scanner;
    private boolean closed,writing;
    private byte[] pending;
    private final ScanCallback scanCb=new ScanCallback(){
        @Override public void onScanResult(int type,ScanResult r){
            try{events.post("found",r.getDevice().getAddress());}
            catch(RuntimeException ex){error();}
        }
        @Override public void onScanFailed(int code){error();}
    };
    BleLink(Context c,MainActivity.Events e,Handler h){context=c;events=e;ui=h;}
    private BluetoothAdapter adapter(){
        BluetoothAdapter a=context.getSystemService(BluetoothManager.class).getAdapter();
        if(a==null||!a.isEnabled())throw new IllegalStateException();
        return a;
    }
    private void error(){events.post("error","蓝牙连接异常，请确认蓝牙、权限和板端服务");}
    private void stopScan(){
        if(scanner!=null){
            try{scanner.stopScan(scanCb);}catch(RuntimeException ignored){}
            scanner=null;
        }
    }
    void scan(){
        try{
            scanner=adapter().getBluetoothLeScanner();
            ScanFilter filter=new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SERVICE)).build();
            scanner.startScan(Collections.singletonList(filter),new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),scanCb);
            ui.postDelayed(()->{if(!closed){stopScan();events.post("scanEnd","");}},9000);
        }catch(RuntimeException e){error();}
    }
    void connect(String mac){
        try{
            gatt=adapter().getRemoteDevice(mac).connectGatt(context,false,this,BluetoothDevice.TRANSPORT_LE);
            if(gatt==null)error();
        }catch(RuntimeException e){error();}
    }
    private void run(BluetoothGatt g,Runnable action){
        ui.post(()->{
            if(closed||gatt!=g)return;
            try{action.run();}catch(RuntimeException e){error();}
        });
    }
    @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){
        run(g,()->{
            if(status!=0||state!=BluetoothProfile.STATE_CONNECTED||!g.discoverServices())error();
        });
    }
    @Override public void onServicesDiscovered(BluetoothGatt g,int status){
        run(g,()->{
            BluetoothGattService svc=g.getService(SERVICE);
            if(status!=0||svc==null){error();return;}
            rx=svc.getCharacteristic(RX);
            BluetoothGattCharacteristic tx=svc.getCharacteristic(TX);
            if(rx==null||tx==null||!g.setCharacteristicNotification(tx,true)){error();return;}
            BluetoothGattDescriptor d=tx.getDescriptor(CCC);
            if(d==null||!d.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE)||!g.writeDescriptor(d))error();
        });
    }
    @Override public void onDescriptorWrite(BluetoothGatt g,BluetoothGattDescriptor d,int status){
        run(g,()->{if(status==0&&CCC.equals(d.getUuid()))events.post("open","");else error();});
    }
    @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c){
        onCharacteristicChanged(g,c,c.getValue());
    }
    @Override public void onCharacteristicChanged(BluetoothGatt g,BluetoothGattCharacteristic c,byte[] data){
        if(TX.equals(c.getUuid())&&data!=null)events.post("frame",new String(data,StandardCharsets.US_ASCII));
    }
    @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic c,int status){
        run(g,()->{writing=false;if(status!=0)error();else drain();});
    }
    private void drain(){
        if(writing||pending==null||closed)return;
        byte[] data=pending;pending=null;writing=true;
        rx.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        if(!rx.setValue(data)||!gatt.writeCharacteristic(rx))error();
    }
    public void send(String frame){
        try{
            if(pending!=null){error();return;}
            pending=frame.getBytes(StandardCharsets.US_ASCII);drain();
        }catch(RuntimeException e){error();}
    }
    public void close(){
        closed=true;pending=null;stopScan();
        if(gatt!=null){
            try{gatt.disconnect();}catch(RuntimeException ignored){}
            try{gatt.close();}catch(RuntimeException ignored){}
            gatt=null;
        }
    }
}
