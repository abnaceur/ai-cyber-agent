"""Bounded, passive worker inventory. Unavailable readings remain absent."""
import ctypes
import os
import platform


def memory_mib():
    if os.name == "nt":
        class MemoryStatus(ctypes.Structure):
            _fields_ = [("length", ctypes.c_uint32), ("load", ctypes.c_uint32)] + [
                (name, ctypes.c_uint64) for name in
                ("physical", "available", "page", "available_page", "virtual", "available_virtual", "extended")]
        info = MemoryStatus()
        info.length = ctypes.sizeof(info)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(info)):
            return info.physical // (1024 * 1024)
        return None
    try:
        pages = os.sysconf("SC_PHYS_PAGES")
        size = os.sysconf("SC_PAGE_SIZE")
        return pages * size // (1024 * 1024) if pages > 0 and size > 0 else None
    except (ValueError, OSError, AttributeError):
        return None


def inventory():
    system = {"Darwin": "macOS", "Windows": "Windows", "Linux": "Linux"}.get(platform.system(), "Other")
    arch = platform.machine().lower()
    architecture = {"arm64": "arm64", "aarch64": "arm64", "x86_64": "x86-64", "amd64": "x86-64"}.get(arch, "other")
    result = {"os": system, "architecture": architecture, "python": platform.python_version()}
    cpu, ram = os.cpu_count(), memory_mib()
    if cpu and 0 < cpu <= 65536:
        result["logical_cpus"] = cpu
    if ram and 0 < ram <= 2**40:
        result["memory_mib"] = ram
    # This adapter does not initialize device drivers or probe for accelerators.
    return result
