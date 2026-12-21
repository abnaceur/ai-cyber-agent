"""Print one local Linux configuration snapshot for the AEGIS Assets form."""
import argparse
import json
import sys
from pathlib import Path


# Only these kernel values can be read. The first entry of each value tuple is
# mode 0, the next mode 1, etc. Unknown modes must never become a false reading.
FLAG = (False, True)
SCOPES = {
    "system": {
        "fullAddressRandomization": ("kernel/randomize_va_space", (False, False, True)),
        "restrictedKernelLog": ("kernel/dmesg_restrict", FLAG),
        "protectedHardlinks": ("fs/protected_hardlinks", FLAG),
        "protectedSymlinks": ("fs/protected_symlinks", FLAG),
    },
    "network": {
        "ignoreBroadcastEcho": ("net/ipv4/icmp_echo_ignore_broadcasts", FLAG),
        "synCookiesOnOverflowOnly": ("net/ipv4/tcp_syncookies", (False, True, False)),
        "defaultAcceptRedirects": ("net/ipv4/conf/default/accept_redirects", FLAG),
        "defaultAcceptSourceRoute": ("net/ipv4/conf/default/accept_source_route", FLAG),
    },
}


def capture(scope):
    result = {}
    for field, (key, modes) in SCOPES[scope].items():
        try:
            value = (Path("/proc/sys") / key).read_bytes().strip()
            if value not in (b"0", b"1", b"2"):
                raise ValueError
            result[field] = modes[int(value)]
        except (OSError, ValueError, IndexError):
            raise ValueError(f"Cannot read a supported mode for {key}. No snapshot produced.") from None
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("scope", choices=SCOPES)
    args = parser.parse_args()
    if sys.platform != "linux":
        parser.error("Run on the Linux host whose settings you want to record.")
    try:
        settings = capture(args.scope)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(settings, indent=2))


if __name__ == "__main__":
    main()
