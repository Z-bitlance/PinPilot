"""Unix MicroPython loopback, run at repository root. No network or machine modules from ESP32."""
import socket
import ssl
import sys
import time

sys.path.append("firmware")
from protocol import Endpoint
from pp_stream import serve


class VirtualIO:
    def read(self, pin, mode):
        if mode == "A":
            return (time.ticks_ms() * (5 + pin)) % 65536
        return time.ticks_ms() // 700 % 2

    def write(self, pin, mode, value):
        print("SET", pin, mode, value)

    def stop(self):
        print("RELEASE")


def run(directory, port, count):
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(directory + "/board.der", directory + "/board-key.der")
    io = VirtualIO()
    ep = Endpoint("C3", {3: "SPO", 4: "SPO", 5: "SPO", 0: "AI", 1: "IA"},
                  "TestOnly", io, {(3, "S"): (60, 120)})
    listener = socket.socket()
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    addr = socket.getaddrinfo("127.0.0.1", port, socket.AF_INET, socket.SOCK_STREAM)[0][-1]
    listener.bind(addr)
    listener.listen(1)
    print("READY", port)
    try:
        for _ in range(count):
            conn, _ = listener.accept()
            try:
                conn.settimeout(5)
                conn = tls.wrap_socket(conn, server_side=True)
                serve(conn, ep)
            except OSError as exc:
                ep.close()
                print("ERROR", exc)
            finally:
                conn.close()
            print("CLOSED")
    finally:
        listener.close()


if __name__ == "__main__":
    run(sys.argv[1], int(sys.argv[2]), int(sys.argv[3]))
