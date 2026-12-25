import unittest
from loopback import Endpoint


class IO:
    def __init__(self):
        self.outputs = {}

    def write(self, n, m, v):
        self.outputs[n] = (m, v)

    def read(self, n, m):
        return 12345 if m == "A" else 1

    def stop(self):
        self.outputs.clear()


class ProtocolTest(unittest.TestCase):
    def setUp(self):
        self.io = IO()
        self.ep = Endpoint("C3", {0: "AI", 3: "SPO", 4:"SPO"}, "TestOnly", self.io)
        self.frame = self.ep.frame

    def pair(self):
        self.assertEqual(self.frame("HTestOnly"), "P1 C3 3")

    def test_auth(self):
        self.assertEqual(self.frame("HBadKey00"), "E AUTH")
        self.assertEqual(self.frame("+"), "E AUTH")
        self.assertFalse(self.io.outputs)

    def test_read_locked(self):
        self.pair()
        self.assertEqual(self.frame("C0"), "C0 AI")
        self.assertEqual(self.frame("C1"), "C3 SPO")
        self.assertEqual(self.frame("R0 A"), "V0 A 12345")
        self.assertEqual(self.frame("R0 I"), "V0 I 1")
        self.assertEqual(self.frame("W3 S 90"), "E LOCK")
        self.assertFalse(self.io.outputs)

    def test_output_and_stop(self):
        self.pair()
        for mode, v in [("O", 1), ("S", 178), ("P", 73)]:
            self.assertEqual(self.frame("+"), "+")
            self.assertEqual(self.frame("W3 %s %d" % (mode, v)), "V3 %s %d" % (mode, v))
            self.assertEqual(self.io.outputs[3], (mode, v))
            self.assertEqual(self.frame("K"), "K")
            self.assertEqual(self.frame("!"), "!")
            self.assertFalse(self.io.outputs)
            self.assertFalse(self.ep.armed)

    def test_bad_request_releases_all(self):
        for line in ("W3 S 181", "W3 P 22", "W0 O 1", "W4 P 101", "W4 O 2", "R3 A",
                     "W3 S -1", "C9", "R0 A extra", "", "A"*21, "+\n"):
            self.pair()
            self.frame("+")
            self.frame("W3 S 90")
            self.assertTrue(self.frame(line).startswith("E"), line)
            self.assertFalse(self.io.outputs)
            self.assertFalse(self.ep.auth)

    def test_disconnect_invalidates_authority(self):
        self.pair()
        self.frame("+")
        self.frame("W3 S 90")
        self.ep.close()
        self.assertFalse(self.io.outputs)
        self.assertEqual(self.frame("W3 S 60"), "E AUTH")
        self.pair()
        self.assertEqual(self.frame("W3 S 60"), "E LOCK")
