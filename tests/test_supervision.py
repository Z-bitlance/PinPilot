import socket
import threading
import unittest
from unittest.mock import Mock
from loopback import Endpoint, LEASE_MS, serve
from protocol import validate_settings
from test_endpoint import IO


class SupervisionTest(unittest.TestCase):
    def setUp(self):
        self.io = IO()
        self.guard = Mock(return_value=True)
        self.ep = Endpoint("C3", {3:"S",4:"P"}, "TestOnly", self.io,
                           {(3,"S"):(60,120), (4,"P"):(0,30)}, self.guard)

    def arm(self):
        self.assertEqual(self.ep.frame("HTestOnly"), "P2 C3 2 2 1")
        self.assertEqual(self.ep.frame("+"), "+")
        self.assertEqual(self.ep.frame("W3 S 90"), "V3 S 90")

    def test_limit_discovery_stays_within_one_ble_frame(self):
        self.assertEqual(self.ep.frame("HTestOnly"), "P2 C3 2 2 1")
        self.assertEqual(self.ep.frame("L0"), "L3 S 60 120")
        self.assertEqual(self.ep.frame("L1"), "L4 P 0 30")
        self.assertFalse(self.ep.armed)
        caps = {i:"SP" for i in range(76, 100)}
        limits = {(i,m):(1,100) for i in caps for m in "SP"}
        ep = Endpoint("MAXBOARD9", caps, "TestOnly", self.io, limits, self.guard)
        hello = ep.frame("HTestOnly")
        self.assertEqual(hello, "P2 MAXBOARD9 24 48 1")
        self.assertEqual(len(hello),20)
        self.assertEqual(ep.frame("L47"),"L99 S 1 100")
        self.assertEqual(ep.frame("L48"), "E PIN")
        self.assertFalse(ep.auth)

    def test_board_limits(self):
        for frame in ("W3 S 59", "W3 S 121", "W4 P 31"):
            self.arm()
            self.assertEqual(self.ep.frame(frame), "E LIMIT")
            self.assertFalse(self.io.outputs)
            self.assertFalse(self.ep.auth)

    def test_contact_on_arm_and_during_idle(self):
        self.guard.return_value = False
        self.ep.frame("HTestOnly")
        self.assertEqual(self.ep.frame("+"), "E GUARD")
        self.guard.return_value = True
        self.arm()
        self.guard.side_effect = OSError
        self.assertEqual(self.ep.supervise(10), "E GUARD")
        self.assertFalse(self.io.outputs)

    def test_contact_checked_before_output(self):
        self.arm()
        self.guard.return_value = False
        self.assertEqual(self.ep.frame("W4 P 12"), "E GUARD")
        self.assertFalse(self.io.outputs)

    def test_invalid_settings_never_initialize_gpio(self):
        for caps, limits, enable in [({3:"S"}, {}, (3,1)), ({3:"S"}, {(4,"P"):(0,12)}, None),
                    ({3:"SS"}, {}, None),({3:"S"}, {(3,"S"):(0,195)},None),
                    ({3:"A"},{},(4,2)), ({True:"S"}, {}, None)]:
            with self.assertRaises(ValueError):
                validate_settings("C3",caps,"TestOnly",limits,enable)

    def test_expiry_boundary(self):
        self.arm()
        self.assertIsNone(self.ep.supervise(LEASE_MS-1))
        self.assertEqual(self.ep.supervise(LEASE_MS), "E TIME")
        self.assertFalse(self.io.outputs)

    def open_stream(self):
        server, client = socket.socketpair()
        client.settimeout(2)
        def run():
            with server:
                serve(server,self.ep)
        worker=threading.Thread(target=run,daemon=True)
        worker.start()
        self.addCleanup(worker.join,2)
        self.addCleanup(client.close)
        return client

    def test_fragmented_frames_and_watchdog(self):
        c=self.open_stream()
        for req,resp in [(b"HTestOnly",b"P2 C3 2 2 1"), (b"+",b"+"), (b"W3 S 91",b"V3 S 91")]:
            for b in req+b"\n":
                c.sendall(bytes((b,)))
            self.assertEqual(c.recv(32),resp+b"\n")
        self.assertEqual(self.io.outputs[3],("S",91))
        c.sendall(b"K")  # incomplete traffic does not extend the lease
        self.assertEqual(c.recv(32),b"E TIME\n")
        self.assertFalse(self.io.outputs)

    def test_bad_framing_cannot_hold_outputs(self):
        for bad in (b"x"*21, b"\xff\n", b"K\nW3 S 93\n"):
            self.arm()
            c=self.open_stream()
            c.sendall(bad)
            self.assertEqual(c.recv(32),b"")
            self.assertFalse(self.io.outputs)
            c.close()
