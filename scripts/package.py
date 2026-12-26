"""Prepare local release files. Does not require Git credentials or publish anything."""
import hashlib
import json
import re
import shutil
from pathlib import Path
from xml.etree import ElementTree
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
# Never glob the firmware directory. It may contain local connection details
# or a board identity that must stay on the provisioning host.
FILES = (
    "firmware/config.example.py", "firmware/create_identity.py",
    "firmware/pinpilot.py", "firmware/protocol.py", "firmware/pp_stream.py",
    "docs/boards.md", "docs/tls.md", "docs/protocol.md", "docs/projects.md",
    "docs/verification.md", "examples/arm-limited.json", "examples/sensor-reversed.json",
    "examples/bench-mixed.json", "tests/loopback.py", "tests/mp_loopback.py", "tests/ble_loopback.py",
)


def add(archive, name, content):
    if re.search(rb"-----BEGIN [A-Z0-9 -]*PRIVATE KEY-{5}", content):
        raise ValueError("Unexpected private key in " + name)
    item = ZipInfo(name)
    item.create_system = 3
    item.external_attr = 0o100644 << 16
    archive.writestr(item, content, compress_type=ZIP_DEFLATED)


def package():
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
    manifest = ElementTree.parse(ROOT / "android/AndroidManifest.xml").getroot()
    android = manifest.attrib["{http://schemas.android.com/apk/res/android}versionName"]
    if not version == lock["version"] == lock["packages"][""]["version"] == android:
        raise RuntimeError("Mismatched Android, npm and lockfile versions")

    output = BUILD / "release"
    output.mkdir(exist_ok=True)
    apk = output / "PinPilot-debug.apk"
    html = output / "PinPilot-preview.html"
    firmware = output / "PinPilot-firmware.zip"
    original = BUILD / "PinPilot-debug.apk"
    page = BUILD / "www/index.html"
    with ZipFile(original) as archive:
        if archive.read("assets/index.html") != page.read_bytes():
            raise RuntimeError("APK and HTML differ. Rebuild with npm run package")
    shutil.copyfile(original, apk)
    shutil.copyfile(page, html)
    repo = "https://github.com/Z-bitlance/PinPilot"
    index = f"""# PinPilot {version} · MicroPython 参考端与本地实验

1. [无需开发板进行测试](docs/verification.md)。examples 目录内的三份 JSON 也可以导入应用。
2. [接入板卡](docs/boards.md)。先核实引脚，只配置输入，并备份板上现有工程。
3. [准备 Wi-Fi TLS](docs/tls.md)。只将公开证书导入手机，私钥与配置文件留在受控设备上。
4. [方案与标定](docs/projects.md) · [通信协议](docs/protocol.md) · [完整源码]({repo}/tree/v{version})

板端文件在 firmware 目录中。create_identity.py 和 tests 中的脚本供电脑使用。请勿将整个压缩包复制到板上。
"""
    with ZipFile(firmware, "w") as archive:
        add(archive, "README.md", index.encode("utf-8"))
        for relative in FILES:
            source = ROOT / relative
            if source.is_symlink() or not source.resolve().is_relative_to(ROOT):
                raise ValueError("Unexpected release path " + relative)
            content = source.read_bytes()
            if relative.endswith(".md"):
                # Keep links to code outside the small board package usable.
                for prefix in ("android/", "src/"):
                    content = content.replace(("](../" + prefix).encode(),
                                              f"]({repo}/blob/v{version}/{prefix}".encode())
            add(archive, relative, content)
    with ZipFile(firmware) as archive:
        if archive.testzip() is not None or tuple(archive.namelist()) != ("README.md", *FILES):
            raise RuntimeError("Firmware archive failed validation")
    with (output / "SHA256SUMS.txt").open("w", encoding="ascii", newline="\n") as checksums:
        for path in (apk, firmware, html):
            checksums.write(hashlib.sha256(path.read_bytes()).hexdigest() + "  " + path.name + "\n")
            print(path.name, path.stat().st_size, "bytes")
    print("PinPilot", version, "prepared in build/release")


if __name__ == "__main__":
    package()
