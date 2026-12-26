package io.pinpilot.app;

import android.os.SystemClock;

/** Account for native queues after a frame leaves JavaScript. */
final class Outbound {
    static final String EXPIRED = "指令排队时间过长，连接已关闭";
    final String text;
    private final long queuedAt = SystemClock.elapsedRealtime();

    Outbound(String text) { this.text = text; }

    boolean expired() {
        // A stop remains useful even if delivery was delayed.
        return !"!".equals(text) && SystemClock.elapsedRealtime() - queuedAt > 500;
    }
}
