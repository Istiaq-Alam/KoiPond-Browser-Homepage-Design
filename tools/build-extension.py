#!/usr/bin/env python3
"""Build the Koi Pond new-tab browser extension.

`extension/` holds only the hand-written extension files (manifest, page,
bootstrap, icons). This script combines them with the pond's site files from the
repository root into a complete unpacked extension and a store-ready zip:

    dist/koi-pond-newtab/                 load with "Load unpacked"
    dist/koi-pond-newtab-<version>.zip    upload to Chrome / Edge / Firefox

Usage:
    python3 tools/build-extension.py
    python3 tools/build-extension.py --no-zip
    python3 tools/build-extension.py --output /tmp/koi-build

Options:
    -o, --output DIR   Build folder (default: dist/)
        --no-zip       Stage the unpacked extension only
    -h, --help         Show this help
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "extension"
DEFAULT_OUTPUT = ROOT / "dist"
PACKAGE_NAME = "koi-pond-newtab"

EXTENSION_FILES = ("manifest.json", "index.html", "shared.js")
SITE_FILES = ("style.css", "theme.js", "koishape.js", "watergl.js", "CREDITS")
ASSET_IGNORE = ("og-image.jpg", "fonts")
BUNDLE = ROOT / "src" / "app.bundle.js"
BUNDLE_COMMAND = ("npx --yes esbuild src/app.js --bundle --format=iife "
                  "--target=es2018 --outfile=src/app.bundle.js")


def say(text=""):
    print(text)


def ok(text):
    print("  [ok] " + text)


def warn(text):
    print("  [!!] " + text)


def fail(text):
    print("\n  [xx] " + text + "\n", file=sys.stderr)
    raise SystemExit(1)


def human_size(total):
    value = float(total)
    for unit in ("B", "KB", "MB", "GB"):
        if value < 1024 or unit == "GB":
            return ("%d %s" % (value, unit)) if unit == "B" else ("%.1f %s" % (value, unit))
        value /= 1024.0
    return "?"


def tree_size(path):
    return sum(p.stat().st_size for p in path.rglob("*") if p.is_file())


def tree_files(path):
    return [p for p in path.rglob("*") if p.is_file()]


def read_manifest():
    path = SOURCE / "manifest.json"
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        fail("Cannot read extension/manifest.json (%s)." % exc)
    if not isinstance(manifest, dict):
        fail("extension/manifest.json must contain a JSON object.")
    return manifest


def check_source(manifest):
    missing = [name for name in EXTENSION_FILES if not (SOURCE / name).is_file()]
    if missing:
        fail("extension/ is missing: %s" % ", ".join(missing))
    icons = SOURCE / "icons"
    if not icons.is_dir() or not any(icons.iterdir()):
        fail("extension/icons/ is missing its icon files.")
    if not BUNDLE.is_file():
        fail("src/app.bundle.js is missing. Build it first:\n      " + BUNDLE_COMMAND)

    if manifest.get("manifest_version") != 3:
        fail("manifest_version must be 3.")
    version = str(manifest.get("version", ""))
    if not re.fullmatch(r"\d+(\.\d+){0,3}", version):
        fail("manifest version %r is not a store-valid version." % version)

    name = str(manifest.get("name", ""))
    if not name:
        fail("manifest name is empty.")
    if len(name) > 45:
        warn("name is %d characters; the Chrome Web Store limit is 45." % len(name))
    description = str(manifest.get("description", ""))
    if len(description) > 132:
        warn("description is %d characters; the Chrome Web Store limit is 132."
             % len(description))

    override = (manifest.get("chrome_url_overrides") or {}).get("newtab")
    if override != "index.html":
        fail("manifest chrome_url_overrides.newtab must point at index.html.")


def check_inline_scripts(package):
    """MV3 extension pages cannot run inline scripts; catch that before upload."""
    html = (package / "index.html").read_text(encoding="utf-8")
    for match in re.finditer(r"<script\b([^>]*)>", html, re.IGNORECASE):
        attrs = match.group(1)
        if re.search(r"\bsrc\s*=", attrs, re.IGNORECASE):
            continue
        if re.search(r"type\s*=\s*['\"]application/(ld\+json|json)['\"]",
                     attrs, re.IGNORECASE):
            continue
        fail("index.html still contains an inline <script%s>. Manifest V3 blocks "
             "it; move the code into a file." % attrs)


def check_bundle_freshness():
    newest = []
    for path in (ROOT / "src").rglob("*.js"):
        if path.resolve() == BUNDLE.resolve():
            continue
        try:
            if path.stat().st_mtime > BUNDLE.stat().st_mtime:
                newest.append(path)
        except OSError:
            continue
    if newest:
        warn("src/app.bundle.js is older than %d source file(s); the extension "
             "may carry old code." % len(newest))
        print("       Rebuild it with:\n       " + BUNDLE_COMMAND)


def stage(output):
    package = output / PACKAGE_NAME
    if package.exists():
        shutil.rmtree(package)
    package.mkdir(parents=True)

    for name in EXTENSION_FILES:
        shutil.copy2(SOURCE / name, package / name)
    shutil.copytree(SOURCE / "icons", package / "icons")

    for name in SITE_FILES:
        source = ROOT / name
        if not source.is_file():
            fail("Site file %s is missing from the repository root." % name)
        shutil.copy2(source, package / name)

    (package / "src").mkdir()
    shutil.copy2(BUNDLE, package / "src" / BUNDLE.name)

    assets = ROOT / "assets"
    if not assets.is_dir():
        fail("assets/ is missing from the repository root.")
    shutil.copytree(assets, package / "assets",
                    ignore=shutil.ignore_patterns(*ASSET_IGNORE))
    return package


def validate(package, manifest):
    newtab = (manifest.get("chrome_url_overrides") or {}).get("newtab", "index.html")
    required = {"manifest.json", "index.html", newtab, "shared.js",
                "style.css", "theme.js", "koishape.js", "watergl.js",
                "src/app.bundle.js", "assets/pond-background-v7.webp"}
    icons = manifest.get("icons") or {}
    required.update(icons.values())
    missing = sorted(path for path in required if not (package / path).is_file())
    if missing:
        fail("The staged extension is incomplete; missing: %s" % ", ".join(missing))
    check_inline_scripts(package)


def write_zip(package, zip_path):
    files = sorted(p for p in tree_files(package))
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(package).as_posix())
    return len(files)


def main(argv=None):
    parser = argparse.ArgumentParser(
        add_help=False, usage="python3 tools/build-extension.py [options]")
    parser.add_argument("-o", "--output", default=str(DEFAULT_OUTPUT))
    parser.add_argument("--no-zip", action="store_true")
    parser.add_argument("-h", "--help", action="store_true")
    args, unknown = parser.parse_known_args(argv)
    if unknown:
        print("Unknown option: %s" % unknown[0], file=sys.stderr)
        print(__doc__, file=sys.stderr)
        return 2
    if args.help:
        print(__doc__)
        return 0

    output = Path(args.output).expanduser().resolve()
    if output == ROOT:
        fail("Refusing to build into the repository root; pick a subfolder.")

    manifest = read_manifest()
    check_source(manifest)
    check_bundle_freshness()

    say("")
    print("==> Staging the extension")
    package = stage(output)
    validate(package, manifest)
    files = tree_files(package)
    ok("%d files, %s -> %s" % (len(files), human_size(tree_size(package)),
                               package.relative_to(ROOT) if package.is_relative_to(ROOT) else package))

    if args.no_zip:
        say("")
        print("Unpacked extension ready: %s" % package)
        return 0

    version = str(manifest.get("version"))
    zip_path = output / ("%s-%s.zip" % (PACKAGE_NAME, version))
    count = write_zip(package, zip_path)
    say("")
    print("==> Packing the store upload")
    ok("%s (%s, %d files)" % (
        zip_path.relative_to(ROOT) if zip_path.is_relative_to(ROOT) else zip_path,
        human_size(zip_path.stat().st_size), count))
    say("")
    print("  Load unpacked : %s" % package)
    print("  Upload this   : %s" % zip_path)
    say("")
    return 0


if __name__ == "__main__":
    sys.exit(main())
