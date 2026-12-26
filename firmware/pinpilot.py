"""MicroPython entry point. Select one radio at boot, one client per lease."""
import time
from machine import Pin, PWM, ADC
from protocol import Endpoint, validate_settings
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


def tcp(ep):
    import network
    import socket
    from pp_stream import serve
    wlan = network.WLAN(network.WLAN.IF_STA)
    wlan.active(True)
    if not wlan.isconnected():
        wlan.connect(config.SSID, config.PASSWORD)
    while not wlan.isconnected():
        time.sleep_ms(300)
    ip = wlan.ifconfig()[0]
    context = None
    if config.LINK == "tls":
        import ssl
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain("board.der", "board-key.der")
    port = 8766 if context is not None else 8765
    print("PinPilot", config.LINK, ip, port)
    listener = socket.socket()
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    listener.bind((ip, port))
    listener.listen(1)
    while True:
        conn, _ = listener.accept()
        try:
            if context is not None:
                conn.settimeout(5)
                conn = context.wrap_socket(conn, server_side=True)
            serve(conn, ep)
        except OSError:
            ep.close()
        finally:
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
        issue = ep.supervise(time.ticks_diff(time.ticks_ms(), last)) if owner is not None else None
        if overflow or issue:
            ep.close()
            if owner is not None:
                if issue:
                    try:
                        radio.gatts_notify(owner, tx, issue.encode())
                    except OSError:
                        pass
                try:
                    radio.gap_disconnect(owner)
                except OSError:
                    pass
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
                        overflow = True
        except (ValueError, OSError):
            overflow = True


def run():
    limits = getattr(config, "OUTPUT_LIMITS", {})
    enable = getattr(config, "ENABLE", None)
    validate_settings(config.BOARD, config.PINS, config.CODE, limits, enable)
    guard = None
    if enable is not None:
        contact = Pin(enable[0], Pin.IN)
        guard = lambda: contact.value() == enable[1]
    ep = Endpoint(config.BOARD, config.PINS, config.CODE, Hardware(), limits, guard)
    try:
        {"wifi": tcp, "tls": tcp, "ble": ble}[config.LINK](ep)
    finally:
        ep.close()


if __name__ == "__main__":
    run()
