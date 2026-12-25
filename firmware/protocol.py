"""PinPilot v1. Shared by MicroPython and the host integration target."""

LIMITS = {"S": 180, "O": 1, "P": 100, "I": 1, "A": 65535}
LEASE_MS = 1100


def alnum(text):
    return all(c in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789" for c in text)


class Endpoint:
    def __init__(self, name, caps, code, io):
        if not (8 <= len(code) <= 16 and alnum(code)):
            raise ValueError("Set an 8-16 character device code")
        if not (1 <= len(name) <= 9 and name == name.upper() and alnum(name)):
            raise ValueError("Invalid board ID")
        if not 1 <= len(caps) <= 24:
            raise ValueError("Invalid capability count")
        for pin, modes in caps.items():
            if not (0 <= pin <= 99 and 1 <= len(modes) <= 5 and all(m in LIMITS for m in modes)):
                raise ValueError("Invalid capabilities")
        self.name, self.caps, self.code, self.io = name, caps, code, io
        self.pins = sorted(caps)
        self.close()

    def close(self):
        self.auth = self.armed = False
        self.active = {}
        self.io.stop()

    def reject(self, reason):
        self.close()
        return "E " + reason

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
            return "P1 %s %d" % (self.name, len(self.pins))
        if line == "!":
            self.armed = False
            self.active = {}
            self.io.stop()
            return "!"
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
        if n not in self.caps or len(args) < 2 or len(args[1]) != 1 or args[1] not in self.caps[n]:
            return self.reject("PIN")
        m = args[1]
        if op == "R" and m in ("I", "A") and len(args) == 2 and n not in self.active:
            v = self.io.read(n, m)
            if not 0 <= v <= LIMITS[m]:
                return self.reject("INPUT")
        elif op == "W" and m in ("O", "S", "P") and len(args) == 3 and args[2].isdigit():
            v = int(args[2])
            if not self.armed or self.active.get(n, m) != m or not 0 <= v <= LIMITS[m]:
                return self.reject("LOCK")
            self.active[n] = m
            self.io.write(n, m, v)
        else:
            return self.reject("MODE")
        return "V%d %s %d" % (n, m, v)
