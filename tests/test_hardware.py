"""Host-side checks of the adapter, including a fake GATT central. No radio or GPIO."""
import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch, Mock

from loopback import Endpoint, LEASE_MS


class TestHardware(unittest.TestCase):
    def setUp(self):
        self.clock = 0
        self.pin = Mock()
        self.pwm = Mock()
        self.adc = Mock()
        machine = types.SimpleNamespace(Pin=self.pin, PWM=self.pwm, ADC=self.adc)
        spec = importlib.util.spec_from_file_location(
            "pinpilot", Path(__file__).resolve().parents[1] / "firmware/pinpilot.py")
        self.mod = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, machine=machine, pinpilot_config=types.SimpleNamespace()):
            spec.loader.exec_module(self.mod)
        self.mod.time = types.SimpleNamespace(
            ticks_ms=lambda: self.clock, ticks_diff=lambda a, b: a-b)
        self.hw = self.mod.Hardware()

    def test_pwm_and_stop(self):
        self.hw.write(3, "S", 90)
        self.pwm.return_value.duty_ns.assert_called_once_with(1500000)
        self.hw.write(4, "P", 50)
        self.pwm.return_value.duty_u16.assert_called_once_with(32767)
        self.hw.stop()
        self.assertEqual(self.pwm.return_value.deinit.call_count, 2)
        self.assertEqual(self.hw.out, {})
        self.pin.assert_called_with(4, self.pin.OUT, value=0)

    def test_gatt_sequence_and_expiry(self):
        radio = Mock()
        radio.gatts_register_services.return_value = ((101, 102),)
        radio.gatts_read.side_effect = [b"HTestOnly", b"+", b"W3 S 90"]
        bt = types.SimpleNamespace(BLE=lambda: radio, UUID=lambda _: bytes(16),
                                   FLAG_WRITE=8, FLAG_NOTIFY=16)
        events = iter([(1,(7,)), (3,(7,101)), (3,(7,101)), (3,(7,101)), None])
        def sleep(_):
            event = next(events)
            if event:
                radio.irq.call_args.args[0](*event)
            else:
                self.clock += LEASE_MS
        self.mod.time.sleep_ms = sleep
        ep = Endpoint("C3", {3:"S"}, "TestOnly", self.hw)
        with patch.dict(sys.modules, bluetooth=bt):
            with self.assertRaises(StopIteration):
                self.mod.ble(ep)
        self.assertEqual([c.args[2] for c in radio.gatts_notify.call_args_list],
                         [b"P1 C3 1", b"+", b"V3 S 90", b"E TIME"])
        radio.gap_disconnect.assert_called_once_with(7)
        self.assertFalse(ep.armed)
        self.assertFalse(self.hw.out)
        self.assertEqual(len(radio.gap_advertise.call_args.kwargs["adv_data"]),31)
