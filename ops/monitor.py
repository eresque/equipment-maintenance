"""Local probe. Never log URLs with arguments, cookies or response bodies."""

import json
import os
from pathlib import Path
import shutil
import socket
import ssl
import sys
import time
from urllib.request import urlopen


def sample():
    start = time.monotonic()
    report = {"release": os.environ["RELEASE"], "https_db": False, "redis": False}
    try:
        trust = ssl.create_default_context(cafile="/trust/server.crt")
        with urlopen("https://web/api/v1/health", context=trust, timeout=3) as response:
            report["https_db"] = response.status == 200 and json.load(response) == {
                "ok": True
            }
    except (OSError, ValueError):
        pass
    report["response_ms"] = round(1000 * (time.monotonic() - start))
    try:
        with socket.create_connection(("redis", 6379), timeout=1) as sock:
            sock.sendall(b"PING\r\n")
            with sock.makefile("rb") as stream:
                report["redis"] = stream.readline(16) == b"+PONG\r\n"
    except OSError:
        pass
    drive = shutil.disk_usage("/archives")
    report["disk_free_mib"] = drive.free // (1024 * 1024)
    latest = max(
        (
            p.stat().st_mtime
            for p in Path("/archives").glob("dump-*.dump")
            if p.is_file() and Path(str(p) + ".sha256").is_file()
        ),
        default=None,
    )
    age = int(time.time() - latest) if latest else None
    report["backup_age_s"] = age
    report["ok"] = (
        report["https_db"]
        and report["redis"]
        and drive.free > 256 * 1024**2
        and age is not None
        and 0 <= age <= int(os.environ["INTERVAL_SECONDS"]) + 120
    )
    return report


if __name__ == "__main__":
    while True:
        result = sample()
        print(json.dumps(result))
        if sys.argv[1:] == ["check"]:
            sys.exit(0 if result["ok"] else 1)
        time.sleep(30)
