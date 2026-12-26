"""PinPilot v1/v2 state machine. Shared by MicroPython and the host test adapter."""

LIMITS = {"S": 180, "O": 1, "P": 100, "I": 1, "A": 65535}
LEASE_MS = 1100
HELLO_MS = 12000


def alnum(text):
    return all(c in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789" for c in text)


def validate_settings(name, caps, code, limits, enable):
    if not isinstance(code, str) or not (8 <= len(code) <= 16 and alnum(code)):
        raise ValueError("Set an 8-16 character device code")
    if (not isinstance(name, str) or not 1 <= len(name) <= 9
            or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-" for c in name)):
        raise ValueError("Invalid board ID")
    if not isinstance(caps, dict) or not 1 <= len(caps) <= 24:
        raise ValueError("Invalid capability count")
    for pin, modes in caps.items():
        if (type(pin) is not int or not 0 <= pin <= 99 or not isinstance(modes, str)
                or not 1 <= len(modes) <= 5 or len(set(modes)) != len(modes)
                or not all(m in LIMITS for m in modes)):
            raise ValueError("Invalid capabilities")
    if not isinstance(limits, dict):
        raise ValueError("Invalid output limits")
    for (n, m), (lo, hi) in limits.items():
        if (type(n) is not int or n not in caps or m not in ("S", "P") or m not in caps[n]
                or type(lo) is not int or type(hi) is not int or not 0 <= lo < hi <= LIMITS[m]):
            raise ValueError("Invalid output limit")
    if enable is not None:
        pin, level = enable
        if (type(pin) is not int or not 0 <= pin <= 99 or pin in caps
                or type(level) is not int or level not in (0, 1)):
            raise ValueError("Use a dedicated input for ENABLE")


class Endpoint:
    def __init__(self, name, caps, code, io, limits=None, guard=None):
        self.limits = {} if limits is None else limits
        validate_settings(name, caps, code, self.limits, None)
        self.name, self.caps, self.code, self.io = name, caps, code, io
        self.guard = guard
        self.pins = sorted(caps)
        self.ranges = sorted(self.limits)
        self.close()

    def release(self):
        self.armed = False
        self.active = {}
        self.io.stop()

    def close(self):
        self.auth = False
        self.release()

    def reject(self, reason):
        self.close()
        return "E " + reason

    def allowed(self):
        if self.guard is None:
            return True
        try:
            return bool(self.guard())
        except Exception:
            return False

    def supervise(self, idle_ms):
        # Called even while no complete request is available.
        if idle_ms >= (LEASE_MS if self.auth else HELLO_MS):
            return self.reject("TIME")
        if self.armed and not self.allowed():
            return self.reject("GUARD")
        return None

    def frame(self, line):
        try:
            return self._parse(line)
        except Exception:
            return self.reject("IO")

    def _parse(self, line):
        if not line or len(line) > 20 or any(ord(c) < 32 or ord(c) > 126 for c in line):
            return self.reject("FRAME")
        if not self.auth:
            if line != "H" + self.code:
                return self.reject("AUTH")
            self.auth = True
            if self.ranges or self.guard is not None:
                return "P2 %s %d %d %d" % (self.name, len(self.pins), len(self.ranges),
                                            int(self.guard is not None))
            return "P1 %s %d" % (self.name, len(self.pins))
        if line == "!":
            self.release()
            return "!"
        if (self.armed or line == "+") and not self.allowed():
            return self.reject("GUARD")
        if line == "+":
            self.armed = True
            return "+"
        if line == "K":
            return "K"
        op, args = line[0], line[1:].split(" ")
        if not args[0].isdigit() or len(args[0]) > 2:
            return self.reject("FORMAT")
        n = int(args[0])
        if op == "C" and len(args) == 1 and n < len(self.pins):
            p = self.pins[n]
            return "C%d %s" % (p, self.caps[p])
        if op == "L" and len(args) == 1 and n < len(self.ranges):
            pin, mode = self.ranges[n]
            lo, hi = self.limits[(pin, mode)]
            return "L%d %s %d %d" % (pin, mode, lo, hi)
        if n not in self.caps or len(args) < 2 or len(args[1]) != 1 or args[1] not in self.caps[n]:
            return self.reject("PIN")
        m = args[1]
        if op == "R" and m in ("I", "A") and len(args) == 2 and n not in self.active:
            v = self.io.read(n, m)
            if type(v) is not int or not 0 <= v <= LIMITS[m]:
                return self.reject("INPUT")
        elif op == "W" and m in ("O", "S", "P") and len(args) == 3 and args[2].isdigit():
            if len(args[2]) > 3 or not self.armed or self.active.get(n, m) != m:
                return self.reject("LOCK")
            v = int(args[2])
            lo, hi = self.limits.get((n, m), (0, LIMITS[m]))
            if not lo <= v <= hi:
                return self.reject("LIMIT")
            self.active[n] = m
            self.io.write(n, m, v)
        else:
            return self.reject("MODE")
        return "V%d %s %d" % (n, m, v)
