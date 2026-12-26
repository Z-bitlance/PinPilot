"""Android Emulator only. Exposes a PinPilot GATT peer in the local Netsim controller."""
import argparse
import asyncio
from pathlib import Path
import time
import uuid
from bumble.device import Device
from bumble.hci import Address
from bumble.gatt import Characteristic, CharacteristicValue, Service
from bumble.transport import open_transport
from loopback import CODE, DEFAULT, Endpoint, VirtualIO, selected_board

ADDRESS = "C0:DE:00:02:00:01"


def service_id(n):
    return "95ec200%d-5a67-4b62-8ae1-c04d9ebd803a" % n


async def main(board):
    async with await open_transport("android-netsim") as transport:
        device = Device.with_hci("PinPilot", Address(ADDRESS), transport.source, transport.sink)
        name, pins, limits = board
        ep = Endpoint(name, pins, CODE, VirtualIO(), limits)
        owner = None
        last = 0
        tx = Characteristic(service_id(2), Characteristic.Properties.NOTIFY,
                            Characteristic.READABLE, b"")

        def connected(peer):
            nonlocal owner, last
            if owner is not None:
                asyncio.create_task(peer.disconnect())
                return
            owner = peer
            last = time.monotonic()
            print("OPEN", flush=True)

            def closed(*_):
                nonlocal owner
                if peer == owner:
                    ep.close()
                    owner = None
                    print("CLOSED", flush=True)

            peer.on("disconnection", closed)

        async def receive(peer, value):
            nonlocal last
            if peer != owner:
                return
            now = time.monotonic()
            reply = ep.supervise(int((now-last)*1000)) or ep.frame(value.decode("ascii", "replace"))
            last = now
            if not reply.startswith(("V", "K")):
                print("TX",reply,flush=True)
            await device.notify_subscriber(peer, tx, reply.encode("ascii"))
            if reply.startswith("E "):
                await peer.disconnect()

        rx = Characteristic(service_id(1), Characteristic.Properties.WRITE,
                            Characteristic.WRITEABLE, CharacteristicValue(write=receive))
        device.add_service(Service(service_id(0), [rx, tx]))
        device.on("connection", connected)
        await device.power_on()
        # Match the board radio's 31-byte service advertisement.
        data = b"\x02\x01\x06\x11\x07" + uuid.UUID(service_id(0)).bytes[::-1] + b"\x09\x09PinPilot"
        await device.start_advertising(advertising_data=data, auto_restart=True)
        print("Android Netsim ready", ADDRESS, flush=True)
        try:
            while True:
                await asyncio.sleep(0.025)
                if owner is not None:
                    peer = owner
                    issue = ep.supervise(int((time.monotonic()-last)*1000))
                    if issue:
                        await device.notify_subscriber(peer, tx, issue.encode())
                        await peer.disconnect()
        finally:
            ep.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", type=Path, help="mirror pins and limits from a PinPilot JSON file")
    args = parser.parse_args()
    default = (DEFAULT[0], DEFAULT[1], {(3, "S"): (60, 120)})
    try:
        asyncio.run(main(selected_board(parser, args.profile, default)))
    except KeyboardInterrupt:
        pass
