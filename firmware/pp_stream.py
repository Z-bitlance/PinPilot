"""Single-client v1/v2 stream. Identical framing and supervision on host and board."""
import select
import time

if hasattr(time, "ticks_ms"):
    now, elapsed = time.ticks_ms, time.ticks_diff
else:
    def now():
        return int(time.monotonic() * 1000)

    def elapsed(end, start):
        return end - start


def serve(conn, ep, trace=None):
    """One authenticated session. The caller owns and closes the socket."""
    try:
        conn.setblocking(False)
        poller = select.poll()
        poller.register(conn, select.POLLIN)
        # CPython sockets support recv/send. MicroPython SSL exposes read/write.
        read = conn.recv if hasattr(conn, "recv") else conn.read
        write = conn.send if hasattr(conn, "send") else conn.write
        last = now()
        buf = b""
        while True:
            issue = ep.supervise(elapsed(now(), last))
            if issue:
                write((issue + "\n").encode())
                return
            if not poller.poll(25):
                continue
            part = read(22)
            if part is None:
                continue
            if not part:
                return
            buf += part
            if b"\n" not in buf:
                if len(buf) > 20:
                    return
                continue
            line, buf = buf.split(b"\n", 1)
            if buf or len(line) > 20:
                return
            # Account for the poll interval before accepting the next command.
            reply = ep.supervise(elapsed(now(), last)) or ep.frame(line.decode())
            last = now()
            if trace:
                trace(reply)
            data = (reply + "\n").encode()
            if write(data) != len(data) or reply.startswith("E"):
                return
    except (OSError, ValueError):
        pass
    finally:
        ep.close()
