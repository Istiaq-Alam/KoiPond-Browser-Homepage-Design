#!/usr/bin/env python3
"""Build the Koi Pond new-tab browser extension.

`extension/` holds only the hand-written extension files (manifest, icons).
Everything else is generated from the site at build time: the new-tab page is
derived from the root index.html, the scripts are re-bundled when anything under
src/ changed, and the pond files are copied from the repository root. That makes
"edit the design, run this script" enough:

    dist/koi-pond-browser-homepage/                 load with "Load unpacked"
    dist/koi-pond-browser-homepage-<version>.zip    upload to Chrome / Edge / Firefox

Usage:
    python3 tools/build-extension.py
    python3 tools/build-extension.py --no-zip
    python3 tools/build-extension.py --output /tmp/koi-build

Options:
    -o, --output DIR   Build folder (default: dist/)
        --no-zip       Stage the unpacked extension only
        --no-bundle    Do not rebuild src/app.bundle.js even if src/ changed
    -h, --help         Show this help
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "extension"
DEFAULT_OUTPUT = ROOT / "dist"
PACKAGE_NAME = "koi-pond-browser-homepage"
# The Options page's update check reads this file from the repository, so it is
# generated from the manifest instead of being edited by hand.
VERSION_FILE = ROOT / "version.json"

EXTENSION_FILES = ("manifest.json", "README.md", "popup.html", "popup.css",
                   "options.html", "options.js")
SITE_FILES = ("style.css", "theme.js", "koishape.js", "watergl.js", "CREDITS")
ASSET_IGNORE = ("og-image.jpg", "fonts", "preview.gif")
PAGE_TITLE = "KoiPond-Browser-Homepage"
BUNDLE = ROOT / "src" / "app.bundle.js"
POPUP_BUNDLE = ROOT / "src" / "popup.bundle.js"
BUNDLES = (BUNDLE, POPUP_BUNDLE)
BUNDLE_TARGETS = (("src/app.js", BUNDLE), ("src/popup.js", POPUP_BUNDLE))
BUNDLE_COMMAND = ("npx --yes esbuild src/app.js --bundle --format=iife "
                  "--target=es2018 --outfile=src/app.bundle.js && "
                  "npx --yes esbuild src/popup.js --bundle --format=iife "
                  "--target=es2018 --outfile=src/popup.bundle.js")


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


def shown_path(path):
    """Relative to the project when possible, absolute otherwise."""
    try:
        return path.relative_to(ROOT)
    except ValueError:
        return path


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
    if not (ROOT / "index.html").is_file():
        fail("index.html is missing from the repository root.")
    if not (ROOT / "src" / "popup.js").is_file():
        fail("src/popup.js is missing from the repository root.")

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
    action = manifest.get("action") or {}
    if action.get("default_popup") != "popup.html":
        fail("manifest action.default_popup must point at popup.html.")
    options = manifest.get("options_ui") or {}
    if options.get("page") != "options.html":
        fail("manifest options_ui.page must point at options.html.")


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


def source_newer_than_bundle():
    if not all(path.is_file() for path in BUNDLES):
        return True
    bundle_time = min(path.stat().st_mtime for path in BUNDLES)
    bundle_paths = {path.resolve() for path in BUNDLES}
    for path in (ROOT / "src").rglob("*.js"):
        if path.resolve() in bundle_paths:
            continue
        try:
            if path.stat().st_mtime > bundle_time:
                return True
        except OSError:
            continue
    return False


def rebuild_bundle():
    print("==> Bundling the pond and customizer scripts")
    local = ROOT / "node_modules" / ".bin" / ("esbuild.cmd" if os.name == "nt" else "esbuild")
    if local.is_file():
        base = [str(local)]
    elif shutil.which("npx"):
        base = [shutil.which("npx"), "--yes", "esbuild"]
    else:
        fail("src/ changed but esbuild is not available.\n      " + BUNDLE_COMMAND)

    for entry, output in BUNDLE_TARGETS:
        command = base + [entry, "--bundle", "--format=iife",
                          "--target=es2018", "--outfile=" + str(output)]
        try:
            result = subprocess.run(command, cwd=str(ROOT), capture_output=True,
                                    text=True, timeout=300)
        except (OSError, subprocess.SubprocessError) as exc:
            fail("Could not run esbuild (%s).\n      %s" % (exc, BUNDLE_COMMAND))
        if result.returncode != 0:
            detail = (result.stderr or result.stdout or "").strip()
            fail("esbuild failed for %s:\n%s" % (entry, detail[-3000:]))
        if not output.is_file():
            fail("esbuild reported success but %s is missing." % shown_path(output))
        ok("%s rebuilt." % shown_path(output))


def bundle_if_needed(skip=False):
    print("==> Checking the pond scripts")
    if not source_newer_than_bundle():
        ok("src/app.bundle.js and src/popup.bundle.js are up to date.")
        return
    if skip:
        missing = [shown_path(path) for path in BUNDLES if not path.is_file()]
        if missing:
            fail("Missing bundle(s): %s; rebuild with:\n      %s"
                 % (", ".join(str(path) for path in missing), BUNDLE_COMMAND))
        warn("src/ is newer than a bundle; packaging the old bundles because "
             "--no-bundle was passed.")
        return
    rebuild_bundle()


def render_page():
    """Derive the extension page from the site's own index.html.

    Website-only metadata is dropped (canonical, Open Graph, Twitter, JSON-LD,
    web manifest, the .ico link), the inline KoiShared bootstrap moves to
    shared.js, and the title becomes the tab title. Everything else — the
    first-frame style block, script order, body markup — stays exactly what the
    site uses, so a redesign only has to touch index.html.
    """
    try:
        html = (ROOT / "index.html").read_text(encoding="utf-8")
    except OSError as exc:
        fail("Cannot read index.html from the repository root (%s)." % exc)

    html = re.sub(r"<title>.*?</title>",
                  "<title>%s</title>" % PAGE_TITLE,
                  html, count=1, flags=re.S | re.I)
    html = re.sub(r"[ \t]*<link[^>]*rel=['\"]canonical['\"][^>]*>\n?", "", html, flags=re.I)
    html = re.sub(r"[ \t]*<link[^>]*rel=['\"]manifest['\"][^>]*>\n?", "", html, flags=re.I)
    html = re.sub(r"[ \t]*<link[^>]*href=['\"]favicon\.ico['\"][^>]*>\n?", "", html, flags=re.I)
    html = re.sub(r"[ \t]*<meta[^>]*(?:property=['\"]og:|name=['\"]twitter:)[^>]*>\n?",
                  "", html, flags=re.I)
    html = re.sub(r"[ \t]*<script[^>]*type=['\"]application/ld\+json['\"][^>]*>.*?</script>\n?",
                  "", html, flags=re.S | re.I)
    html = re.sub(r"[ \t]*<!--\s*(?:Open Graph|X/Twitter|Icons:)[\s\S]*?-->\n?", "", html)

    match = re.search(r"<script>\s*(globalThis\.KoiShared\s*=[\s\S]*?)</script>", html)
    if not match:
        fail("index.html no longer has the inline KoiShared <script>; the "
             "extension bootstrap cannot be generated.")
    bootstrap = match.group(1).strip()
    html = html[:match.start()] + '<script src="shared.js"></script>' + html[match.end():]
    html = re.sub(r"\n{3,}", "\n\n", html)

    if html.count('src="shared.js"') != 1:
        fail("Generated page should load shared.js exactly once.")
    if 'src="src/app.bundle.js"' not in html:
        fail("Generated page lost the src/app.bundle.js script tag.")
    return html, bootstrap


def stage(output):
    package = output / PACKAGE_NAME
    if package.exists():
        shutil.rmtree(package)
    package.mkdir(parents=True)

    for name in EXTENSION_FILES:
        shutil.copy2(SOURCE / name, package / name)
    shutil.copytree(SOURCE / "icons", package / "icons")

    page, bootstrap = render_page()
    (package / "index.html").write_text(page, encoding="utf-8")
    (package / "shared.js").write_text(
        "/* Generated by tools/build-extension.py from the inline bootstrap in "
        "index.html. Edit that file, not this one. */\n" + bootstrap + "\n",
        encoding="utf-8")

    for name in SITE_FILES:
        source = ROOT / name
        if not source.is_file():
            fail("Site file %s is missing from the repository root." % name)
        shutil.copy2(source, package / name)

    (package / "src").mkdir()
    shutil.copy2(BUNDLE, package / "src" / BUNDLE.name)
    shutil.copy2(POPUP_BUNDLE, package / "popup.js")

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
                "src/app.bundle.js", "popup.html", "popup.css", "popup.js",
                "options.html", "options.js", "assets/pond-background-v7.webp"}
    page = (package / "index.html").read_text(encoding="utf-8")
    if PAGE_TITLE not in page:
        fail("The generated new-tab page is missing its title.")
    icons = manifest.get("icons") or {}
    required.update(icons.values())
    missing = sorted(path for path in required if not (package / path).is_file())
    if missing:
        fail("The staged extension is incomplete; missing: %s" % ", ".join(missing))
    check_inline_scripts(package)


def write_version_file(manifest):
    """Publish the released version for the Options page's update check.

    An unpacked extension cannot update itself, so options.js compares its own
    manifest version with this file at the repository's raw URL. Generating it
    here means a release cannot ship a check that advertises the previous
    version.
    """
    version = str(manifest.get("version"))
    text = json.dumps({"version": version}, indent=2) + "\n"
    current = None
    if VERSION_FILE.is_file():
        current = VERSION_FILE.read_text(encoding="utf-8")
    if current != text:
        VERSION_FILE.write_text(text, encoding="utf-8")
    ok("version.json -> %s" % version)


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
    parser.add_argument("--no-bundle", action="store_true")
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

    say("")
    bundle_if_needed(args.no_bundle)

    say("")
    print("==> Recording the released version")
    write_version_file(manifest)

    say("")
    print("==> Staging the extension")
    package = stage(output)
    validate(package, manifest)
    files = tree_files(package)
    ok("%d files, %s -> %s" % (len(files), human_size(tree_size(package)),
                               shown_path(package)))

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
        shown_path(zip_path), human_size(zip_path.stat().st_size), count))
    say("")
    print("  Load unpacked : %s" % package)
    print("  Upload this   : %s" % zip_path)
    say("")
    return 0


if __name__ == "__main__":
    sys.exit(main())
