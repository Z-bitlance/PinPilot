"""MicroPython entry point. Select one radio at boot, one client per lease."""
import time
from machine import Pin, PWM, ADC
from protocol import Endpoint, LEASE_MS
import pinpilot_config as config


class Hardware:
    def __init__(self):
        self.out = {}
        self.inputs = {}

    def read(self, n, mode):
        if self.inputs.get(n, (None,))[0] != mode:
            pin = Pin(n, Pin.IN)
            self.inputs[n] = (mode, ADC(pin) if mode == "A" else pin)
        obj = self.inputs[n][1]
        return obj.read_u16() if mode == "A" else obj.value()

    def write(self, n, mode, v):
        self.inputs.pop(n, None)
        if n not in self.out:
            pin = Pin(n, Pin.OUT, value=0)
            self.out[n] = pin if mode == "O" else PWM(pin, freq=50 if mode == "S" else 1000, duty_u16=0)
        obj = self.out[n]
        if mode == "O":
            obj.value(v)
        elif mode == "S":
            obj.duty_ns((1100 + v * 800 // 180) * 1000)
        else:
            obj.duty_u16(v * 65535 // 100)

    def stop(self):
        failure = None
        for n in self.out:
            try:
                if hasattr(self.out[n], "deinit"):
                    self.out[n].deinit()
            except Exception as exc:
                failure = exc
            try:
                Pin(n, Pin.OUT, value=0)
            except Exception as exc:
                failure = exc
        if failure is not None:
            raise failure
        self.out.clear()


def expired(t, authenticated):
    return time.ticks_diff(time.ticks_ms(), t) >= (LEASE_MS if authenticated else 12000)


def tcp(ep):
    import network
    import socket
    import select
    wlan = network.WLAN(network.WLAN.IF_STA)
    wlan.active(True)
    if not wlan.isconnected():
        wlan.connect(config.SSID, config.PASSWORD)
    while not wlan.isconnected():
        time.sleep_ms(300)
    ip = wlan.ifconfig()[0]
    print("PinPilot TCP", ip, 8765)
    listener = socket.socket()
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    listener.bind((ip, 8765))
    listener.listen(1)
    while True:
        conn, _ = listener.accept()
        last = time.ticks_ms()
        try:
            poller = select.poll()
            poller.register(conn, select.POLLIN)
            conn.settimeout(0.15)
            data = b""
            while not expired(last, ep.auth):
                if not poller.poll(30):
                    continue
                part = conn.recv(24)
                if not part or expired(last, ep.auth):
                    break
                data += part
                if b"\n" not in data:
                    if len(data) > 20:
                        break
                    continue
                line, data = data.split(b"\n", 1)
                # Pipelining is not part of this protocol.
                if data:
                    break
                reply = ep.frame(line.decode())
                last = time.ticks_ms()
                conn.write((reply + "\n").encode())
                if reply.startswith("E"):
                    break
        except (OSError, ValueError):
            pass
        finally:
            ep.close()
            conn.close()


def ble(ep):
    import bluetooth
    radio = bluetooth.BLE()
    radio.active(True)
    def uuid(n):
        return bluetooth.UUID("95ec200%d-5a67-4b62-8ae1-c04d9ebd803a" % n)
    svc = (uuid(0), ((uuid(1), bluetooth.FLAG_WRITE), (uuid(2), bluetooth.FLAG_NOTIFY)))
    ((rx, tx),) = radio.gatts_register_services((svc,))
    radio.gatts_set_buffer(rx, 21)
    # Flags + complete 128-bit service UUID + short name.
    adv = b"\x02\x01\x06\x11\x07" + bytes(uuid(0)) + b"\x09\x09PinPilot"
    queue = []
    overflow = False

    def irq(event, data):
        nonlocal overflow
        if event in (1, 2, 3):
            if len(queue) >= 8:
                overflow = True
            elif event != 3 or data[1] == rx:
                queue.append((event, data[0], radio.gatts_read(rx) if event == 3 else None))

    def advertise():
        radio.gap_advertise(120000, adv_data=adv)

    radio.irq(irq)
    advertise()
    owner = None
    last = time.ticks_ms()
    while True:
        if overflow or (owner is not None and expired(last, ep.auth)):
            ep.close()
            if owner is not None:
                radio.gap_disconnect(owner)
            owner = None
            queue.clear()
            overflow = False
            advertise()
        if not queue:
            time.sleep_ms(8)
            continue
        event, peer, data = queue.pop(0)
        try:
            if event == 1:
                if owner is None:
                    owner = peer
                    last = time.ticks_ms()
                else:
                    radio.gap_disconnect(peer)
            elif peer == owner:
                if event == 2:
                    ep.close()
                    owner = None
                    advertise()
                else:
                    reply = ep.frame(data.decode())
                    last = time.ticks_ms()
                    radio.gatts_notify(peer, tx, reply.encode())
                    if reply.startswith("E"):
                        radio.gap_disconnect(peer)
        except (ValueError, OSError):
            overflow = True


def run():
    ep = Endpoint(config.BOARD, config.PINS, config.CODE, Hardware())
    try:
        {"wifi": tcp, "ble": ble}[config.LINK](ep)
    finally:
        ep.close()


if __name__ == "__main__":
    run()
