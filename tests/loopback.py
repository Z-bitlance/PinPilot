"""Local emulator test fixture. Never opens GPIO or an external interface."""
import argparse
import json
import socketserver
import ssl
import time
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "firmware"))
from protocol import Endpoint, LEASE_MS, LIMITS, validate_settings
from pp_stream import serve


CODE = "TestOnly"
DEFAULT = ("C3", {3: "SPO", 4: "SPO", 5: "SPO", 0: "AI", 1: "IA"}, {})


def board_profile(path):
    """Restrict virtual I/O to the pins, modes and wire limits of an exported project.

    Never load credentials or execute Python from a project. Labels, calibration,
    reversal and starting values belong to the client, not the board.
    """
    with path.open("rb") as source:
        raw = source.read(32769)
    if len(raw) > 32768:
        raise ValueError("Project exceeds 32 KiB")
    data = json.loads(raw.decode("utf-8"))
    if (not isinstance(data, dict) or type(data.get("version")) is not int
            or data["version"] != 1 or not isinstance(data.get("channels"), list)
            or not 1 <= len(data["channels"]) <= 8):
        raise ValueError("Expected a version 1 project with 1 to 8 channels")
    pins, limits = {}, {}
    for channel in data["channels"]:
        if not isinstance(channel, dict):
            raise ValueError("Invalid channel")
        n, mode = channel.get("pin"), channel.get("mode")
        lo, hi = channel.get("min"), channel.get("max")
        if (type(n) is not int or n in pins or not isinstance(mode, str) or mode not in LIMITS
                or type(lo) is not int or type(hi) is not int or not 0 <= lo < hi <= LIMITS[mode]):
            raise ValueError("Invalid pin, mode, range or duplicate pin")
        pins[n] = mode
        if mode in ("S", "P"):
            limits[(n, mode)] = (lo, hi)
        elif (lo, hi) != (0, LIMITS[mode]):
            raise ValueError("Only servo and PWM outputs support limits")
    name = data.get("board")
    validate_settings(name, pins, CODE, limits, None)
    return name, pins, limits


def selected_board(parser, path, default=DEFAULT):
    if path is None:
        return default
    try:
        return board_profile(path)
    except (OSError, ValueError, RecursionError):
        parser.error("Cannot load virtual board. Check the project version, pins and ranges.")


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
        name, pins, limits = self.server.board
        ep = Endpoint(name, pins, CODE, VirtualIO(), limits)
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
    parser.add_argument("--profile", type=Path, help="mirror pins and limits from a PinPilot JSON file")
    parser.add_argument("--once", action="store_true", help="exit after one client")
    args = parser.parse_args()
    board = selected_board(parser, args.profile)
    with socketserver.TCPServer(("127.0.0.1",8766 if args.tls else 8765),Handler) as server:
        server.board = board
        server.context = None
        if args.tls:
            server.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            server.context.load_cert_chain(args.tls / "pinpilot-public.pem", args.tls / "board-key.pem")
        print("Ready", server.server_address, flush=True)
        if args.once:
            server.handle_request()
        else:
            server.serve_forever()
