"""Host-only: create a new board-specific TLS identity, without reusing keys."""
from pathlib import Path
import argparse
import hashlib
import os
import subprocess
import tempfile

CONFIG = """[req]
prompt = no
distinguished_name = name
x509_extensions = server
[name]
CN = pinpilot.local
[server]
subjectAltName = DNS:pinpilot.local
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = serverAuth
"""


def generate(dest):
    def openssl(*args):
        subprocess.run([os.environ.get("OPENSSL", "openssl"), *args], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    dest = Path(dest)
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    # Only the public certificate should ever leave the provisioning machine
    # and the target board. PEM key remains available for local host testing.
    with tempfile.TemporaryDirectory() as work:
        config = Path(work) / "request.cnf"
        config.write_text(CONFIG)
        key = dest / "board-key.pem"
        cert = dest / "pinpilot-public.pem"
        openssl("req", "-new", "-x509", "-sha256", "-days", "365",
                "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
                "-pkeyopt", "ec_param_enc:named_curve",
                "-nodes", "-config", config, "-keyout", key, "-out", cert)
        key.chmod(0o600)
        openssl("pkcs8", "-topk8", "-nocrypt", "-in", key, "-outform", "DER",
                "-out", dest / "board-key.der")
        (dest / "board-key.der").chmod(0o600)
        openssl("x509", "-in", cert, "-outform", "DER", "-out", dest / "board.der")
    return hashlib.sha256((dest / "board.der").read_bytes()).hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="fresh output directory, e.g. .private/lab01")
    args = parser.parse_args()
    try:
        fingerprint = generate(args.directory)
    except FileExistsError:
        parser.error("Choose a new directory. Existing files were not changed.")
    except subprocess.CalledProcessError as exc:
        parser.error(exc.stderr.decode(errors="replace"))
    print("Certificate SHA-256", fingerprint)
    print("Board only: board.der and board-key.der")
    print("Import only pinpilot-public.pem in PinPilot. Keep both private keys offline.")
