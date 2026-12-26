"""Local emulator test fixture. Never opens GPIO or an external interface."""
import argparse
import socketserver
import ssl
import time
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "firmware"))
from protocol import Endpoint, LEASE_MS
from pp_stream import serve


class VirtualIO:
    def read(self, pin, mode):
        return int(time.monotonic()*9800) % 65536 if mode == "A" else int(time.monotonic()) % 2

    def write(self, pin, mode, value):
        print("SET", pin, mode, value, flush=True)

    def stop(self):
        print("RELEASE", flush=True)


def trace(reply):
    if reply[0] != "V" and reply != "K":
        print("TX", reply, flush=True)


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        ep = Endpoint("C3", {3:"SPO",4:"SPO",5:"SPO",0:"AI",1:"IA"}, "TestOnly", VirtualIO())
        print("OPEN",flush=True)
        if self.server.context:
            self.request.settimeout(5)
            try:
                with self.server.context.wrap_socket(self.request,server_side=True) as secure:
                    serve(secure, ep, trace)
            except OSError:
                ep.close()
                print("TLS handshake aborted",flush=True)
        else:
            serve(self.request, ep, trace)
        print("CLOSE",flush=True)


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    parser = argparse.ArgumentParser()
    parser.add_argument("--tls", type=Path, help="directory from create_identity.py")
    args = parser.parse_args()
    with socketserver.TCPServer(("127.0.0.1",8766 if args.tls else 8765),Handler) as server:
        server.context = None
        if args.tls:
            server.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            server.context.load_cert_chain(args.tls / "pinpilot-public.pem", args.tls / "board-key.pem")
        print("Ready", server.server_address, flush=True)
        server.serve_forever()
