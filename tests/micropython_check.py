"""Optional APK TLS interoperability check against a loopback Unix MicroPython process."""
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "firmware"))
from create_identity import generate


def check(binary, folder):
    identity = folder / "board"
    fingerprint = generate(identity)
    subprocess.run(["javac", "--release", "8", "-encoding", "UTF-8", "-d", folder,
                    ROOT / "android/src/io/pinpilot/app/BoardTls.java", ROOT / "tests/TlsProbe.java"],
                   check=True)
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    cases = ("stop", "range", "timeout")
    proc = subprocess.Popen([binary, "tests/mp_loopback.py", str(identity), str(port), str(len(cases))],
                            cwd=ROOT, stdout=subprocess.PIPE, text=True)
    ready = threading.Event()
    log = []

    def read():
        for line in proc.stdout:
            log.append(line.strip())
            if line.startswith("READY "):
                ready.set()

    worker = threading.Thread(target=read, daemon=True)
    worker.start()
    try:
        if not ready.wait(6):
            raise RuntimeError("MicroPython did not start the loopback listener")
        for case in cases:
            result = subprocess.run(["java", "-cp", folder, "io.pinpilot.app.TlsProbe",
                                     identity / "pinpilot-public.pem", str(port), case],
                                    stdout=subprocess.PIPE, text=True, check=True, timeout=10)
            assert result.stdout.splitlines()[0] == fingerprint
            print("Java + MicroPython TLS", case, "passed")
        assert proc.wait(timeout=5) == 0
        worker.join(timeout=2)
        assert [row for row in log if row.startswith("SET")] == ["SET 3 S 91"] * len(cases), log
        assert log.count("CLOSED") == len(cases), log
        for i, line in enumerate(log):
            if line == "CLOSED":
                assert log[i-1] == "RELEASE", log
    finally:
        if proc.poll() is None:
            proc.terminate()
            proc.wait(timeout=5)


if __name__ == "__main__":
    binary = sys.argv[1] if len(sys.argv) > 1 else shutil.which("micropython")
    if not binary:
        raise SystemExit("Pass a Unix MicroPython executable with socket, select and ssl")
    with tempfile.TemporaryDirectory() as tmp:
        check(str(Path(binary).resolve()), Path(tmp))
