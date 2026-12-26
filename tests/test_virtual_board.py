"""Exercise the same exported board definition through both virtual transports."""
import json
from pathlib import Path
import tempfile
import unittest

from loopback import board_profile, CODE, Endpoint
from test_endpoint import IO

EXAMPLES = Path(__file__).resolve().parents[1] / "examples"


class VirtualBoardTest(unittest.TestCase):
    def board(self, name):
        board, pins, limits = board_profile(EXAMPLES / (name + ".json"))
        io = IO()
        ep = Endpoint(board, pins, CODE, io, limits)
        self.assertEqual(io.outputs, {})
        return ep, io

    def test_arm_wire_limits_are_applied_once(self):
        ep, io = self.board("arm-limited")
        self.assertEqual(ep.frame("HTestOnly"), "P2 C3 5 3 0")
        self.assertEqual(ep.frame("L0"), "L3 S 60 120")
        self.assertEqual(ep.frame("L1"), "L4 S 45 135")
        self.assertEqual(ep.frame("+"), "+")
        self.assertEqual(io.outputs, {})
        self.assertEqual(ep.frame("W4 S 123"), "V4 S 123")
        self.assertEqual(io.outputs, {4: ("S", 123)})
        self.assertEqual(ep.frame("W3 S 121"), "E LIMIT")
        self.assertEqual(io.outputs, {})

    def test_sensor_board_only_exposes_adc(self):
        ep, io = self.board("sensor-reversed")
        self.assertEqual(ep.frame("HTestOnly"), "P1 S3 2")
        self.assertEqual(ep.frame("C0"), "C1 A")
        self.assertEqual(ep.frame("R2 A"), "V2 A 12345")
        self.assertEqual(ep.frame("W1 S 90"), "E PIN")
        self.assertEqual(io.outputs, {})

    def test_mixed_board(self):
        ep, _ = self.board("bench-mixed")
        self.assertEqual(ep.frame("HTestOnly"), "P2 ESP 5 2 0")
        self.assertEqual(ep.frame("C4"), "C33 I")
        self.assertEqual(ep.frame("L0"), "L18 P 0 40")
        self.assertEqual(ep.frame("L1"), "L21 S 45 135")

    def test_invalid_pin_maps_never_become_a_board(self):
        fixture = {"version": 1, "board": "DEV_KIT-1", "channels": [
            {"pin": 30, "mode": "O", "min": 0, "max": 1}]}
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "project.json"
            path.write_text(json.dumps(fixture))
            self.assertEqual(board_profile(path), ("DEV_KIT-1", {30: "O"}, {}))
            invalid = [{"version": True}, {"board": "test"}, {"board": "A\n"},
                       {"channels": []}, {"channels": fixture["channels"] * 2}]
            for field, value in [("pin", True), ("mode", "SO"), ("pin", 100),
                                 ("mode", []), ("min", None), ("max", 3)]:
                invalid.append({"channels": [{**fixture["channels"][0], field: value}]})
            for patch in invalid:
                with self.subTest(patch=patch):
                    path.write_text(json.dumps({**fixture, **patch}))
                    with self.assertRaises(ValueError):
                        board_profile(path)
            path.write_bytes(b" " * 32768 + json.dumps(fixture).encode())
            with self.assertRaises(ValueError):
                board_profile(path)
