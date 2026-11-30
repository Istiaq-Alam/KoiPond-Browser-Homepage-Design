#!/usr/bin/env python3
"""
KoiPond-Browser-Homepage installer — Linux, macOS and Windows.

Two modes, asked at startup:

  * KoiPond-Browser-Homepage extension (the main target) — asks which installed
    browser should get it, stages it in a stable folder and opens only that
    browser. Chromium is registered as a per-user external extension, so it
    stays installed after the browser restarts; the other browsers get the
    extension page (or the Chrome Web Store listing once EXTENSION_STORE_URL is
    filled in after publishing). Firefox uses its temporary-add-on page.
  * Local homepage — copies the pond to a stable install folder, serves it on a
    loopback HTTP port and points the browser's homepage and Home button at it,
    plus its new-tab page where the browser allows that.

Chromium-family browsers have no user setting for the new-tab URL, so that one
key is written through a minimal managed policy (a JSON file on Linux, a
managed plist on macOS, a registry value on Windows). The homepage, Home button
and "on startup" setting stay user-editable. Firefox has no new-tab policy at
all; the 'New Tab Override' extension is the supported route there.

The local server starts automatically at login: a systemd user service on
Linux, a LaunchAgent on macOS, or a per-user Run key on Windows. On anything
else it runs as a plain background process and the homepage still works while
that process lives.

Everything is reversible: rerun with --uninstall, or read the removal notes
printed at the end.

Usage: python3 install_homepage.py [options]

Run it without a checkout too; the README's one-line command downloads only
this script, and it fetches the current project files into a temporary folder.

Only the Python 3 standard library is used.
"""

from __future__ import annotations

import argparse
import configparser
import hashlib
import io
import json
import os
import plistlib
import re
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

# ---------------------------------------------------------------------------
# Platform basics
# ---------------------------------------------------------------------------
IS_WIN = os.name == "nt"
IS_MAC = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")

SCRIPT_DIR = Path(__file__).resolve().parent
HOME = Path.home()

# The README's one-line installer downloads this script on its own. When the
# script is run outside a checkout, fetch the current project files from here.
REMOTE_REPO = "Istiaq-Alam/KoiPond-Browser-Homepage-Design"
REMOTE_BRANCH = "main"
REMOTE_ARCHIVE = os.environ.get(
    "KOI_SOURCE_ARCHIVE",
    "https://codeload.github.com/%s/tar.gz/refs/heads/%s"
    % (REMOTE_REPO, REMOTE_BRANCH),
)

DEFAULT_PORT = 8787
SERVE_NAME = "koi-serve.py"
MARKER_NAME = ".koi-pond"
EXTENSION_MARKER = ".koi-extension"

# Fill this in after the first Chrome Web Store upload, for example:
#   https://chromewebstore.google.com/detail/koi-pond-browser-homepage/<extension-id>
# While it is empty the extension mode guides the user through "Load unpacked".
EXTENSION_STORE_URL = ""

# Overridable so the installer can be exercised without touching /etc.
POLICY_ROOT = Path(os.environ.get("KOI_POLICY_ROOT", "/etc"))

STATE = {
    "port": DEFAULT_PORT,
    "install_dir": None,
    "site_url": "",
    "browser": None,
    "mode": "extension",
    "server_mode": "",
    "settings_state": "none",
    "new_tab_state": "none",
}

# ---------------------------------------------------------------------------
# Colours and presentation
# ---------------------------------------------------------------------------
def _enable_windows_ansi():
    if not IS_WIN:
        return
    try:
        import ctypes
        kernel32 = ctypes.windll.kernel32
        kernel32.SetConsoleMode(kernel32.GetStdHandle(-11), 7)
    except Exception:
        pass


class C:
    reset = dim = bold = green = gold = blue = red = grey = ""


BANNER_ART = (
    "██╗  ██╗ ██████╗ ██╗    ██████╗  ██████╗ ███╗   ██╗██████╗\n"
    "██║ ██╔╝██╔═══██╗██║    ██╔══██╗██╔═══██╗████╗  ██║██╔══██╗\n"
    "█████╔╝ ██║   ██║██║    ██████╔╝██║   ██║██╔██╗ ██║██║  ██║\n"
    "██╔═██╗ ██║   ██║██║    ██╔═══╝ ██║   ██║██║╚██╗██║██║  ██║\n"
    "██║  ██╗╚██████╔╝██║    ██║     ╚██████╔╝██║ ╚████║██████╔╝\n"
    "╚═╝  ╚═╝ ╚═════╝ ╚═╝    ╚═╝      ╚═════╝ ╚═╝  ╚═══╝╚═════╝"
)
BANNER_COMPACT = "  ~  K O I   P O N D  ~"


def _init_colours():
    if IS_WIN:
        _enable_windows_ansi()
    if not sys.stdout.isatty() or os.environ.get("NO_COLOR"):
        return
    C.reset = "\033[0m"
    C.dim = "\033[2m"
    C.bold = "\033[1m"
    C.green = "\033[38;5;114m"
    C.gold = "\033[38;5;179m"
    C.blue = "\033[38;5;110m"
    C.red = "\033[38;5;174m"
    C.grey = "\033[38;5;245m"


def say(text=""):
    print(text)


def step(text):
    print("\n{0}==>{1} {2}{3}{1}".format(C.gold, C.reset, C.bold, text))


def ok(text):
    print("  {0}[ok]{1} {2}".format(C.green, C.reset, text))


def warn(text):
    print("  {0}[!!]{1} {2}".format(C.gold, C.reset, text))


def bad(text):
    print("  {0}[xx]{1} {2}".format(C.red, C.reset, text))


def note(text):
    print("  {0}{1}{2}".format(C.grey, text, C.reset))


def die(text):
    print("\n{0}[error]{1} {2}\n".format(C.red, C.reset, text), file=sys.stderr)
    raise SystemExit(1)


def term_cols():
    try:
        cols = shutil.get_terminal_size((80, 24)).columns
    except OSError:
        cols = 80
    return max(40, min(82, cols))


def panel_top(title):
    width = term_cols() - 2
    used = len(title) + 3
    print("  {0}+--{1}{2}{3}{1}{0}{4}+{1}".format(
        C.grey, C.reset, C.bold, title, "-" * max(0, width - used)))


def panel_bottom():
    width = term_cols() - 2
    print("  {0}+{1}+{2}".format(C.grey, "-" * (width - 1), C.reset))


def divider():
    print("  {0}{1}{2}".format(C.grey, "." * (term_cols() - 2), C.reset))


def pad_line(text):
    width = term_cols() - 6
    if len(text) > width:
        text = text[:width]
    print("  {0}|{1} {2:<{3}} {0}|{1}".format(C.grey, C.reset, text, width))


def render_banner():
    # A built-in banner keeps the installer looking the same on every OS and
    # avoids depending on figlet/lolcat being installed. The compact version is
    # used for narrow terminals and for redirected output.
    if not sys.stdout.isatty() or term_cols() < 64:
        art = BANNER_COMPACT
    else:
        art = BANNER_ART
    lines = art.splitlines()
    palette = (C.blue, C.blue, C.green, C.green, C.gold, C.gold)
    if C.reset:
        lines = ["{0}{1}{2}".format(palette[i % len(palette)], line, C.reset)
                 for i, line in enumerate(lines)]
    art = "\n".join(lines)
    print("\n" + art)
    print("\n  {0}A quiet pond for your browser home page{1}\n".format(C.dim, C.reset))
    return art, len(lines)


# ---------------------------------------------------------------------------
# Browser definitions
# ---------------------------------------------------------------------------
BROWSER_ORDER = ["google-chrome", "chromium", "microsoft-edge", "brave", "vivaldi", "firefox"]

SPECS = {
    "google-chrome": {
        "name": "Google Chrome",
        "kind": "chromium",
        "procs": ["chrome", "google chrome"],
        "bundle": "com.google.Chrome",
        "reg": r"Software\Policies\Google\Chrome",
        "policy_rel": "opt/chrome/policies/managed",
    },
    "chromium": {
        "name": "Chromium",
        "kind": "chromium",
        "procs": ["chromium", "chromium-browser", "chrome"],
        "bundle": "org.chromium.Chromium",
        "reg": r"Software\Policies\Chromium",
        "policy_rel": "chromium/policies/managed",
    },
    "microsoft-edge": {
        "name": "Microsoft Edge",
        "kind": "chromium",
        "procs": ["msedge", "microsoft edge"],
        "bundle": "com.microsoft.edgemac",
        "reg": r"Software\Policies\Microsoft\Edge",
        "policy_rel": "opt/edge/policies/managed",
    },
    "brave": {
        "name": "Brave",
        "kind": "chromium",
        "procs": ["brave", "brave-browser", "brave browser"],
        "bundle": "com.brave.Browser",
        "reg": r"Software\Policies\BraveSoftware\Brave",
        "policy_rel": "brave/policies/managed",
    },
    "vivaldi": {
        "name": "Vivaldi",
        "kind": "chromium",
        "procs": ["vivaldi", "vivaldi-bin"],
        "bundle": "com.vivaldi.Vivaldi",
        "reg": r"Software\Policies\Vivaldi",
        "policy_rel": "opt/vivaldi/policies/managed",
    },
    "firefox": {
        "name": "Mozilla Firefox",
        "kind": "firefox",
        "procs": ["firefox", "firefox-esr"],
        "bundle": "",
        "reg": "",
        "policy_rel": "",
    },
}


def config_dir(bid):
    """The profile root for a browser on this platform."""
    if IS_WIN:
        local = Path(os.environ.get("LOCALAPPDATA") or HOME / "AppData" / "Local")
        roaming = Path(os.environ.get("APPDATA") or HOME / "AppData" / "Roaming")
        return {
            "google-chrome": local / "Google" / "Chrome" / "User Data",
            "chromium": local / "Chromium" / "User Data",
            "microsoft-edge": local / "Microsoft" / "Edge" / "User Data",
            "brave": local / "BraveSoftware" / "Brave-Browser" / "User Data",
            "vivaldi": local / "Vivaldi" / "User Data",
            "firefox": roaming / "Mozilla" / "Firefox",
        }[bid]
    if IS_MAC:
        support = HOME / "Library" / "Application Support"
        return {
            "google-chrome": support / "Google" / "Chrome",
            "chromium": support / "Chromium",
            "microsoft-edge": support / "Microsoft Edge",
            "brave": support / "BraveSoftware" / "Brave-Browser",
            "vivaldi": support / "Vivaldi",
            "firefox": support / "Firefox",
        }[bid]
    data = Path(os.environ.get("XDG_CONFIG_HOME") or HOME / ".config")
    return {
        "google-chrome": data / "google-chrome",
        "chromium": data / "chromium",
        "microsoft-edge": data / "microsoft-edge",
        "brave": data / "BraveSoftware" / "Brave-Browser",
        "vivaldi": data / "vivaldi",
        "firefox": HOME / ".mozilla" / "firefox",
    }[bid]


def bin_candidates(bid):
    """Absolute app paths first, then PATH command names."""
    apps = [Path("/Applications"), HOME / "Applications"]
    if IS_WIN:
        pf = Path(os.environ.get("PROGRAMFILES") or r"C:\Program Files")
        pf86 = Path(os.environ.get("PROGRAMFILES(X86)") or r"C:\Program Files (x86)")
        local = Path(os.environ.get("LOCALAPPDATA") or HOME / "AppData" / "Local")
        table = {
            "google-chrome": [pf / "Google/Chrome/Application/chrome.exe",
                              pf86 / "Google/Chrome/Application/chrome.exe",
                              local / "Google/Chrome/Application/chrome.exe"],
            "chromium": [pf / "Chromium/Application/chrome.exe",
                         local / "Chromium/Application/chrome.exe"],
            "microsoft-edge": [pf86 / "Microsoft/Edge/Application/msedge.exe",
                               pf / "Microsoft/Edge/Application/msedge.exe"],
            "brave": [pf / "BraveSoftware/Brave-Browser/Application/brave.exe",
                      pf86 / "BraveSoftware/Brave-Browser/Application/brave.exe"],
            "vivaldi": [local / "Vivaldi/Application/vivaldi.exe",
                        pf / "Vivaldi/Application/vivaldi.exe"],
            "firefox": [pf / "Mozilla Firefox/firefox.exe",
                        pf86 / "Mozilla Firefox/firefox.exe"],
        }
        return [str(p) for p in table[bid]]
    if IS_MAC:
        bundle = {
            "google-chrome": "Google Chrome.app/Contents/MacOS/Google Chrome",
            "chromium": "Chromium.app/Contents/MacOS/Chromium",
            "microsoft-edge": "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "brave": "Brave Browser.app/Contents/MacOS/Brave Browser",
            "vivaldi": "Vivaldi.app/Contents/MacOS/Vivaldi",
            "firefox": "Firefox.app/Contents/MacOS/firefox",
        }[bid]
        return [str(a / bundle) for a in apps]
    return {
        "google-chrome": ["google-chrome", "google-chrome-stable"],
        "chromium": ["chromium", "chromium-browser"],
        "microsoft-edge": ["microsoft-edge", "microsoft-edge-stable"],
        "brave": ["brave-browser", "brave"],
        "vivaldi": ["vivaldi", "vivaldi-stable"],
        "firefox": ["firefox", "firefox-esr"],
    }[bid]


def browser_bin(bid):
    for candidate in bin_candidates(bid):
        path = Path(candidate)
        if path.is_absolute():
            if path.is_file():
                return str(path)
        else:
            found = shutil.which(candidate)
            if found:
                return found
    return ""


def no_window_kwargs():
    if IS_WIN:
        return {"creationflags": 0x08000000}  # CREATE_NO_WINDOW
    return {}


def process_names():
    names = set()
    try:
        if IS_WIN:
            out = subprocess.run(["tasklist", "/FO", "CSV", "/NH"],
                                 capture_output=True, text=True, timeout=15,
                                 **no_window_kwargs()).stdout
            for line in out.splitlines():
                if line.startswith('"'):
                    names.add(line.split('","')[0].strip('"').lower())
        else:
            out = subprocess.run(["ps", "-A", "-o", "comm="],
                                 capture_output=True, text=True, timeout=15).stdout
            for line in out.splitlines():
                line = line.strip()
                if line:
                    names.add(os.path.basename(line).lower())
    except (OSError, subprocess.SubprocessError):
        pass
    return names


def browser_running(bid, procs=None):
    names = procs if procs is not None else process_names()
    for proc in SPECS[bid]["procs"]:
        proc = proc.lower()
        if proc in names or (proc + ".exe") in names:
            return True
    return False


def scan_browsers():
    found = []
    for bid in BROWSER_ORDER:
        binary = browser_bin(bid)
        cfg = config_dir(bid)
        if not binary and not cfg.is_dir():
            continue
        version = ""
        if binary:
            try:
                result = subprocess.run([binary, "--version"], capture_output=True,
                                        text=True, timeout=10, **no_window_kwargs())
                version = (result.stdout or result.stderr or "").splitlines()[0].strip()
            except (OSError, subprocess.SubprocessError, IndexError):
                version = ""
            version = version or "installed"
        else:
            version = "profile found, launcher not in PATH"
        found.append({"id": bid, "bin": binary, "version": version,
                      "config": str(cfg)})
    return found


# ---------------------------------------------------------------------------
# Interactive picker
# ---------------------------------------------------------------------------
class Picker:
    """Arrow-key / mouse menu, with the same rows as the shell installer."""

    def __init__(self, labels, title, banner, banner_lines):
        self.labels = labels
        self.title = title
        self.banner = banner
        self.rows_start = banner_lines + 7
        self.index = 0
        self._old_term = None
        self._mouse = False
        self.selected = "\033[7m\033[1m"
        self.selected_reset = "\033[0m"

    # -- terminal plumbing --------------------------------------------------
    def _setup(self):
        # Windows Terminal/conhost support varies; a cleared normal screen is
        # safer there than the alternate-screen buffer. The menu looks the same.
        if IS_WIN:
            sys.stdout.write("\033[?7l\033[?25l\033[2J\033[H")
            sys.stdout.flush()
            return
        sys.stdout.write("\033[?7l\033[?1049h\033[?25l")
        try:
            import termios
            import tty
            self._fd = sys.stdin.fileno()
            self._old_term = termios.tcgetattr(self._fd)
            tty.setcbreak(self._fd)
            self._mouse = True
            sys.stdout.write("\033[?1000h\033[?1002h\033[?1006h")
        except Exception:
            self._old_term = None
        sys.stdout.flush()

    def _restore(self):
        try:
            if self._old_term is not None:
                import termios
                termios.tcsetattr(self._fd, termios.TCSADRAIN, self._old_term)
                self._old_term = None
        except Exception:
            pass
        if IS_WIN:
            sys.stdout.write("\033[?7h\033[?25h\033[2J\033[H")
        else:
            sys.stdout.write("\033[?7h\033[?1000l\033[?1002l\033[?1006l\033[?25h\033[?1049l")
        sys.stdout.flush()
        # Drop a trailing mouse-release or extra key bytes so they cannot answer
        # the next prompt, matching the shell installer.
        if not IS_WIN:
            try:
                import select
                fd = getattr(self, "_fd", None)
                if fd is not None:
                    while select.select([fd], [], [], 0.05)[0]:
                        os.read(fd, 1024)
            except (OSError, ValueError, ImportError):
                pass

    def _getch(self, timeout=None):
        if IS_WIN:
            import msvcrt
            return msvcrt.getwch()
        import select
        ready, _, _ = select.select([self._fd], [], [], timeout)
        if not ready:
            return ""
        return os.read(self._fd, 1).decode("utf-8", "ignore")

    def _read_key(self):
        if IS_WIN:
            import msvcrt
            ch = msvcrt.getwch()
            if ch in ("\x00", "\xe0"):
                code = msvcrt.getwch()
                return {"H": "up", "P": "down", "I": "first", "Q": "last",
                        "G": "first", "O": "last"}.get(code, "")
            if ch in ("\r", "\n", " "):
                return "enter"
            if ch in ("q", "Q"):
                return "quit"
            if ch in ("j", "J"):
                return "down"
            if ch in ("k", "K"):
                return "up"
            return ""

        ch = self._getch()
        if ch == "":
            return "quit"
        if ch in ("\r", "\n", " "):
            return "enter"
        if ch in ("q", "Q"):
            return "quit"
        if ch == "j":
            return "down"
        if ch == "k":
            return "up"
        if ch != "\x1b":
            return ""

        seq = ""
        while True:
            c = self._getch(0.03)
            if c == "":
                break
            seq += c
            if seq in ("[A", "OA", "[B", "OB", "[H", "OH", "[F", "OF", "[Z"):
                break
            if seq.endswith("M") or seq.endswith("m"):
                break
            if len(seq) > 24:
                break

        if seq in ("[A", "OA"):
            return "up"
        if seq in ("[B", "OB"):
            return "down"
        if seq in ("[H", "OH", "[1~"):
            return "first"
        if seq in ("[F", "OF", "[4~"):
            return "last"
        if seq == "[Z":
            return "up"
        if seq.startswith("[<"):
            payload = seq[2:]
            payload = payload[:-1] if payload.endswith(("M", "m")) else payload
            parts = payload.split(";")
            if len(parts) >= 3:
                button = parts[0]
                try:
                    row = int(parts[2])
                except ValueError:
                    return ""
                if button == "0":
                    return "click:%d" % row
                if button == "35":
                    return "hover:%d" % row
                if button == "64":
                    return "wheelup"
                if button == "65":
                    return "wheeldown"
        return ""

    # -- drawing ------------------------------------------------------------
    def _draw(self):
        width = max(20, term_cols() - 6)
        out = ["\033[H\033[2J", self.banner,
               "  {0}A quiet pond for your browser home page{1}".format(C.dim, C.reset), "",
               "  {0}{1}{2}".format(C.bold, self.title, C.reset),
               "  {0}Up/Down, j/k{1}{2} to move".format(
                   C.dim, C.reset, " or mouse wheel" if self._mouse else ""),
               "  {0}Enter{1}{2} to select        q to quit".format(
                   C.dim, C.reset, " or a click" if self._mouse else ""), ""]
        for i, label in enumerate(self.labels):
            label = label[:width]
            if i == self.index:
                out.append("  {0}> {1:<{2}}{3}".format(
                    self.selected, label, width, self.selected_reset))
            else:
                out.append("    " + label)
        sys.stdout.write("\n".join(out) + "\n")
        sys.stdout.flush()

    def run(self):
        """Returns the chosen index, or None when the user quits."""
        self._setup()
        try:
            while True:
                self._draw()
                key = self._read_key()
                if key in ("up", "wheelup"):
                    self.index = max(0, self.index - 1)
                elif key in ("down", "wheeldown"):
                    self.index = min(len(self.labels) - 1, self.index + 1)
                elif key == "first":
                    self.index = 0
                elif key == "last":
                    self.index = len(self.labels) - 1
                elif key == "enter":
                    return self.index
                elif key == "quit":
                    return None
                elif key.startswith(("click:", "hover:")):
                    try:
                        row = int(key.split(":", 1)[1])
                    except ValueError:
                        continue
                    offset = row - self.rows_start
                    if 0 <= offset < len(self.labels):
                        self.index = offset
                        if key.startswith("click:"):
                            return self.index
        finally:
            self._restore()


# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------
def have_systemd():
    if not IS_LINUX:
        return False
    try:
        return subprocess.run(["systemctl", "--user", "show-environment"],
                              capture_output=True, timeout=10).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def is_admin():
    if IS_WIN:
        try:
            import ctypes
            return bool(ctypes.windll.shell32.IsUserAnAdmin())
        except Exception:
            return False
    try:
        return os.geteuid() == 0
    except AttributeError:
        return False


def check_requirements():
    step("Checking this machine")
    missing = 0

    ok("python3 {0}  ({1})".format(sys.version.split()[0], sys.executable))

    if shutil.which("curl"):
        ok("curl available")
    else:
        warn("curl not found - health checks will use python instead")

    if IS_WIN:
        ok("Windows: user-level policy registry and login startup need no admin")
    elif is_admin():
        ok("running as administrator - policies are written directly")
    elif shutil.which("sudo"):
        ok("sudo available (needed for the new-tab policy)")
    else:
        warn("sudo not found; new tabs cannot be redirected on Chromium browsers")

    if IS_LINUX:
        if have_systemd():
            ok("systemd user session (server will start automatically)")
        else:
            warn("no systemd user session - server will run in the background only")
    elif IS_MAC:
        if shutil.which("launchctl"):
            ok("launchd available (server will start automatically)")
        else:
            warn("launchctl not found - server will run in the background only")
    elif IS_WIN:
        ok("login startup will use a per-user Run key")
    else:
        warn("unrecognised platform - the server can run only in the background")

    if missing:
        die("Install the missing requirements above and run the installer again.")


# ---------------------------------------------------------------------------
# Browser selection
# ---------------------------------------------------------------------------
def choose_browser(prompt="Which browser should get the pond?"):
    step("Scanning for installed browsers")
    found = scan_browsers()
    if not found:
        bad("No supported browser found.")
        note("Supported: Chrome, Chromium, Edge, Brave, Vivaldi, Firefox.")
        note("Install one, launch it once, then run this installer again.")
        raise SystemExit(1)
    ok("Found %d browser(s)." % len(found))

    chosen = ARGS.browser
    if chosen:
        match = [e for e in found if e["id"] == chosen]
        if not match:
            die("Browser '%s' is not installed (or was not detected)." % chosen)
        selected = match[0]
    elif sys.stdin.isatty() and sys.stdout.isatty():
        names = process_names()
        labels = []
        for entry in found:
            suffix = "  (running)" if browser_running(entry["id"], names) else ""
            if term_cols() < 64:
                labels.append("%-16s%s" % (SPECS[entry["id"]]["name"], suffix))
            else:
                labels.append("%-16s %-38s%s" % (
                    SPECS[entry["id"]]["name"],
                    entry["version"].split(" built")[0][:38], suffix))
        picker = Picker(labels, prompt, STATE["banner_art"], STATE["banner_lines"])
        index = picker.run()
        if index is None:
            say("\n  Nothing was changed.")
            raise SystemExit(0)
        selected = found[index]
    else:
        selected = found[0]
        note("No terminal: using %s. Pass --browser ID to choose."
             % SPECS[selected["id"]]["name"])

    STATE["browser"] = selected
    ok("Selected: " + SPECS[selected["id"]]["name"])


# ---------------------------------------------------------------------------
# Plan
# ---------------------------------------------------------------------------
def detect_plan():
    browser = STATE["browser"]
    bid = browser["id"]
    spec = SPECS[bid]
    url = STATE["site_url"]
    install_dir = STATE["install_dir"]

    step("Review")
    panel_top("Installation plan")
    pad_line("Browser        " + spec["name"])
    pad_line("Site source    " + str(SCRIPT_DIR))
    pad_line("Install folder " + str(install_dir))
    pad_line("Home page      " + url)
    panel_bottom()
    say("")

    panel_top("What will happen")
    pad_line("1. Copy the page (HTML, CSS, art, scripts) to the install folder.")
    pad_line("2. Start a loopback-only web server so the browser can load it.")
    pad_line("3. Set the homepage (and Home button where available) in its own")
    pad_line("   profile: user-editable, no admin rights.")
    if spec["kind"] == "firefox":
        pad_line("4. Leave new tabs alone: Firefox has no new-tab URL policy; use")
        pad_line("   the 'New Tab Override' extension for that page.")
    else:
        pad_line("4. Point new tabs at the pond with one policy key,")
        pad_line("   NewTabPageLocation (browsers offer no user setting for it).")
    panel_bottom()
    say("")

    note("Your 'On startup' setting (including previous tabs) is left untouched.")
    note("Homepage and Home button stay editable in the browser's Settings.")
    if spec["kind"] != "firefox":
        note("Only the new-tab URL is managed, because Chromium has no preference for it.")
    if not (IS_LINUX or IS_MAC or IS_WIN):
        note("This platform is not one of the tested ones; the server runs in the background.")

    if ARGS.yes:
        return
    say("")
    try:
        answer = input("  {0}Proceed with this install?{1} [Y/n]: ".format(C.bold, C.reset))
    except (EOFError, KeyboardInterrupt):
        raise SystemExit(1)
    if answer.strip().lower() not in ("", "y", "yes"):
        say("")
        say("  Cancelled. Nothing was changed.")
        raise SystemExit(0)


# ---------------------------------------------------------------------------
# Root helpers and policy files
# ---------------------------------------------------------------------------
def policy_root_override():
    return str(POLICY_ROOT) != "/etc"


def ensure_sudo():
    if IS_WIN:
        return False
    if is_admin() or policy_root_override():
        return True
    if not shutil.which("sudo"):
        return False
    try:
        return subprocess.run(["sudo", "-v"]).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def as_root_ok(args):
    if IS_WIN:
        return False
    cmd = args
    if not is_admin() and not policy_root_override():
        cmd = ["sudo"] + args
    try:
        return subprocess.run(cmd, capture_output=True).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def root_write(dest, data):
    """Write bytes as root (or directly under a policy-root override)."""
    dest = Path(dest)
    if IS_WIN:
        return False
    if not as_root_ok(["mkdir", "-p", str(dest.parent)]):
        return False
    handle, tmp = tempfile.mkstemp()
    try:
        with os.fdopen(handle, "wb") as fh:
            fh.write(data)
        return (as_root_ok(["cp", tmp, str(dest)])
                and as_root_ok(["chmod", "644", str(dest)]))
    finally:
        try:
            os.unlink(tmp)
        except OSError:
            pass


def read_maybe_root(path):
    try:
        return Path(path).read_bytes()
    except PermissionError:
        if IS_WIN or policy_root_override():
            return None
        try:
            result = subprocess.run(["sudo", "cat", str(path)], capture_output=True)
        except (OSError, subprocess.SubprocessError):
            return None
        return result.stdout if result.returncode == 0 else None
    except OSError:
        return None


def linux_policy_path(bid):
    rel = SPECS[bid]["policy_rel"]
    return POLICY_ROOT / rel / "koi-pond.json"


def firefox_policy_path():
    return POLICY_ROOT / "firefox" / "policies" / "policies.json"


def mac_policy_path(bid):
    return Path("/Library/Managed Preferences") / (SPECS[bid]["bundle"] + ".plist")


def inspect_firefox_homepage(target, urls):
    """Report whether a shared policies.json still has our Homepage entry.

    Returns 'foreign', 'unreadable', 'merged' or 'empty'.
    """
    try:
        data = json.loads(Path(target).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return "unreadable"
    policies = data.get("policies") or {}
    home = policies.get("Homepage") or {}
    if not isinstance(home, dict) or home.get("URL") not in urls:
        return "foreign"
    return "empty" if len(policies) <= 1 else "merged"


def strip_firefox_homepage(target, urls):
    """Remove only our Homepage entry from a shared policies.json."""
    state = inspect_firefox_homepage(target, urls)
    if state not in ("merged", "empty"):
        return state
    data = json.loads(Path(target).read_text(encoding="utf-8"))
    policies = data.get("policies") or {}
    policies.pop("Homepage", None)
    data["policies"] = policies
    root_write(target, (json.dumps(data, indent=2) + "\n").encode("utf-8"))
    return state


# ---------------------------------------------------------------------------
# Old policies written by install-homepage.sh
# ---------------------------------------------------------------------------
def remove_legacy_policy():
    if not IS_LINUX:
        return
    files = []
    marker = read_marker()
    old_url = marker.get("installed", "")
    for bid in BROWSER_ORDER:
        if SPECS[bid]["kind"] != "chromium":
            continue
        path = linux_policy_path(bid)
        if path.is_file():
            files.append(path)

    ff_policy = firefox_policy_path()
    urls = {STATE["site_url"], old_url}
    ff_state = inspect_firefox_homepage(ff_policy, urls) if ff_policy.is_file() else "none"
    ff_hit = ff_state in ("merged", "empty")

    if not files and not ff_hit:
        return

    step("Replacing the old managed policy")
    note("An earlier version installed a policy that locked homepage settings.")
    if not ensure_sudo():
        warn("No administrator access - the old policy was left in place.")
        note("Run install_homepage.py --uninstall later to clear it.")
        return

    if ARGS.dry_run:
        for path in files:
            note("[dry-run] would remove %s" % path)
        if ff_hit:
            note("[dry-run] would remove the Koi Pond entry from %s" % ff_policy)
        return

    for path in files:
        if as_root_ok(["rm", "-f", str(path)]):
            ok("Removed %s" % path)
    if ff_hit:
        if strip_firefox_homepage(ff_policy, urls) in ("merged", "empty"):
            as_root_ok(["rm", "-f", str(ff_policy) + ".koi-backup"])
            ok("Removed the Koi Pond entry from %s" % ff_policy)
    if SPECS[STATE["browser"]["id"]]["kind"] == "chromium":
        note("A new-tab-only policy is written after the page is installed.")
    else:
        note("Restart the browser to drop the old 'managed' notice.")


# ---------------------------------------------------------------------------
# Copying the site
# ---------------------------------------------------------------------------
POND_PAGE = "pond.html"


def install_items():
    return [POND_PAGE, "style.css", "theme.js", "koishape.js", "watergl.js",
            "project.json", "site.webmanifest", "assets", "src"]


def install_files():
    step("Installing the pond")
    install_dir = STATE["install_dir"]
    if not (SCRIPT_DIR / POND_PAGE).is_file():
        die("pond.html missing - run this from the project folder.")
    if not (SCRIPT_DIR / "src" / "app.bundle.js").is_file():
        die("src/app.bundle.js missing - rebuild the bundle first.")

    if ARGS.dry_run:
        note("[dry-run] would copy: " + " ".join(install_items()))
        note("[dry-run] would copy to: " + str(install_dir))
        return

    try:
        install_dir.mkdir(parents=True, exist_ok=True)
    except OSError:
        die("Cannot create %s" % install_dir)

    if (install_dir / MARKER_NAME).is_file():
        note("Updating the existing installation in place.")
    elif any(install_dir.iterdir()):
        note("%s is not empty and was not created by this installer." % install_dir)
        try:
            answer = input("  {0}Continue and write into it?{1} [y/N]: ".format(C.bold, C.reset))
        except (EOFError, KeyboardInterrupt):
            raise SystemExit(1)
        if answer.strip().lower() not in ("y", "yes"):
            die("Choose another folder with --install-dir.")

    for item in install_items():
        source = SCRIPT_DIR / item
        if not source.exists():
            continue
        # The local server (and the homepage URL) serves the pond at the root,
        # so the site page is installed under its original index.html name.
        dest = install_dir / ("index.html" if item == POND_PAGE else item)
        try:
            if source.is_dir():
                shutil.copytree(source, dest, dirs_exist_ok=True)
            else:
                shutil.copy2(source, dest)
        except OSError as exc:
            die("Failed to copy %s (%s)" % (item, exc))

    write_marker()
    ok("Page installed at %s (%s)." % (install_dir, human_size(install_dir)))


def human_size(path):
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += os.path.getsize(os.path.join(root, name))
            except OSError:
                pass
    for unit in ("B", "K", "M", "G"):
        if total < 1024 or unit == "G":
            return "%d%s" % (total, unit) if unit == "B" else "%.1f%s" % (total, unit)
        total /= 1024.0
    return "?"


def read_marker():
    path = STATE["install_dir"] / MARKER_NAME
    if not path.is_file():
        return {}
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return {}
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else {}
    except ValueError:
        match = re.search(r"^installed\s+(\S+)", text, re.M)
        return {"installed": match.group(1)} if match else {}


def write_marker():
    browser = STATE["browser"] or {}
    data = {
        "installed": STATE["site_url"],
        "browser": browser.get("id", ""),
        "port": STATE["port"],
        "server": STATE["server_mode"],
    }
    try:
        (STATE["install_dir"] / MARKER_NAME).write_text(
            json.dumps(data, indent=2) + "\n", encoding="utf-8")
    except OSError:
        pass


# ---------------------------------------------------------------------------
# Local server
# ---------------------------------------------------------------------------
SERVE_PY = '''#!/usr/bin/env python3
"""Serves the Koi Pond page on loopback only.

Generated by install_homepage.py. Used as the service command on Linux and
macOS, and as the login-start command on Windows.
"""
import functools
import http.server
import socketserver
import sys

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
root = sys.argv[2] if len(sys.argv) > 2 else "."


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


with Server(("127.0.0.1", port), functools.partial(Handler, directory=root)) as httpd:
    httpd.serve_forever()
'''

SERVICE_LABEL = "koi-pond.service"


def systemd_unit_path():
    return HOME / ".config" / "systemd" / "user" / SERVICE_LABEL


def launch_agent_path():
    return HOME / "Library" / "LaunchAgents" / "com.koipond.homepage.plist"


def port_free(port):
    sock = socket.socket()
    try:
        sock.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        sock.close()


def pick_port():
    start = STATE["port"]
    for offset in range(25):
        if port_free(start + offset):
            if offset:
                warn("Port %d is busy; using %d instead." % (start, start + offset))
            STATE["port"] = start + offset
            STATE["site_url"] = "http://127.0.0.1:%d/" % STATE["port"]
            return
    die("No free port between %d and %d. Pass --port." % (start, start + 24))


def page_up():
    try:
        with urllib.request.urlopen(STATE["site_url"], timeout=2) as response:
            return b"<title" in response.read(8192).lower()
    except Exception:
        return False


def wait_for_page():
    for _ in range(25):
        if page_up():
            return True
        time.sleep(0.2)
    return False


def systemd_quote(value):
    if re.search(r'[\s"\']', value):
        return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'
    return value


def write_systemd_unit():
    serve = STATE["install_dir"] / SERVE_NAME
    unit = systemd_unit_path()
    unit.parent.mkdir(parents=True, exist_ok=True)
    text = "\n".join([
        "[Unit]",
        "Description=Koi Pond homepage (local static server)",
        "After=network.target",
        "",
        "[Service]",
        "Type=simple",
        "ExecStart=%s %s %d %s" % (
            systemd_quote(sys.executable), systemd_quote(str(serve)),
            STATE["port"], systemd_quote(str(STATE["install_dir"]))),
        "Restart=on-failure",
        "RestartSec=2",
        "",
        "[Install]",
        "WantedBy=default.target",
        "",
    ])
    unit.write_text(text, encoding="utf-8")
    subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True)
    return subprocess.run(["systemctl", "--user", "enable", "--now", SERVICE_LABEL],
                          capture_output=True).returncode == 0


def write_launch_agent():
    serve = STATE["install_dir"] / SERVE_NAME
    plist = launch_agent_path()
    plist.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "Label": "com.koipond.homepage",
        "ProgramArguments": [sys.executable, str(serve), str(STATE["port"]),
                             str(STATE["install_dir"])],
        "RunAtLoad": True,
        "KeepAlive": True,
        "ProcessType": "Background",
    }
    plist.write_bytes(plistlib.dumps(data))
    subprocess.run(["launchctl", "unload", str(plist)], capture_output=True)
    return subprocess.run(["launchctl", "load", "-w", str(plist)],
                          capture_output=True).returncode == 0


def run_key_command():
    pythonw = Path(sys.executable).with_name("pythonw.exe")
    launcher = pythonw if pythonw.is_file() else Path(sys.executable)
    serve = STATE["install_dir"] / SERVE_NAME
    return '"%s" "%s" %d "%s"' % (launcher, serve, STATE["port"], STATE["install_dir"])


def write_run_key():
    if not IS_WIN:
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Run",
                            0, winreg.KEY_SET_VALUE) as key:
            winreg.SetValueEx(key, "KoiPondHomepage", 0, winreg.REG_SZ, run_key_command())
        return True
    except Exception:
        return False


def remove_run_key():
    if not IS_WIN:
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Run",
                            0, winreg.KEY_SET_VALUE) as key:
            winreg.DeleteValue(key, "KoiPondHomepage")
        return True
    except FileNotFoundError:
        return False
    except Exception:
        return False


def spawn_background():
    serve = STATE["install_dir"] / SERVE_NAME
    kwargs = {}
    if IS_WIN:
        kwargs["creationflags"] = 0x00000008 | 0x08000000  # DETACHED | NO_WINDOW
    else:
        kwargs["start_new_session"] = True
    proc = subprocess.Popen(
        [sys.executable, str(serve), str(STATE["port"]), str(STATE["install_dir"])],
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, **kwargs)
    try:
        (STATE["install_dir"] / (MARKER_NAME + ".pid")).write_text(
            str(proc.pid) + "\n", encoding="utf-8")
    except OSError:
        pass
    return proc.pid


def read_pid():
    path = STATE["install_dir"] / (MARKER_NAME + ".pid")
    try:
        text = path.read_text(encoding="utf-8").strip().splitlines()[0]
    except (OSError, IndexError):
        return None
    return int(text) if text.isdigit() else None


def pid_alive(pid):
    if not pid:
        return False
    if IS_WIN:
        try:
            result = subprocess.run(["tasklist", "/FI", "PID eq %d" % pid],
                                    capture_output=True, text=True, timeout=10,
                                    **no_window_kwargs())
            return str(pid) in result.stdout
        except (OSError, subprocess.SubprocessError):
            return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def kill_pid(pid):
    if not pid_alive(pid):
        return False
    if IS_WIN:
        try:
            subprocess.run(["taskkill", "/PID", str(pid), "/F"],
                           capture_output=True, timeout=10, **no_window_kwargs())
        except (OSError, subprocess.SubprocessError):
            return False
    else:
        try:
            os.kill(pid, signal.SIGTERM)
        except OSError:
            return False
    return True


def stop_server(verbose=True):
    """Stop the server started by a previous run, but keep the files."""
    stopped = False
    if IS_LINUX and systemd_unit_path().is_file():
        subprocess.run(["systemctl", "--user", "disable", "--now", SERVICE_LABEL],
                       capture_output=True)
        try:
            systemd_unit_path().unlink()
        except OSError:
            pass
        subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True)
        stopped = True
        if verbose:
            ok("Stopped and removed koi-pond.service.")
    if IS_MAC and launch_agent_path().is_file():
        subprocess.run(["launchctl", "unload", str(launch_agent_path())],
                       capture_output=True)
        try:
            launch_agent_path().unlink()
        except OSError:
            pass
        stopped = True
        if verbose:
            ok("Stopped and removed the Koi Pond LaunchAgent.")
    if IS_WIN and remove_run_key():
        stopped = True
        if verbose:
            ok("Removed the login-start entry.")
    pid = read_pid()
    if pid and pid_alive(pid):
        if kill_pid(pid):
            stopped = True
            if verbose:
                ok("Stopped the background server (pid %d)." % pid)
    try:
        (STATE["install_dir"] / (MARKER_NAME + ".pid")).unlink()
    except OSError:
        pass
    return stopped


def start_server():
    step("Starting the local server")
    serve = STATE["install_dir"] / SERVE_NAME

    if ARGS.dry_run:
        note("[dry-run] would write %s" % serve)
        if IS_LINUX:
            note("[dry-run] would write %s" % systemd_unit_path())
        elif IS_MAC:
            note("[dry-run] would write %s" % launch_agent_path())
        elif IS_WIN:
            note("[dry-run] would add the KoiPondHomepage Run key")
        note("[dry-run] would run: %s %s %d %s" % (
            sys.executable, serve, STATE["port"], STATE["install_dir"]))
        note("[dry-run] would check %s" % STATE["site_url"])
        return

    serve.write_text(SERVE_PY, encoding="utf-8")

    if IS_LINUX and have_systemd():
        if write_systemd_unit() and (wait_for_page() or wait_for_page()):
            ok("Server running as user service %s on port %d."
               % (SERVICE_LABEL, STATE["port"]))
            STATE["server_mode"] = "systemd"
            return
        if systemd_unit_path().is_file():
            subprocess.run(["systemctl", "--user", "disable", "--now", SERVICE_LABEL],
                           capture_output=True)
            try:
                systemd_unit_path().unlink()
            except OSError:
                pass
            subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True)
        warn("systemd user service did not start; falling back to a background process.")

    if IS_MAC and shutil.which("launchctl"):
        if write_launch_agent() and (wait_for_page() or wait_for_page()):
            ok("Server running as LaunchAgent com.koipond.homepage on port %d."
               % STATE["port"])
            STATE["server_mode"] = "launchd"
            return
        if launch_agent_path().is_file():
            subprocess.run(["launchctl", "unload", str(launch_agent_path())],
                           capture_output=True)
            try:
                launch_agent_path().unlink()
            except OSError:
                pass
        warn("The LaunchAgent did not start; falling back to a background process.")

    if IS_WIN:
        write_run_key()

    pid = spawn_background()
    if wait_for_page():
        ok("Server running in the background (pid %d)." % pid)
        STATE["server_mode"] = "background"
        if IS_WIN:
            note("It also starts at login through the KoiPondHomepage Run key.")
        else:
            note("This one does not survive a reboot on its own.")
    else:
        bad("The page is not answering on %s." % STATE["site_url"])
        die("Server failed to start. Try: %s %s %d \"%s\"" % (
            sys.executable, serve, STATE["port"], STATE["install_dir"]))


# ---------------------------------------------------------------------------
# Browser profile settings
# ---------------------------------------------------------------------------
def chromium_preferences_path(bid):
    cfg = config_dir(bid)
    if not cfg.is_dir():
        return None
    found = []
    candidates = [cfg / "Preferences"] + list(cfg.glob("*/Preferences"))
    for path in candidates:
        if not path.is_file() or "System Profile" in path.parts:
            continue
        try:
            found.append((path.stat().st_mtime, path))
        except OSError:
            continue
    if found:
        found.sort(reverse=True)
        return found[0][1]
    return None


def apply_chromium_homepage(path, url):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    if not isinstance(data, dict):
        return False

    backup = Path(str(path) + ".koi-backup")
    if not backup.exists():
        try:
            shutil.copy2(path, backup)
        except OSError:
            pass

    data["homepage"] = url
    data["homepage_is_newtabpage"] = False
    browser = data.get("browser")
    if not isinstance(browser, dict):
        browser = {}
    browser["show_home_button"] = True
    data["browser"] = browser

    tmp = Path(str(path) + ".koi-tmp")
    try:
        tmp.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        try:
            tmp.unlink()
        except OSError:
            pass
        return False
    return True


def firefox_profile_path(bid):
    base = config_dir(bid)
    profiles = []
    ini = base / "profiles.ini"
    if ini.is_file():
        parser = configparser.RawConfigParser()
        try:
            parser.read(ini, encoding="utf-8")
        except (configparser.Error, UnicodeDecodeError):
            pass
        for section in parser.sections():
            if not section.startswith("Profile"):
                continue
            rel = parser.get(section, "IsRelative", fallback="1") == "1"
            value = parser.get(section, "Path", fallback="")
            if not value:
                continue
            full = (base / value) if rel else Path(value)
            if full.is_dir():
                is_default = parser.get(section, "Default", fallback="0") == "1"
                try:
                    mtime = full.stat().st_mtime
                except OSError:
                    mtime = 0
                profiles.append((is_default, mtime, full))
    if not profiles:
        for prefs in base.glob("*/prefs.js"):
            try:
                profiles.append((False, prefs.parent.stat().st_mtime, prefs.parent))
            except OSError:
                continue
    if not profiles:
        return None
    profiles.sort(reverse=True)
    return profiles[0][2]


def apply_firefox_homepage(profile, url):
    prefs = Path(profile) / "prefs.js"
    backup = Path(str(prefs) + ".koi-backup")
    if prefs.is_file() and not backup.exists():
        try:
            shutil.copy2(prefs, backup)
        except OSError:
            pass
    lines = []
    if prefs.is_file():
        try:
            lines = prefs.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return False
    new_line = 'user_pref("browser.startup.homepage", %s);' % json.dumps(url)
    replaced = False
    for i, old in enumerate(lines):
        if old.strip().startswith('user_pref("browser.startup.homepage"'):
            lines[i] = new_line
            replaced = True
    if not replaced:
        lines.append(new_line)
    tmp = Path(str(prefs) + ".koi-tmp")
    try:
        tmp.write_text("\n".join(lines) + "\n", encoding="utf-8")
        os.replace(tmp, prefs)
    except OSError:
        try:
            tmp.unlink()
        except OSError:
            pass
        return False
    return True


def apply_browser_settings():
    browser = STATE["browser"]
    bid = browser["id"]
    spec = SPECS[bid]
    url = STATE["site_url"]

    step("Setting the homepage in %s" % spec["name"])

    if browser_running(bid):
        warn("%s is running, so its profile was not changed." % spec["name"])
        note("Quit it completely and run this installer again to apply the homepage.")
        STATE["settings_state"] = "running"
        return

    if ARGS.dry_run:
        note("[dry-run] would set the homepage and Home button to %s" % url)
        note("[dry-run] in %s's own profile (homepage settings)." % spec["name"])
        STATE["settings_state"] = "dry"
        return

    if spec["kind"] == "chromium":
        prefs = chromium_preferences_path(bid)
        if prefs is None:
            warn("No %s profile found; set the homepage by hand to %s"
                 % (spec["name"], url))
            STATE["settings_state"] = "manual"
            return
        if not apply_chromium_homepage(prefs, url):
            warn("Could not read %s; set the homepage by hand to %s" % (prefs, url))
            STATE["settings_state"] = "manual"
            return
        ok("Homepage and Home button set in Chromium's own settings.")
        note("Profile: %s" % prefs)
        note("Change them any time in the browser's Settings; nothing is locked.")
        note("Backup kept at %s.koi-backup (used by --uninstall)." % prefs)
        STATE["settings_state"] = "applied"
        return

    profile = firefox_profile_path(bid)
    if profile is None:
        warn("No Firefox profile found; set the homepage by hand to %s" % url)
        STATE["settings_state"] = "manual"
        return
    if not apply_firefox_homepage(profile, url):
        warn("Could not update the Firefox profile; set the homepage by hand to %s" % url)
        STATE["settings_state"] = "manual"
        return
    ok("Firefox homepage set in its own settings.")
    note("Profile: %s" % profile)
    note("Change it any time in Firefox Settings; nothing is locked.")
    note("Backup kept at %s/prefs.js.koi-backup (used by --uninstall)." % profile)
    STATE["settings_state"] = "applied"


# ---------------------------------------------------------------------------
# New tab page policy
# ---------------------------------------------------------------------------
def write_new_tab_policy():
    step("Setting the new tab page")
    spec = SPECS[STATE["browser"]["id"]]
    url = STATE["site_url"]

    if spec["kind"] != "chromium":
        STATE["new_tab_state"] = "manual"
        note("Firefox has neither a setting nor a policy for a custom new-tab URL.")
        note("Install 'New Tab Override' and point it at %s to change new tabs." % url)
        return

    if ARGS.dry_run:
        if IS_WIN:
            note("[dry-run] would set HKCU\\%s\\NewTabPageLocation" % spec["reg"])
        elif IS_MAC:
            note("[dry-run] would write NewTabPageLocation to %s"
                 % mac_policy_path(STATE["browser"]["id"]))
        else:
            note("[dry-run] would write %s with only NewTabPageLocation"
                 % linux_policy_path(STATE["browser"]["id"]))
        STATE["new_tab_state"] = "dry"
        return

    if IS_WIN:
        try:
            import winreg
            with winreg.CreateKeyEx(winreg.HKEY_CURRENT_USER, spec["reg"], 0,
                                    winreg.KEY_SET_VALUE) as key:
                winreg.SetValueEx(key, "NewTabPageLocation", 0, winreg.REG_SZ, url)
            ok("New tabs will open the pond.")
            note("Policy: HKCU\\%s (NewTabPageLocation only)." % spec["reg"])
            note("Homepage, Home button and startup stay editable; restart the browser to apply.")
            STATE["new_tab_state"] = "applied"
        except Exception:
            warn("Could not write the policy registry key; new tabs keep the normal page.")
            STATE["new_tab_state"] = "failed"
        return

    if IS_MAC:
        path = mac_policy_path(STATE["browser"]["id"])
        existing = read_maybe_root(path)
        data = {}
        if existing:
            try:
                loaded = plistlib.loads(existing)
                if isinstance(loaded, dict):
                    data = loaded
            except (ValueError, plistlib.InvalidFileException):
                data = {}
        data["NewTabPageLocation"] = url
        if not ensure_sudo():
            warn("No administrator access, so the new-tab policy was not written.")
            note("Rerun the installer and allow sudo, or use a new-tab extension.")
            STATE["new_tab_state"] = "failed"
            return
        if root_write(path, plistlib.dumps(data)):
            ok("New tabs will open the pond.")
            note("Policy: %s (NewTabPageLocation only)." % path)
            note("Homepage, Home button and startup stay editable; restart the browser to apply.")
            STATE["new_tab_state"] = "applied"
        else:
            warn("Could not write %s; new tabs keep the normal page." % path)
            STATE["new_tab_state"] = "failed"
        return

    path = linux_policy_path(STATE["browser"]["id"])
    if not ensure_sudo():
        warn("No administrator access, so the new-tab policy was not written.")
        note("Rerun the installer and allow sudo, or use a new-tab extension.")
        STATE["new_tab_state"] = "failed"
        return
    payload = (json.dumps({"NewTabPageLocation": url}, indent=2) + "\n").encode("utf-8")
    if root_write(path, payload):
        ok("New tabs will open the pond.")
        note("Policy: %s (NewTabPageLocation only)." % path)
        note("Homepage, Home button and startup stay editable; restart the browser to apply.")
        STATE["new_tab_state"] = "applied"
    else:
        warn("Could not write %s; new tabs keep the normal page." % path)
        note("Set the new tab by hand with a new-tab extension instead.")
        STATE["new_tab_state"] = "failed"


# ---------------------------------------------------------------------------
# Finish
# ---------------------------------------------------------------------------
def finish():
    browser = STATE["browser"]
    spec = SPECS[browser["id"]]
    step("Done")
    panel_top("Koi pond is installed")
    pad_line("Home page  " + STATE["site_url"])
    pad_line("Files      " + str(STATE["install_dir"]))
    if STATE["server_mode"] == "systemd":
        pad_line("Server     systemd user service 'koi-pond.service' (starts at login)")
    elif STATE["server_mode"] == "launchd":
        pad_line("Server     LaunchAgent com.koipond.homepage (starts at login)")
    elif IS_WIN:
        pad_line("Server     background process + login Run key on 127.0.0.1:%d" % STATE["port"])
    else:
        pad_line("Server     background process on 127.0.0.1:%d" % STATE["port"])
    pad_line("Browser    " + spec["name"])
    panel_bottom()

    say("")
    state = STATE["settings_state"]
    if state == "applied":
        note("Homepage set in %s's own settings; change it there any time." % spec["name"])
        note("Startup tabs: your existing setting is left alone.")
    elif state == "running":
        warn("%s was running, so its homepage was not changed." % spec["name"])
        note("Quit it completely and run this installer again to apply the homepage.")
    elif state == "manual":
        note("Set the homepage to %s in %s's settings." % (STATE["site_url"], spec["name"]))
    elif state == "dry":
        note("[dry-run] the homepage was not actually changed.")

    new_tab = STATE["new_tab_state"]
    if new_tab == "applied":
        note("New tabs open the pond through a single NewTabPageLocation policy.")
        note("Homepage, Home button and startup remain editable; only the new-tab URL is managed.")
        note("Restart %s to pick up the new tab page. A 'managed' notice may appear." % spec["name"])
    elif new_tab == "manual":
        note("New tabs: install the 'New Tab Override' extension and set it to %s."
             % STATE["site_url"])
    elif new_tab == "failed":
        warn("New tabs were not changed; the homepage and Home button still work.")
    elif new_tab == "dry":
        note("[dry-run] the new-tab policy was not written.")

    say("")
    panel_top("To undo")
    pad_line("Run: python3 install_homepage.py --uninstall")
    pad_line("It stops the server, removes the files and restores the previous")
    pad_line("homepage where unchanged.")
    if IS_LINUX:
        pad_line("systemctl --user disable --now koi-pond.service   (or kill the pid)")
    elif IS_MAC:
        pad_line("launchctl unload ~/Library/LaunchAgents/com.koipond.homepage.plist")
    elif IS_WIN:
        pad_line("reg delete HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run /v KoiPondHomepage")
    pad_line("rm -rf %s" % STATE["install_dir"])
    panel_bottom()
    say("")

    if not ARGS.dry_run and not ARGS.yes and browser["bin"]:
        if not browser_running(browser["id"]):
            try:
                answer = input("  {0}Open {1} now?{2} [y/N]: ".format(
                    C.bold, spec["name"], C.reset))
            except (EOFError, KeyboardInterrupt):
                answer = ""
            if answer.strip().lower() in ("y", "yes"):
                try:
                    kwargs = {"creationflags": 0x00000008} if IS_WIN else {"start_new_session": True}
                    subprocess.Popen([browser["bin"]], stdin=subprocess.DEVNULL,
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                     **kwargs)
                    ok("Launched %s." % spec["name"])
                except OSError:
                    warn("Could not launch %s." % spec["name"])


# ---------------------------------------------------------------------------
# Uninstall helpers
# ---------------------------------------------------------------------------
def restore_chromium_homepage(backup, urls):
    backup = Path(backup)
    prefs = Path(str(backup)[:-len(".koi-backup")])
    try:
        current = json.loads(prefs.read_text(encoding="utf-8"))
        old = json.loads(backup.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return "unreadable"
    if not isinstance(current, dict):
        return "unreadable"
    if not isinstance(old, dict):
        old = {}

    changed = False
    home_reverted = False
    if current.get("homepage") in urls:
        if "homepage" in old:
            current["homepage"] = old["homepage"]
        else:
            current.pop("homepage", None)
        changed = True
        home_reverted = True
    if current.get("homepage_is_newtabpage") is False:
        if "homepage_is_newtabpage" in old:
            current["homepage_is_newtabpage"] = old["homepage_is_newtabpage"]
        else:
            current.pop("homepage_is_newtabpage", None)
        changed = True
    browser = current.get("browser")
    old_browser = old.get("browser") if isinstance(old.get("browser"), dict) else {}
    if isinstance(browser, dict) and browser.get("show_home_button") is True:
        if "show_home_button" in old_browser:
            browser["show_home_button"] = old_browser["show_home_button"]
        else:
            browser.pop("show_home_button", None)
        changed = True
    # Do not leave an empty "browser" object behind when the original had none.
    if isinstance(browser, dict) and not browser and "browser" not in old:
        current.pop("browser", None)

    if changed:
        tmp = Path(str(prefs) + ".koi-tmp")
        try:
            tmp.write_text(json.dumps(current, separators=(",", ":")), encoding="utf-8")
            os.replace(tmp, prefs)
        except OSError:
            pass
    try:
        backup.unlink()
    except OSError:
        pass
    return "reverted" if home_reverted else "kept"


def restore_firefox_homepage(backup, urls):
    backup = Path(backup)
    prefs = Path(str(backup)[:-len(".koi-backup")])
    pattern = re.compile(r'^\s*user_pref\("browser\.startup\.homepage",\s*(.+)\);\s*$')

    def read(path):
        try:
            return path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return []

    lines = read(prefs)
    old_line = next((line for line in read(backup) if pattern.match(line)), None)
    changed = False
    output = []
    for line in lines:
        match = pattern.match(line)
        if not match:
            output.append(line)
            continue
        try:
            value = json.loads(match.group(1))
        except ValueError:
            value = None
        if value not in urls:
            output.append(line)
            continue
        changed = True
        if old_line is not None:
            output.append(old_line)

    if changed:
        tmp = Path(str(prefs) + ".koi-tmp")
        try:
            tmp.write_text("\n".join(output) + "\n", encoding="utf-8")
            os.replace(tmp, prefs)
        except OSError:
            pass
    try:
        backup.unlink()
    except OSError:
        pass
    return "reverted" if changed else "kept"


def find_backups():
    chromium_backups = []
    firefox_backups = []
    for bid in BROWSER_ORDER:
        cfg = config_dir(bid)
        if not cfg.is_dir():
            continue
        if SPECS[bid]["kind"] == "chromium":
            chromium_backups.extend(cfg.glob("Preferences.koi-backup"))
            chromium_backups.extend(cfg.glob("*/Preferences.koi-backup"))
        else:
            firefox_backups.extend(cfg.glob("*/prefs.js.koi-backup"))
    return chromium_backups, firefox_backups


def windows_policy_url(bid):
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, SPECS[bid]["reg"]) as key:
            value, _kind = winreg.QueryValueEx(key, "NewTabPageLocation")
        return value
    except Exception:
        return ""


def remove_windows_policy(urls):
    if not IS_WIN:
        return 0
    removed = 0
    try:
        import winreg
    except ImportError:
        return 0
    for bid in BROWSER_ORDER:
        if SPECS[bid]["kind"] != "chromium":
            continue
        key_path = SPECS[bid]["reg"]
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0,
                                winreg.KEY_READ | winreg.KEY_SET_VALUE) as key:
                try:
                    value, _kind = winreg.QueryValueEx(key, "NewTabPageLocation")
                except FileNotFoundError:
                    continue
                if value in urls:
                    winreg.DeleteValue(key, "NewTabPageLocation")
                    removed += 1
        except FileNotFoundError:
            continue
        except OSError:
            continue
    return removed


def mac_policy_state(bid, urls):
    path = mac_policy_path(bid)
    if not path.exists():
        return "none"
    raw = read_maybe_root(path)
    if not raw:
        return "none"
    try:
        data = plistlib.loads(raw)
    except (ValueError, plistlib.InvalidFileException):
        return "unreadable"
    if not isinstance(data, dict):
        return "unreadable"
    if data.get("NewTabPageLocation") not in urls:
        return "foreign"
    return "ours"


def remove_mac_policy(bid, urls, dry_run):
    path = mac_policy_path(bid)
    state = mac_policy_state(bid, urls)
    if state not in ("ours",):
        return state
    if dry_run:
        return "dry"
    raw = read_maybe_root(path)
    try:
        data = plistlib.loads(raw or b"{}")
    except (ValueError, plistlib.InvalidFileException):
        return "unreadable"
    if not isinstance(data, dict):
        return "unreadable"
    data.pop("NewTabPageLocation", None)
    if data:
        return "reverted" if root_write(path, plistlib.dumps(data)) else "failed"
    return "removed" if as_root_ok(["rm", "-f", str(path)]) else "failed"


# ---------------------------------------------------------------------------
# Uninstall
# ---------------------------------------------------------------------------
def uninstall():
    step("Uninstalling the pond")

    install_dir = STATE["install_dir"]
    marker = read_marker()
    installed_url = marker.get("installed", "")
    default_url = "http://127.0.0.1:%d/" % STATE["port"]
    urls = {u for u in (installed_url, default_url) if u}

    chromium_policies = []
    if IS_LINUX:
        for bid in BROWSER_ORDER:
            if SPECS[bid]["kind"] != "chromium":
                continue
            path = linux_policy_path(bid)
            if path.is_file():
                chromium_policies.append(path)

    ff_policy = firefox_policy_path() if IS_LINUX else None
    ff_state = "none"
    ff_has_match = False
    ff_data = None
    if ff_policy is not None and ff_policy.is_file():
        try:
            ff_data = json.loads(ff_policy.read_text(encoding="utf-8"))
            policies = ff_data.get("policies") or {}
            home = policies.get("Homepage") or {}
            if isinstance(home, dict) and home.get("URL") in urls:
                ff_state = "empty" if len(policies) <= 1 else "merged"
                ff_has_match = True
            else:
                ff_state = "foreign"
        except (OSError, ValueError):
            ff_state = "unreadable"

    win_policy_hits = 0
    if IS_WIN:
        for bid in BROWSER_ORDER:
            if SPECS[bid]["kind"] == "chromium" and windows_policy_url(bid) in urls:
                win_policy_hits += 1

    mac_policy_hits = 0
    if IS_MAC:
        for bid in BROWSER_ORDER:
            if SPECS[bid]["kind"] == "chromium" and mac_policy_state(bid, urls) == "ours":
                mac_policy_hits += 1

    chrome_backups, ff_backups = find_backups()

    pid = read_pid()
    unit_present = IS_LINUX and systemd_unit_path().is_file()
    agent_present = IS_MAC and launch_agent_path().is_file()
    run_present = IS_WIN and bool(windows_run_value())
    dir_present = install_dir.is_dir()

    if not (chromium_policies or ff_has_match or unit_present or agent_present
            or run_present or pid or dir_present or chrome_backups or ff_backups
            or win_policy_hits or mac_policy_hits):
        say("")
        ok("Nothing to remove - no installed pond was found.")
        note("Looked in %s, the browser profiles and the policy locations." % install_dir)
        return

    panel_top("Uninstall plan")
    if IS_WIN:
        pad_line("Browser policy  remove %d Koi Pond registry value(s)" % win_policy_hits)
    elif IS_MAC:
        pad_line("Browser policy  remove %d Koi Pond managed plist(s)" % mac_policy_hits)
    elif chromium_policies:
        pad_line("Browser policy  remove %d koi-pond.json file(s)" % len(chromium_policies))
        for path in chromium_policies:
            pad_line("                %s" % path)
    else:
        pad_line("Browser policy  no Koi Pond policy file found")
    if IS_LINUX:
        if ff_state == "merged":
            pad_line("Firefox policy  remove the Koi Pond Homepage entry")
        elif ff_state == "empty":
            pad_line("Firefox policy  remove the last entry (Koi Pond Homepage)")
        elif ff_state == "unreadable":
            pad_line("Firefox policy  unreadable - left unchanged")
        elif ff_state == "foreign":
            pad_line("Firefox policy  no Koi Pond Homepage - left unchanged")
        else:
            pad_line("Firefox policy  not configured")
    for backup in chrome_backups + ff_backups:
        pad_line("Homepage        restore the previous value in")
        pad_line("                %s" % str(backup)[:-len(".koi-backup")])
    if unit_present:
        pad_line("Server          stop and remove koi-pond.service")
    elif agent_present:
        pad_line("Server          stop and remove the Koi Pond LaunchAgent")
    elif run_present:
        pad_line("Server          remove the login Run key")
    elif pid:
        pad_line("Server          stop background server (pid %d)" % pid)
    else:
        pad_line("Server          no background server recorded")
    if (install_dir / MARKER_NAME).is_file():
        pad_line("Files           remove %s" % install_dir)
    elif dir_present:
        pad_line("Files           keep %s (no installer marker)" % install_dir)
    else:
        pad_line("Files           no installed folder")
    panel_bottom()

    if not ARGS.yes and not ARGS.dry_run:
        say("")
        try:
            answer = input("  {0}Remove all of the above?{1} [y/N]: ".format(C.bold, C.reset))
        except (EOFError, KeyboardInterrupt):
            raise SystemExit(1)
        if answer.strip().lower() not in ("y", "yes"):
            say("")
            say("  Cancelled. Nothing was changed.")
            return

    step("Removing")

    for path in chromium_policies:
        if ARGS.dry_run:
            note("[dry-run] would remove %s" % path)
        elif as_root_ok(["rm", "-f", str(path)]):
            ok("Removed %s" % path)

    if ff_has_match and ff_policy is not None:
        if ARGS.dry_run:
            note("[dry-run] would remove the Koi Pond Homepage entry from %s" % ff_policy)
        else:
            policies = ff_data.get("policies") or {}
            policies.pop("Homepage", None)
            ff_data["policies"] = policies
            if root_write(ff_policy, (json.dumps(ff_data, indent=2) + "\n").encode("utf-8")):
                ok("Removed the Koi Pond Homepage entry from the Firefox policy.")
                as_root_ok(["rm", "-f", str(ff_policy) + ".koi-backup"])
            else:
                warn("Could not update %s - remove the Homepage entry by hand." % ff_policy)

    if IS_WIN and win_policy_hits:
        if ARGS.dry_run:
            note("[dry-run] would remove the Koi Pond NewTabPageLocation registry value(s)")
        else:
            removed = remove_windows_policy(urls)
            if removed:
                ok("Removed %d Koi Pond registry value(s)." % removed)

    if IS_MAC and mac_policy_hits:
        for bid in BROWSER_ORDER:
            if SPECS[bid]["kind"] != "chromium":
                continue
            if mac_policy_state(bid, urls) != "ours":
                continue
            state = remove_mac_policy(bid, urls, ARGS.dry_run)
            if state == "dry":
                note("[dry-run] would remove the Koi Pond entry from %s"
                     % mac_policy_path(bid))
            elif state in ("reverted", "removed"):
                ok("Removed the Koi Pond entry from %s" % mac_policy_path(bid))
            elif state == "failed":
                warn("Could not update %s - remove the entry by hand." % mac_policy_path(bid))

    if chrome_backups or ff_backups:
        names = process_names()
        if any(browser_running(bid, names) for bid in BROWSER_ORDER):
            warn("A browser is running; quit it before uninstalling or the restored file may be overwritten.")
        for backup in chrome_backups:
            if ARGS.dry_run:
                note("[dry-run] would restore the homepage in %s"
                     % str(backup)[:-len(".koi-backup")])
                continue
            state = restore_chromium_homepage(backup, urls)
            if state == "reverted":
                ok("Restored the previous homepage in %s" % str(backup)[:-len(".koi-backup")])
            elif state == "kept":
                note("Homepage in %s was changed since install - left alone."
                     % str(backup)[:-len(".koi-backup")])
            else:
                warn("Could not restore %s - set the homepage by hand."
                     % str(backup)[:-len(".koi-backup")])
        for backup in ff_backups:
            if ARGS.dry_run:
                note("[dry-run] would restore the homepage in %s"
                     % str(backup)[:-len(".koi-backup")])
                continue
            state = restore_firefox_homepage(backup, urls)
            if state == "reverted":
                ok("Restored the previous homepage in %s" % str(backup)[:-len(".koi-backup")])
            elif state == "kept":
                note("Homepage in %s was changed since install - left alone."
                     % str(backup)[:-len(".koi-backup")])
            else:
                warn("Could not restore %s - set the homepage by hand."
                     % str(backup)[:-len(".koi-backup")])

    if ARGS.dry_run:
        if unit_present:
            note("[dry-run] would stop and remove koi-pond.service")
        if agent_present:
            note("[dry-run] would unload the Koi Pond LaunchAgent")
        if run_present:
            note("[dry-run] would remove the login Run key")
        if pid:
            note("[dry-run] would stop pid %s" % pid)
        if (install_dir / MARKER_NAME).is_file():
            note("[dry-run] would remove %s" % install_dir)
    else:
        stop_server(verbose=True)
        if (install_dir / MARKER_NAME).is_file():
            try:
                shutil.rmtree(install_dir)
                ok("Removed %s." % install_dir)
            except OSError as exc:
                warn("Could not remove %s (%s)." % (install_dir, exc))
        elif dir_present:
            warn("Left %s alone: it has no installer marker." % install_dir)
            note("Remove it yourself if you are sure it is the pond copy.")

    say("")
    if ARGS.dry_run:
        note("[dry-run] nothing was changed.")
    else:
        panel_top("Koi pond is uninstalled")
        pad_line("Browser policy  cleared where present")
        pad_line("Homepage        previous value restored where unchanged")
        pad_line("Server          stopped")
        pad_line("Files           removed")
        panel_bottom()
        say("")
        note("Restart any open browser so the old homepage goes away.")
    say("")


def windows_run_value():
    if not IS_WIN:
        return ""
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Run") as key:
            value, _kind = winreg.QueryValueEx(key, "KoiPondHomepage")
        return value
    except Exception:
        return ""


# ---------------------------------------------------------------------------
# Command line
# ---------------------------------------------------------------------------
USAGE = """KoiPond-Browser-Homepage installer (Linux, macOS, Windows)

Usage: python3 install_homepage.py [options]

Modes (asked at startup; extension is the default):
      --extension    Ask which browser should get the KoiPond-Browser-Homepage
                     extension, then stage it and show that browser's install
                     steps (or open the store listing once it is published)
      --homepage     Install the page locally as the browser homepage + server

Options:
  -b, --browser ID   Skip the picker and use this browser id (extension or
                     homepage mode) (google-chrome, chromium, microsoft-edge,
                     brave, vivaldi, firefox)
  -p, --port N       Loopback port for the local server (default 8787)
  -d, --install-dir  Where to copy the site (default below)
  -u, --uninstall    Remove the local homepage install, server and policies
      --uninstall-extension
                     Remove the staged KoiPond extension and show how to remove
                     its card from the browser's extension panel
      --no-open      Do not open the browser after installing the extension
      --dry-run      Show every action without changing anything
  -y, --yes          Accept the final confirmation automatically
  -h, --help         Show this help

Extension mode asks which installed browser should receive the extension, then
stages dist/koi-pond-browser-homepage in a stable folder and opens only that
browser. Pass --browser ID to skip the picker (for example --browser
microsoft-edge). Chromium is registered in its per-user external extensions
folder, so it stays installed across restarts; Edge, Brave and Vivaldi can open
with the staged extension already loaded for that session, and Google Chrome
137+ requires the one-time Load unpacked confirmation. Firefox opens
about:debugging for Load Temporary Add-on. Set EXTENSION_STORE_URL near the top
of this script after publishing to the Chrome Web Store to offer the one-click
Chromium store install instead. The extension keeps working offline and requests
browsing history only for the recent-sites row.

Homepage and Home button are ordinary profile settings you can change in the
browser at any time. A tiny loopback-only static server gives the page one
stable http(s) URL. It starts at login through a systemd user service (Linux),
a LaunchAgent (macOS) or a per-user Run key (Windows).

Chrome, Chromium, Edge and Brave have no setting for a custom new-tab URL, so
the installer adds one minimal policy key (NewTabPageLocation) for that page
only. Firefox has no new-tab policy at all; use 'New Tab Override' there.

Default install folder:
  Linux   ~/.local/share/koi-pond
  macOS   ~/Library/Application Support/KoiPond
  Windows %LOCALAPPDATA%\\KoiPond
"""


def parse_args(argv):
    parser = argparse.ArgumentParser(add_help=False, usage=argparse.SUPPRESS,
                                     description="KoiPond-Browser-Homepage installer")
    parser.add_argument("-b", "--browser", default="")
    parser.add_argument("-p", "--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("-d", "--install-dir", default="")
    parser.add_argument("--extension", action="store_true")
    parser.add_argument("--homepage", action="store_true")
    parser.add_argument("-u", "--uninstall", action="store_true")
    parser.add_argument("--uninstall-extension", action="store_true")
    parser.add_argument("--no-open", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("-y", "--yes", action="store_true")
    parser.add_argument("-h", "--help", action="store_true")
    args, unknown = parser.parse_known_args(argv)
    if unknown:
        print("Unknown option: %s" % unknown[0], file=sys.stderr)
        print(USAGE, file=sys.stderr)
        raise SystemExit(2)
    if args.help:
        print(USAGE)
        raise SystemExit(0)
    if not (1 <= args.port <= 65535):
        die("Port must be between 1 and 65535.")
    if args.browser and args.browser not in SPECS:
        die("Unknown browser id '%s'. Use one of: %s"
            % (args.browser, ", ".join(BROWSER_ORDER)))
    if args.extension and args.homepage:
        die("Choose one mode: --extension or --homepage.")
    return args


def default_install_dir():
    if IS_WIN:
        local = Path(os.environ.get("LOCALAPPDATA") or HOME / "AppData" / "Local")
        return local / "KoiPond"
    if IS_MAC:
        return HOME / "Library" / "Application Support" / "KoiPond"
    xdg = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local" / "share")
    return xdg / "koi-pond"


# ---------------------------------------------------------------------------
# Mode selection
# ---------------------------------------------------------------------------
def choose_mode():
    """Extension first (the main product), local homepage second."""
    if ARGS.extension:
        mode = "extension"
    elif ARGS.homepage:
        mode = "homepage"
    elif sys.stdin.isatty() and sys.stdout.isatty():
        if term_cols() < 64:
            labels = [
                "KoiPond extension       recommended",
                "Local homepage          homepage + Home",
                "Uninstall extension     remove files",
            ]
        else:
            labels = [
                "KoiPond extension       recommended for every new tab",
                "Local homepage          browser homepage + Home button",
                "Uninstall extension     remove the staged extension",
            ]
        picker = Picker(labels, "What should this installer do?",
                        STATE["banner_art"], STATE["banner_lines"])
        index = picker.run()
        if index is None:
            say("\n  Nothing was changed.")
            raise SystemExit(0)
        mode = ("extension", "homepage", "uninstall-extension")[index]
    else:
        mode = "extension"
        note("No terminal: using the KoiPond extension mode (--homepage for the local page).")

    STATE["mode"] = mode
    ok("Mode: " + {"extension": "KoiPond extension",
                    "homepage": "Local homepage",
                    "uninstall-extension": "Uninstall extension"}[mode])


# ---------------------------------------------------------------------------
# Extension mode
# ---------------------------------------------------------------------------
def default_extension_dir():
    if IS_WIN:
        local = Path(os.environ.get("LOCALAPPDATA") or HOME / "AppData" / "Local")
        return local / "KoiPond-Browser-Homepage"
    if IS_MAC:
        return HOME / "Library" / "Application Support" / "KoiPond-Browser-Homepage"
    xdg = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local" / "share")
    return xdg / "koi-pond-browser-homepage"


def extension_dest():
    """KOI_EXTENSION_DIR lets the installer be tested without touching $HOME."""
    override = os.environ.get("KOI_EXTENSION_DIR")
    if override:
        return Path(override).expanduser().resolve()
    return default_extension_dir()


def extension_build_dir():
    return SCRIPT_DIR / "dist" / "koi-pond-browser-homepage"


def extension_version(build):
    try:
        data = json.loads((build / "manifest.json").read_text(encoding="utf-8"))
        return str(data.get("version") or "unknown")
    except (OSError, ValueError):
        return "unknown"


def ensure_extension_build():
    build = extension_build_dir()
    if (build / "manifest.json").is_file():
        ok("Using the extension build in %s." % build)
        return build

    builder = SCRIPT_DIR / "tools" / "build-extension.py"
    if not builder.is_file():
        die("The extension build is missing and tools/build-extension.py was not found.")
    step("Building the extension")
    note("Using the pre-compiled bundle; Node.js is not required.")
    try:
        result = subprocess.run(
            [sys.executable, str(builder), "--no-bundle", "--no-zip"],
            cwd=str(SCRIPT_DIR))
    except OSError as exc:
        die("Could not run the extension builder (%s)." % exc)
    if result.returncode != 0 or not (build / "manifest.json").is_file():
        die("The extension build failed. Run: python3 tools/build-extension.py")
    ok("Extension built.")
    return build


def stage_extension(build):
    dest = extension_dest()
    if ARGS.dry_run:
        note("[dry-run] would copy %s to %s" % (build, dest))
        return dest
    if dest.exists() and not dest.is_dir():
        die("%s exists and is not a folder. Choose another path with KOI_EXTENSION_DIR." % dest)
    if dest.exists():
        if not (dest / EXTENSION_MARKER).is_file() and any(dest.iterdir()):
            die("%s already exists and was not created by this installer. "
                "Choose another folder with KOI_EXTENSION_DIR." % dest)
        shutil.rmtree(dest)
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(build, dest)
        (dest / EXTENSION_MARKER).write_text(
            "Staged by install_homepage.py\n", encoding="utf-8")
    except OSError as exc:
        die("Could not stage the extension in %s (%s)." % (dest, exc))
    ok("Extension staged at %s." % dest)
    return dest


# ---------------------------------------------------------------------------
# Persistent install for Chromium
# ---------------------------------------------------------------------------
# Chromium on Linux and macOS reads "external" extensions from a per-user
# folder. An external extension is installed at startup and stays installed, so
# it survives closing the browser - unlike --load-extension, which only lasts
# for one session. Chromium packs the staged folder into a CRX itself
# (--pack-extension), so no signing tool is needed and the user's profile is
# never touched while the browser is running.
def crx_paths(dest):
    """The CRX and signing key Chromium's packer writes next to a staged folder."""
    dest = Path(dest)
    return Path(str(dest) + ".crx"), Path(str(dest) + ".pem")


def external_extensions_dir(bid):
    return config_dir(bid) / "External Extensions"


def external_crx_supported(bid):
    """Only real Chromium has the per-user external extensions folder.

    Google Chrome reads only the system-wide folder on Linux, and the other
    Chromium browsers did not adopt Chromium's per-user path, so they keep the
    existing one-session behaviour.
    """
    return bid == "chromium" and (IS_LINUX or IS_MAC)


def _crx_varint(blob, index):
    value = 0
    shift = 0
    while index < len(blob):
        byte = blob[index]
        index += 1
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value, index
        shift += 7
    raise ValueError("truncated CRX header")


def _crx_fields(blob):
    index = 0
    while index < len(blob):
        key, index = _crx_varint(blob, index)
        number, wire = key >> 3, key & 7
        if wire == 2:
            length, index = _crx_varint(blob, index)
            yield number, blob[index:index + length]
            index += length
        elif wire == 0:
            value, index = _crx_varint(blob, index)
            yield number, value
        else:
            raise ValueError("unsupported CRX header")


def crx_extension_id(path):
    """The 32-letter id Chromium derives from a CRX's signing key."""
    try:
        data = Path(path).read_bytes()
        if len(data) < 12 or data[:4] != b"Cr24":
            return ""
        version, header_len = struct.unpack("<II", data[4:12])
        if version != 3:
            return ""
        for number, proof in _crx_fields(data[12:12 + header_len]):
            if number != 2:  # sha256_with_rsa
                continue
            for field, value in _crx_fields(proof):
                if field == 1 and value:  # public_key
                    digest = hashlib.sha256(value).hexdigest()[:32]
                    return "".join(chr(ord("a") + int(c, 16)) for c in digest)
    except (OSError, ValueError, struct.error):
        pass
    return ""


def crx_manifest(path):
    """The manifest inside a CRX, or {} when the file is not a CRX."""
    try:
        data = Path(path).read_bytes()
        if len(data) < 12 or data[:4] != b"Cr24":
            return {}
        version, header_len = struct.unpack("<II", data[4:12])
        if version != 3:
            return {}
        with zipfile.ZipFile(io.BytesIO(data[12 + header_len:])) as archive:
            return json.loads(archive.read("manifest.json").decode("utf-8"))
    except (KeyError, OSError, ValueError, struct.error, zipfile.BadZipFile):
        return {}


def pack_extension(browser_bin, dest, version):
    """Pack the staged folder into a signed CRX with Chromium itself.

    The .pem next to the folder is reused, so reinstalling a newer version
    keeps the same extension id and replaces the old copy instead of leaving a
    second card behind.
    """
    if not browser_bin:
        return None
    crx, key = crx_paths(dest)
    command = [browser_bin, "--no-message-box", "--pack-extension=%s" % dest]
    if key.is_file():
        command.insert(1, "--pack-extension-key=%s" % key)
    try:
        subprocess.run(command, stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       timeout=180, **no_window_kwargs())
    except (OSError, subprocess.SubprocessError):
        return None
    ext_id = crx_extension_id(crx) if crx.is_file() else ""
    if not ext_id or str(crx_manifest(crx).get("version", "")) != str(version):
        return None
    if not IS_WIN:
        try:
            key.chmod(0o600)  # the signing key should not be world-readable
        except OSError:
            pass
    return {"crx": crx, "key": key, "id": ext_id}


def install_external_extension(bid, packed, version):
    folder = external_extensions_dir(bid)
    path = folder / (packed["id"] + ".json")
    try:
        folder.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({
            "external_crx": str(packed["crx"]),
            "external_version": version,
        }, indent=2) + "\n", encoding="utf-8")
    except OSError as exc:
        warn("Could not register the extension with %s (%s)."
             % (SPECS[bid]["name"], exc))
        return None
    return path


def external_registration_files(dests):
    """JSON files that point Chromium at one of our staged CRX builds."""
    crx_files = {str(crx_paths(dest)[0]) for dest in dests}
    found = []
    for bid in BROWSER_ORDER:
        if SPECS[bid]["kind"] != "chromium":
            continue
        folder = external_extensions_dir(bid)
        if not folder.is_dir():
            continue
        for path in sorted(folder.glob("*.json")):
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if str(data.get("external_crx") or "") in crx_files:
                found.append(path)
    return found


def open_browser_url(entry, url):
    """Open a URL in one specific browser, never the desktop default."""
    if not entry or not entry.get("bin"):
        return False
    kwargs = {"creationflags": 0x00000008} if IS_WIN else {"start_new_session": True}
    try:
        subprocess.Popen([entry["bin"], url],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, **kwargs)
        return True
    except OSError:
        return False


def launch_browser(entry):
    """Start the browser normally; its first tab is the new-tab page."""
    if not entry or not entry.get("bin"):
        return False
    kwargs = {"creationflags": 0x00000008} if IS_WIN else {"start_new_session": True}
    try:
        subprocess.Popen([entry["bin"]],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, **kwargs)
        return True
    except OSError:
        return False


def extensions_url(bid):
    return ("about:debugging#/runtime/this-firefox"
            if SPECS[bid]["kind"] == "firefox" else "chrome://extensions/")


def open_extensions_page(browser=None):
    entry = browser or STATE.get("browser")
    if not entry:
        found = [item for item in scan_browsers()
                 if SPECS[item["id"]]["kind"] == "chromium" and item["bin"]]
        if not found:
            note("No Chromium browser was detected; open chrome://extensions by hand.")
            return False
        entry = found[0]
    url = extensions_url(entry["id"])
    if not open_browser_url(entry, url):
        note("Could not open %s; open %s by hand." % (entry["bin"], url))
        return False
    ok("Opened %s in %s." % (url, SPECS[entry["id"]]["name"]))
    return True


def launch_browser_with_extension(dest, browser=None):
    """Open the selected browser's extension panel, loading where allowed.

    Only the browser chosen by the user is launched. Chromium, Edge, Brave and
    Vivaldi accept --load-extension; Google Chrome ignores it from Chrome 137.
    Firefox opens its temporary-add-on page for the manual picker.
    """
    entry = browser or STATE.get("browser")
    if not entry:
        note("No target browser was selected; open the extension panel by hand.")
        return False
    bid = entry["id"]
    name = SPECS[bid]["name"]
    if not entry.get("bin"):
        note("%s was detected by profile only; open %s by hand."
             % (name, extensions_url(bid)))
        return False

    if SPECS[bid]["kind"] == "firefox":
        url = extensions_url(bid)
        if not open_browser_url(entry, url):
            note("Could not open %s; open %s by hand." % (name, url))
            return False
        ok("Opened %s." % name)
        note("Use Load Temporary Add-on and choose manifest.json in %s." % dest)
        note("Firefox removes temporary add-ons when it restarts.")
        return True

    running = browser_running(bid)
    branded_chrome = bid == "google-chrome"
    command = [entry["bin"]]
    if not running and not branded_chrome:
        command.append("--load-extension=%s" % dest)
    command.append("chrome://extensions/")
    kwargs = {"creationflags": 0x00000008} if IS_WIN else {"start_new_session": True}
    try:
        subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, **kwargs)
    except OSError:
        note("Could not open %s; open chrome://extensions by hand." % name)
        return False

    if running:
        note("%s is already running, so the staged extension could not be added "
             "automatically. Close the browser and rerun this installer, or use "
             "Load unpacked in the panel that just opened." % name)
    elif branded_chrome:
        note("Google Chrome requires Developer mode + Load unpacked for this "
             "one-time confirmation; Chrome 137+ ignores automatic loading.")
    else:
        ok("Opened %s with the extension loaded." % name)
        note("The card stays in the extension panel for this browser session.")
    ok("Opened the extension panel in %s." % name)
    return True


def extension_uninstall_dirs():
    """Current and pre-rename staged folders, unless KOI_EXTENSION_DIR is set."""
    if os.environ.get("KOI_EXTENSION_DIR"):
        return [extension_dest()]
    dirs = [extension_dest()]
    if IS_WIN:
        local = Path(os.environ.get("LOCALAPPDATA") or HOME / "AppData" / "Local")
        dirs.append(local / "KoiPondExtension")
    elif IS_MAC:
        dirs.append(HOME / "Library" / "Application Support" / "KoiPondExtension")
    else:
        xdg = Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local" / "share")
        dirs.append(xdg / "koi-pond-extension")
    unique = []
    for path in dirs:
        if path not in unique:
            unique.append(path)
    return unique


def uninstall_extension():
    step("Uninstalling the KoiPond-Browser-Homepage extension")
    candidates = extension_uninstall_dirs()
    removable = [path for path in candidates
                 if path.is_dir() and (path / EXTENSION_MARKER).is_file()]
    unmarked = [path for path in candidates
                if path.is_dir() and path not in removable]
    registrations = external_registration_files(candidates)
    packages = [path for dest in candidates for path in crx_paths(dest)
                if path.is_file()]

    if not removable and not unmarked and not registrations and not packages:
        ok("No staged extension folder was found.")
        note("If the extension card is still in the browser, remove it in the extension panel.")
        return

    panel_top("Extension uninstall plan")
    for path in removable:
        pad_line("Files          remove %s" % path)
    for path in unmarked:
        pad_line("Folder         keep %s (no installer marker)" % path)
    for path in packages:
        pad_line("Package        remove %s" % path.name)
    for path in registrations:
        pad_line("Registration   remove %s" % path)
    if registrations:
        pad_line("Browser card   disappears when the browser restarts")
    else:
        pad_line("Browser card   remove KoiPond-Browser-Homepage manually")
    panel_bottom()

    if not ARGS.yes and not ARGS.dry_run:
        say("")
        try:
            answer = input("  {0}Remove the staged extension files?{1} [y/N]: "
                           .format(C.bold, C.reset))
        except (EOFError, KeyboardInterrupt):
            raise SystemExit(1)
        if answer.strip().lower() not in ("y", "yes"):
            say("")
            say("  Cancelled. Nothing was changed.")
            return

    if (removable and not registrations and not ARGS.dry_run and not ARGS.yes
            and not ARGS.no_open and sys.stdin.isatty()):
        say("")
        note("Remove the KoiPond-Browser-Homepage card in the browser's extension panel first.")
        try:
            answer = input("  {0}Open the extension panel now?{1} [Y/n]: "
                           .format(C.bold, C.reset))
        except (EOFError, KeyboardInterrupt):
            answer = ""
        if answer.strip().lower() not in ("n", "no"):
            open_extensions_page()
        say("")
        try:
            input("  Press Enter after removing the card (or to continue): ")
        except (EOFError, KeyboardInterrupt):
            pass

    step("Removing")
    for path in removable:
        if ARGS.dry_run:
            note("[dry-run] would remove %s" % path)
            continue
        try:
            shutil.rmtree(path)
            ok("Removed %s." % path)
        except OSError as exc:
            warn("Could not remove %s (%s)." % (path, exc))
    for path in packages + registrations:
        if ARGS.dry_run:
            note("[dry-run] would remove %s" % path)
            continue
        try:
            path.unlink()
            ok("Removed %s." % path)
        except OSError as exc:
            warn("Could not remove %s (%s)." % (path, exc))

    say("")
    if ARGS.dry_run:
        note("[dry-run] nothing was changed.")
    else:
        panel_top("Extension uninstalled")
        if registrations:
            pad_line("Browser card   disappears when the browser restarts")
        else:
            pad_line("Browser card   remove it in the extension panel if still listed")
        if removable:
            pad_line("Files          staged folder removed")
        else:
            pad_line("Files          kept (no installer marker)")
        panel_bottom()
        say("")
        if registrations:
            note("Restart the browser; its normal new-tab page comes back.")
        else:
            note("Open a new tab afterwards; the browser's normal new-tab page returns.")
    say("")


def install_extension():
    if not STATE.get("browser"):
        choose_browser("Which browser should get the extension?")
    browser = STATE["browser"]
    spec = SPECS[browser["id"]]

    step("Preparing the KoiPond-Browser-Homepage extension")
    build = extension_build_dir()
    has_build = (build / "manifest.json").is_file()
    if has_build:
        ok("Using the extension build in %s." % build)
    elif ARGS.dry_run:
        note("[dry-run] would build the extension with tools/build-extension.py")
    else:
        build = ensure_extension_build()
        has_build = True

    version = extension_version(build) if has_build else "unknown"
    dest = stage_extension(build) if has_build else extension_dest()
    store = EXTENSION_STORE_URL.strip()
    running = browser_running(browser["id"])

    # Chromium is installed permanently through its per-user external
    # extensions folder. The other browsers keep the existing one-session load
    # (or the store listing, once EXTENSION_STORE_URL is filled in).
    external = None
    if has_build and not store and external_crx_supported(browser["id"]):
        if ARGS.dry_run:
            note("[dry-run] would pack %s and register it with %s" % (dest, spec["name"]))
            external = {"path": None, "packed": None}
        else:
            step("Registering the extension with " + spec["name"])
            packed = pack_extension(browser.get("bin"), dest, version)
            if packed:
                path = install_external_extension(browser["id"], packed, version)
                if path:
                    external = {"path": path, "packed": packed}
            if not external:
                note("The staged build could not be packed; falling back to a one-session load.")

    step("Extension ready")
    panel_top("Extension install target")
    pad_line("Browser        " + spec["name"])
    pad_line("Version        " + version)
    pad_line("Build folder   " + str(dest))
    if external:
        pad_line("Install        permanent (survives restarts)")
    if store and spec["kind"] == "chromium":
        pad_line("Store          " + store)
    panel_bottom()
    say("")

    if spec["kind"] == "firefox":
        note("This install targets %s only; no other browser is opened." % spec["name"])
        note("Firefox has no one-click store URL configured in this installer yet.")
        say("")
        panel_top("Load the build in " + spec["name"])
        pad_line("Debugging      about:debugging#/runtime/this-firefox")
        pad_line("  1. Click Load Temporary Add-on...")
        pad_line("  2. Select manifest.json in %s" % dest)
        pad_line("  3. Open a new tab (Ctrl/Cmd+T).")
        pad_line("Temporary     removed when Firefox restarts")
        panel_bottom()
        say("")
        note("Firefox asks for browsing history; it is used only for the recent-sites row.")
        note("For a permanent install, use a signed Firefox build.")
    elif external:
        note("This install targets %s only; no other browser is opened." % spec["name"])
        note("The extension is registered with %s; it stays installed after restarts."
             % spec["name"])
        say("")
        panel_top("KoiPond-Browser-Homepage is installed")
        pad_line("New tab        open a new tab (Ctrl/Cmd+T)")
        pad_line("Settings       click the toolbar icon")
        pad_line("Uninstall      python3 install_homepage.py --uninstall-extension")
        panel_bottom()
        say("")
        note("The browser asks for browsing history; it is used only for the recent-sites row.")
        if running:
            note("Close and reopen %s to finish the install." % spec["name"])
        else:
            note("Open a new tab; the pond is already the new-tab page.")
    else:
        note("This install targets %s only; no other browser is opened." % spec["name"])
        if store:
            note("Install from the Chrome Web Store in %s, then open a new tab."
                 % spec["name"])
        else:
            note("The Chrome Web Store listing is not set in this script yet.")
            note("After publishing, set EXTENSION_STORE_URL near the top of this script.")
            note("For now, load the staged build below (it stays usable until removed).")
        say("")
        panel_top("Load the unpacked build in " + spec["name"])
        pad_line("Extensions     chrome://extensions/")
        pad_line("  1. Turn on Developer mode.")
        pad_line("  2. Load unpacked -> %s" % dest)
        pad_line("  3. Open a new tab (Ctrl/Cmd+T).")
        pad_line("Toolbar icon  opens the full website customizer.")
        panel_bottom()
        say("")
        note("The browser asks for browsing history; it is used only for the recent-sites row.")
        note("If the extension was already loaded, click Reload on its card after staging.")
        note("Remove it later with: python3 install_homepage.py --uninstall-extension")

    if external:
        if not ARGS.dry_run and not ARGS.no_open:
            say("")
            if running:
                note("Close and reopen %s, then open a new tab." % spec["name"])
            elif launch_browser(browser):
                ok("Opened %s on the new tab page." % spec["name"])
    else:
        if store and spec["kind"] == "chromium" and not ARGS.dry_run and not ARGS.no_open:
            if not open_browser_url(browser, store):
                note("Could not open the store in %s; open it by hand." % spec["name"])
        if not ARGS.dry_run and not ARGS.no_open and sys.stdin.isatty() and sys.stdout.isatty():
            say("")
            launch_browser_with_extension(dest, browser)
    if ARGS.dry_run:
        note("[dry-run] nothing was changed.")


def source_ready():
    """True when this script sits next to the files an install needs."""
    required = (POND_PAGE, "style.css", "theme.js", "koishape.js",
                "watergl.js", "src/app.bundle.js", "src/popup.bundle.js",
                "extension/manifest.json")
    return (all((SCRIPT_DIR / name).is_file() for name in required)
            and (SCRIPT_DIR / "assets").is_dir())


def bootstrap_remote_source():
    """Fetch the project next to a standalone copy of this script, then run it.

    The README command downloads only install_homepage.py. Everything else is
    fetched here into a temporary folder, used for the install, and removed.
    """
    if os.environ.get("KOI_INSTALLER_BOOTSTRAPPED"):
        die("The downloaded project files are incomplete; try the command again.")

    step("Fetching the latest Koi Pond files")
    note("No project checkout was found next to this script.")
    note("Downloading %s (%s) from GitHub." % (REMOTE_REPO, REMOTE_BRANCH))
    note("You do not need to clone the repository or download a zip yourself.")

    temp_root = Path(tempfile.mkdtemp(prefix="koi-pond-install-"))
    archive = temp_root / "source.tar.gz"
    try:
        try:
            request = urllib.request.Request(
                REMOTE_ARCHIVE, headers={"User-Agent": "KoiPondInstaller/1.0"})
            with urllib.request.urlopen(request, timeout=180) as response, \
                    archive.open("wb") as handle:
                shutil.copyfileobj(response, handle, 1024 * 1024)
        except Exception as exc:
            die("Could not download the project files (%s). "
                "Check your internet connection and try again." % exc)

        try:
            with tarfile.open(archive, "r:gz") as source:
                for member in source.getmembers():
                    parts = PurePosixPath(member.name.replace("\\", "/")).parts
                    if member.name.startswith("/") or ".." in parts:
                        die("The downloaded archive contains an unsafe path.")
                try:
                    source.extractall(temp_root, filter="data")
                except TypeError:
                    source.extractall(temp_root)
        except (tarfile.TarError, OSError) as exc:
            die("Could not unpack the project files (%s)." % exc)

        project = next((path for path in temp_root.iterdir()
                        if path.is_dir()
                        and (path / "install_homepage.py").is_file()), None)
        if project is None:
            die("The downloaded archive did not contain the installer.")
        missing = [name for name in (POND_PAGE, "src/app.bundle.js",
                                     "src/popup.bundle.js",
                                     "extension/manifest.json", "assets")
                   if not (project / name).exists()]
        if missing:
            die("The downloaded project is incomplete (missing %s)."
                % ", ".join(missing))

        step("Starting the installer")
        note("Using the temporary copy in %s." % project)
        sys.stdout.flush()
        env = os.environ.copy()
        env["KOI_INSTALLER_BOOTSTRAPPED"] = "1"
        try:
            result = subprocess.run(
                [sys.executable, str(project / "install_homepage.py"),
                 *sys.argv[1:]], cwd=str(project), env=env)
        except OSError as exc:
            die("Could not start the downloaded installer (%s)." % exc)
        return result.returncode
    finally:
        shutil.rmtree(temp_root, ignore_errors=True)


def main(argv=None):
    global ARGS
    try:
        sys.stdout.reconfigure(line_buffering=True, errors="replace")
    except (AttributeError, ValueError):
        pass
    _init_colours()
    ARGS = parse_args(sys.argv[1:] if argv is None else argv)

    STATE["install_dir"] = Path(ARGS.install_dir).expanduser().resolve() \
        if ARGS.install_dir else default_install_dir()
    STATE["port"] = ARGS.port

    if ARGS.uninstall_extension:
        banner_art, banner_lines = render_banner()
        STATE["banner_art"] = banner_art
        STATE["banner_lines"] = banner_lines
        uninstall_extension()
        return 0

    if ARGS.uninstall:
        render_banner()
        uninstall()
        return 0

    if not source_ready():
        return bootstrap_remote_source()

    banner_art, banner_lines = render_banner()
    STATE["banner_art"] = banner_art
    STATE["banner_lines"] = banner_lines

    choose_mode()
    if STATE["mode"] == "uninstall-extension":
        uninstall_extension()
        return 0
    if STATE["mode"] == "extension":
        install_extension()
        return 0

    check_requirements()
    choose_browser()

    # A rerun should keep the same URL: stop our own server before probing ports.
    if (STATE["install_dir"] / MARKER_NAME).is_file() and not ARGS.dry_run:
        stop_server(verbose=False)

    pick_port()
    detect_plan()
    remove_legacy_policy()
    install_files()
    start_server()
    apply_browser_settings()
    write_new_tab_policy()
    write_marker()
    finish()
    return 0


ARGS = None

if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\n  Interrupted. Nothing else was changed.")
        sys.exit(130)
