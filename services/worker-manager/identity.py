"""Local worker identity and public, tenant-bound pairing proof."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import stat
import tempfile
import time
from urllib.parse import urlsplit
from uuid import UUID


def origin(value):
    if not isinstance(value, str) or not value.isascii() or any(ch.isspace() or ord(ch) < 32 or ch in '\\?#%' for ch in value):
        raise ValueError("Use the HTTPS origin of the control plane")
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username is not None
            or parsed.password is not None or parsed.path not in ("", "/")
            or parsed.query or parsed.fragment or parsed.port == 0 or parsed.netloc.endswith(":")
            or len(parsed.netloc) > 260 or not re.fullmatch(r"[a-zA-Z0-9.:-]+", parsed.hostname)):
        raise ValueError("Use the HTTPS origin of the control plane")
    return "https://" + parsed.netloc.lower()


def code(identity):
    parts = ["aegis-worker-v1", identity["org"], identity["issued"], identity["secret"]]
    commitment = hashlib.sha256(".".join(parts).encode("ascii")).hexdigest()
    return ".".join(["AN1", identity["org"], identity["issued"], commitment])


def prepare(path, org, url):
    identity = {"org": str(UUID(org)), "issued": f"{int(time.time()):08x}",
                "secret": secrets.token_hex(32), "origin": origin(url)}
    payload = json.dumps(identity).encode("utf8")
    if os.name == "nt":
        from windows_identity import transform
        payload = transform(payload, protect=True)
    # Publish a complete private file without replacing an existing identity.
    tmp = tempfile.NamedTemporaryFile(dir=Path(path).parent, delete=False)
    try:
        with tmp:
            tmp.write(payload)
            tmp.flush()
            os.fsync(tmp.fileno())
        if os.name == "nt":
            os.rename(tmp.name, path)  # Windows refuses to replace an existing file.
        else:
            os.link(tmp.name, path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)
    return code(identity)


def _read_limited(stream, limit):
    data = stream.read(limit + 1)
    if not data or len(data) > limit:
        raise ValueError("Invalid worker identity file")
    return data


def read_identity(path):
    if os.name == "nt":
        from windows_identity import transform
        with open(path, "rb") as stream:
            payload = _read_limited(stream, 16384)
        identity = json.loads(transform(payload, protect=False))
    else:
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
                raise ValueError("Identity must be an owner-only regular file")
            identity = json.loads(_read_limited(stream, 1024))
    if (not isinstance(identity, dict) or set(identity) != {"secret", "issued", "org", "origin"}
            or not all(isinstance(value, str) for value in identity.values())):
        raise ValueError("Invalid worker identity file")
    if not re.fullmatch("[a-f0-9]{64}", identity["secret"]) or not re.fullmatch("[a-f0-9]{8}", identity["issued"]):
        raise ValueError("Invalid worker identity file")
    identity["org"] = str(UUID(identity["org"]))
    identity["origin"] = origin(identity["origin"])
    return identity
