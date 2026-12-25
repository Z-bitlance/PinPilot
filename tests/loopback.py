"""Local emulator test fixture. Never opens GPIO or an external interface."""
import socketserver
import time
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "firmware"))
from protocol import Endpoint, LEASE_MS


class VirtualIO:
    def read(self, pin, mode):
        return int(time.monotonic()*9800) % 65536 if mode == "A" else int(time.monotonic()) % 2

    def write(self, pin, mode, value):
        print("SET", pin, mode, value, flush=True)

    def stop(self):
        print("RELEASE", flush=True)


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        ep = Endpoint("C3", {3:"SPO",4:"SPO",5:"SPO",0:"AI",1:"IA"}, "TestOnly", VirtualIO())
        self.connection.settimeout(LEASE_MS/1000)
        print("OPEN",flush=True)
        try:
            while True:
                frame = self.rfile.readline(22)
                if not frame or not frame.endswith(b"\n"):
                    return
                reply = ep.frame(frame[:-1].decode())
                if reply[0] != "V" and reply != "K":
                    print("TX",reply,flush=True)
                self.wfile.write((reply+"\n").encode())
                if reply.startswith("E"):
                    return
        except OSError:
            pass
        finally:
            ep.close()
            print("CLOSE",flush=True)


if __name__ == "__main__":
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(("127.0.0.1",8765),Handler) as server:
        server.serve_forever()
