"""JDK compilation of the APK's exact TLS transport against temporary loopback identities."""
import socket
import ssl
import shutil
import subprocess
import tempfile
import threading
import unittest
from pathlib import Path

from loopback import Endpoint, serve
from test_endpoint import IO
from create_identity import generate

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(all(shutil.which(program) for program in ("openssl", "java", "javac")),
                     "TLS interoperability requires OpenSSL and a JDK")
class TestTLS(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.path = Path(cls.tmp.name)
        cls.identity = cls.path / "device"
        cls.other = cls.path / "other"
        cls.fingerprint = generate(cls.identity)
        generate(cls.other)
        subprocess.run(["javac", "--release", "8", "-encoding", "UTF-8", "-d", cls.path,
                        ROOT / "android/src/io/pinpilot/app/BoardTls.java", ROOT / "tests/TlsProbe.java"],
                       check=True)

    def run_probe(self, pem, port):
        return subprocess.run(["java", "-cp", self.path, "io.pinpilot.app.TlsProbe", pem, str(port)],
                              capture_output=True, text=True, timeout=8)

    def exchange(self, cert):
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(self.identity / "pinpilot-public.pem", self.identity / "board-key.pem")
        ep = Endpoint("C3", {3:"S"}, "TestOnly", IO())
        replies = []
        errors = []
        with socket.socket() as listener:
            listener.bind(("127.0.0.1",0))
            listener.listen(1)
            listener.settimeout(5)
            def server():
                try:
                    sock, _ = listener.accept()
                    with sock:
                        sock.settimeout(4)
                        with ctx.wrap_socket(sock, server_side=True) as tls:
                            serve(tls, ep, replies.append)
                except (ssl.SSLError, ConnectionError):
                    pass
                except Exception as exc:
                    errors.append(exc)
            thread=threading.Thread(target=server,daemon=True)
            thread.start()
            result=self.run_probe(cert / "pinpilot-public.pem",listener.getsockname()[1])
            thread.join(6)
            self.assertFalse(thread.is_alive())
            self.assertFalse(errors)
            return result, replies

    def test_board_cert(self):
        result, replies=self.exchange(self.identity)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(replies,["P1 C3 1","C3 S","+","V3 S 91","!"])
        self.assertEqual(result.stdout.splitlines(),[self.fingerprint]+replies)

    def test_reject_other_board_before_hello(self):
        result, replies=self.exchange(self.other)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SSL",result.stderr)
        self.assertEqual(replies,[])

    def test_private_key_file_is_not_a_certificate(self):
        result=self.run_probe(self.identity / "board-key.pem",1)
        self.assertNotEqual(result.returncode,0)
        self.assertIn("Expected exactly one public certificate",result.stderr)

    def test_identity_generation_refuses_to_overwrite(self):
        with self.assertRaises(FileExistsError):
            generate(self.identity)
