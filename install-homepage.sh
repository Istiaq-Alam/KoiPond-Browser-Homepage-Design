#!/usr/bin/env bash
#
# Koi Pond homepage installer.
#
# Scans this machine for supported browsers, lets you pick one, copies the
# pond to a stable install folder, serves it on a loopback HTTP port and
# sets it as the browser's homepage and Home button target in the browser's own
# editable settings and points new tabs at it. Chromium-family browsers have no
# user setting for the new-tab URL, so that one key is set through a minimal
# managed policy; the homepage, Home button and "on startup" setting stay
# user-editable. Firefox needs the 'New Tab Override' extension for new tabs.
#
# Everything is reversible: see the removal notes printed at the end, or
# rerun with --help.
#
# Usage: ./install-homepage.sh [options]
#
set -uo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

# ---------------------------------------------------------------------------
# Defaults and options
# ---------------------------------------------------------------------------
PORT=8787
INSTALL_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/koi-pond"
BROWSER_ID=""
DRY_RUN=0
ASSUME_YES=0
UNINSTALL=0
# Root of the browser policy folders (overridable for testing).
POLICY_ROOT="${KOI_POLICY_ROOT:-/etc}"

usage() {
  cat <<'EOF'
Koi Pond homepage installer

Usage: ./install-homepage.sh [options]

Options:
  -b, --browser ID   Skip the picker and use this browser id
                     (google-chrome, chromium, microsoft-edge, brave,
                     vivaldi, firefox)
  -p, --port N       Loopback port for the local server (default 8787)
  -d, --install-dir  Where to copy the site (default ~/.local/share/koi-pond)
  -u, --uninstall    Remove the installed files, the local server, restore the
                     previous homepage and remove the new-tab policy
      --dry-run      Show every action without changing anything
  -y, --yes          Accept the final confirmation automatically
  -h, --help         Show this help

Homepage and Home button are ordinary profile settings you can change in the
browser at any time. A tiny loopback-only static server gives the page one
stable http(s) URL.

Chrome, Chromium and Edge have no setting for a custom new-tab URL, so the
installer adds one minimal policy key (NewTabPageLocation) for that page only.
The homepage, Home button and startup behaviour stay editable. Firefox has no
new-tab policy at all; use the 'New Tab Override' extension there.

The browser picker responds to Up/Down, j/k, the mouse wheel, and clicks;
Enter selects and q quits. Piped or non-terminal input falls back to numbers.
EOF
}

while (( $# )); do
  case "$1" in
    -b|--browser)      BROWSER_ID="${2:-}"; shift 2 ;;
    -p|--port)         PORT="${2:-}"; shift 2 ;;
    -d|--install-dir)  INSTALL_DIR="${2:-}"; shift 2 ;;
    -u|--uninstall)    UNINSTALL=1; shift ;;
    --dry-run)         DRY_RUN=1; shift ;;
    -y|--yes)          ASSUME_YES=1; shift ;;
    -h|--help)         usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# ---------------------------------------------------------------------------
# Presentation
# ---------------------------------------------------------------------------
if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
  C_RESET=$'\033[0m'; C_DIM=$'\033[2m'; C_BOLD=$'\033[1m'
  C_GREEN=$'\033[38;5;114m'; C_GOLD=$'\033[38;5;179m'
  C_BLUE=$'\033[38;5;110m'; C_RED=$'\033[38;5;174m'; C_GREY=$'\033[38;5;245m'
else
  C_RESET=""; C_DIM=""; C_BOLD=""; C_GREEN=""; C_GOLD=""; C_BLUE=""; C_RED=""; C_GREY=""
fi

COLS=80
if [[ -t 1 ]] && command -v tput >/dev/null 2>&1; then
  COLS="$(tput cols 2>/dev/null || echo 80)"
fi
(( COLS > 82 )) && COLS=82
(( COLS < 40 )) && COLS=40
W=$(( COLS - 2 ))

say()  { printf '%s\n' "$*"; }
step() { printf '\n%s==>%s %s%s%s\n' "$C_GOLD" "$C_RESET" "$C_BOLD" "$*" "$C_RESET"; }
ok()   { printf '  %s[ok]%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn() { printf '  %s[!!]%s %s\n' "$C_GOLD" "$C_RESET" "$*"; }
bad()  { printf '  %s[xx]%s %s\n' "$C_RED" "$C_RESET" "$*"; }
note() { printf '  %s%s%s\n' "$C_GREY" "$*" "$C_RESET"; }
die()  { printf '\n%s[error]%s %s\n\n' "$C_RED" "$C_RESET" "$*" >&2; exit 1; }

pad_line() { # pad_line TEXT -> prints an ASCII-only panel row
  local text="$1"
  local width=$(( W - 4 ))
  (( ${#text} > width )) && text="${text:0:width}"
  printf '  %s|%s %-*s %s|%s\n' "$C_GREY" "$C_RESET" "$width" "$text" "$C_GREY" "$C_RESET"
}

panel_top() {
  local title="$1" len=${#1} i
  printf '  %s+--%s' "$C_GREY" "$C_RESET"
  printf '%s%s%s' "$C_BOLD" "$title" "$C_RESET"
  local used=$(( len + 3 ))
  for (( i = used; i < W; i++ )); do printf '%s-%s' "$C_GREY" "$C_RESET"; done
  printf '%s+%s\n' "$C_GREY" "$C_RESET"
}

panel_bottom() {
  local i
  printf '  %s+' "$C_GREY"
  for (( i = 0; i < W - 1; i++ )); do printf '%s-' "$C_GREY"; done
  printf '+%s\n' "$C_RESET"
}

divider() {
  local i
  printf '  %s' "$C_GREY"
  for (( i = 0; i < W; i++ )); do printf '.'; done
  printf '%s\n' "$C_RESET"
}

lolcat_bin() {
  if command -v lolcat >/dev/null 2>&1; then command -v lolcat
  elif [[ -x /usr/games/lolcat ]]; then printf '/usr/games/lolcat\n'
  fi
}

BANNER_RENDERED=""
BANNER_LINES=1

render_banner() {
  local font="$SCRIPT_DIR/assets/fonts/ANSI Shadow.flf"
  local art=""
  if command -v figlet >/dev/null 2>&1; then
    if [[ -f "$font" ]]; then
      art="$(figlet -w 200 -f "$font" "KOI POND" 2>/dev/null)"
    elif figlet -w 200 -f "ANSI Shadow" "KOI" >/dev/null 2>&1; then
      art="$(figlet -w 200 -f "ANSI Shadow" "KOI POND" 2>/dev/null)"
    else
      art="$(figlet -w 200 "KOI POND" 2>/dev/null)"
    fi
  fi
  if [[ -z "$art" ]]; then
    art=$'  K O I   P O N D'
  fi

  printf '\n'
  local colorizer painted=""
  colorizer="$(lolcat_bin)"
  if [[ -n "$colorizer" ]]; then
    painted="$(printf '%s\n' "$art" | "$colorizer" -f 2>/dev/null)" || painted=""
  fi
  [[ -z "$painted" ]] && painted="$art"
  BANNER_RENDERED="$painted"
  BANNER_LINES="$(printf '%s\n' "$BANNER_RENDERED" | wc -l)"
  printf '%s\n' "$BANNER_RENDERED"
  printf '\n  %sA quiet pond for your browser home page%s\n\n' "$C_DIM" "$C_RESET"
}

hr_blank() { printf '\n'; }

# ---------------------------------------------------------------------------
# Requirements
# ---------------------------------------------------------------------------
PY=""
find_python() {
  if [[ -x /usr/bin/python3 ]]; then PY=/usr/bin/python3
  elif command -v python3 >/dev/null 2>&1; then PY="$(command -v python3)"
  fi
}

check_requirements() {
  step "Checking this machine"
  local missing=0

  find_python
  if [[ -n "$PY" ]]; then
    ok "python3 $("$PY" -c 'import sys;print(sys.version.split()[0])')  ($PY)"
  else
    bad "python3 not found - needed for the local server"
    missing=1
  fi

  if command -v curl >/dev/null 2>&1; then
    ok "curl available"
  else
    warn "curl not found - health checks will use python instead"
  fi

  if command -v figlet >/dev/null 2>&1; then
    if [[ -f "$SCRIPT_DIR/assets/fonts/ANSI Shadow.flf" ]]; then
      ok "figlet + bundled ANSI Shadow font"
    elif figlet -f "ANSI Shadow" X >/dev/null 2>&1; then
      ok "figlet + system ANSI Shadow font"
    else
      warn "figlet found, ANSI Shadow font missing - using a standard banner"
    fi
  else
    warn "figlet not installed (sudo apt install figlet) - plain banner"
  fi

  if [[ -n "$(lolcat_bin)" ]]; then
    ok "lolcat available"
  else
    warn "lolcat not installed (sudo apt install lolcat) - uncolored banner"
  fi

  if command -v sudo >/dev/null 2>&1; then
    ok "sudo available (needed for the new-tab policy)"
  else
    warn "sudo not found; new tabs cannot be redirected on Chromium-family browsers"
  fi

  if systemctl --user show-environment >/dev/null 2>&1; then
    ok "systemd user session (server will start automatically)"
  else
    warn "no systemd user session - server will run in the background only"
  fi

  (( missing )) && die "Install the missing requirements above and run the installer again."
  return 0
}

# ---------------------------------------------------------------------------
# Browser discovery
# ---------------------------------------------------------------------------
BROWSER_ORDER=(google-chrome chromium microsoft-edge brave vivaldi firefox)
declare -A B_NAME B_BINS B_CFG B_KIND B_POLICY_PATH

B_NAME[google-chrome]="Google Chrome"
B_BINS[google-chrome]="google-chrome google-chrome-stable"
B_CFG[google-chrome]="$HOME/.config/google-chrome"
B_KIND[google-chrome]=chromium
B_POLICY_PATH[google-chrome]="$POLICY_ROOT/opt/chrome/policies/managed"

B_NAME[chromium]="Chromium"
B_BINS[chromium]="chromium chromium-browser"
B_CFG[chromium]="$HOME/.config/chromium"
B_KIND[chromium]=chromium
B_POLICY_PATH[chromium]="$POLICY_ROOT/chromium/policies/managed"

B_NAME[microsoft-edge]="Microsoft Edge"
B_BINS[microsoft-edge]="microsoft-edge microsoft-edge-stable"
B_CFG[microsoft-edge]="$HOME/.config/microsoft-edge"
B_KIND[microsoft-edge]=chromium
B_POLICY_PATH[microsoft-edge]="$POLICY_ROOT/opt/edge/policies/managed"

B_NAME[brave]="Brave"
B_BINS[brave]="brave-browser brave"
B_CFG[brave]="$HOME/.config/BraveSoftware/Brave-Browser"
B_KIND[brave]=chromium
B_POLICY_PATH[brave]="$POLICY_ROOT/brave/policies/managed"

B_NAME[vivaldi]="Vivaldi"
B_BINS[vivaldi]="vivaldi vivaldi-stable"
B_CFG[vivaldi]="$HOME/.config/vivaldi"
B_KIND[vivaldi]=chromium
B_POLICY_PATH[vivaldi]="$POLICY_ROOT/opt/vivaldi/policies/managed"

B_NAME[firefox]="Mozilla Firefox"
B_BINS[firefox]="firefox firefox-esr"
B_CFG[firefox]="$HOME/.mozilla/firefox"
B_KIND[firefox]=firefox
B_POLICY_PATH[firefox]="$POLICY_ROOT/firefox/policies/policies.json"

declare -A B_BIN B_VERSION
DETECTED=()

browser_bin() {
  local id="$1" b
  for b in ${B_BINS[$id]}; do
    if command -v "$b" >/dev/null 2>&1; then
      command -v "$b"
      return 0
    fi
  done
  return 1
}

scan_browsers() {
  DETECTED=()
  local id bin ver
  for id in "${BROWSER_ORDER[@]}"; do
    bin="$(browser_bin "$id" || true)"
    if [[ -z "$bin" && ! -d "${B_CFG[$id]}" ]]; then
      continue
    fi
    if [[ -n "$bin" ]]; then
      ver="$("$bin" --version 2>/dev/null | head -n 1)"
      [[ -z "$ver" ]] && ver="installed"
    else
      ver="profile found, launcher not in PATH"
    fi
    B_BIN[$id]="$bin"
    B_VERSION[$id]="$ver"
    DETECTED+=("$id")
  done
}

browser_running() {
  local id="$1" name
  for name in ${B_BINS[$id]}; do
    if pgrep -x "${name:0:15}" >/dev/null 2>&1; then
      return 0
    fi
  done
  # Chromium-family processes are named chrome/msedge, not the launcher name.
  case "${B_KIND[$id]}" in
    chromium)
      pgrep -x chrome >/dev/null 2>&1 && return 0
      pgrep -x msedge >/dev/null 2>&1 && return 0
      pgrep -x brave >/dev/null 2>&1 && return 0
      pgrep -x vivaldi-bin >/dev/null 2>&1 && return 0
      ;;
    firefox)
      pgrep -x firefox >/dev/null 2>&1 && return 0
      pgrep -x firefox-esr >/dev/null 2>&1 && return 0
      ;;
  esac
  return 1
}

show_browser_table() {
  panel_top "Installation target"
  local i=0 id marker state
  for id in "${DETECTED[@]}"; do
    i=$(( i + 1 ))
    if browser_running "$id"; then state="  running"
    elif [[ -n "${B_BIN[$id]}" ]]; then state=""
    else state="  not launched yet"
    fi
    marker="[ ]"
    [[ "$BROWSER_ID" == "$id" ]] && marker="[*]"
    pad_line "$(printf '%s %d. %-16s %-30s%s' "$marker" "$i" "${B_NAME[$id]}" "${B_VERSION[$id]}" "$state")"
    pad_line "      profile: ${B_CFG[$id]}"
  done
  panel_bottom
}

# ---------------------------------------------------------------------------
# Interactive menu (keyboard + mouse)
# ---------------------------------------------------------------------------
UI_ACTIVE=0
UI_CHOICE=0
MENU_START_ROW=5   # first selectable row on the alternate screen

ui_restore() {
  if (( UI_ACTIVE )); then
    printf '\033[?7h\033[?1000l\033[?1002l\033[?1006l\033[?25h\033[?1049l'
    UI_ACTIVE=0
  fi
}

ui_enter() {
  # Autowrap off keeps the banner on its own rows, so mouse rows stay exact.
  printf '\033[?7l\033[?1049h\033[?25l\033[?1000h\033[?1002h\033[?1006h'
  UI_ACTIVE=1
  trap 'ui_restore' EXIT
}

menu_draw() {
  local cur="$1" title="$2" i label bar_width
  bar_width=$(( COLS - 6 ))
  printf '\033[H\033[2J'
  printf '%s\n' "$BANNER_RENDERED"
  printf '  %sA quiet pond for your browser home page%s\n\n' "$C_DIM" "$C_RESET"
  printf '  %s%s%s\n' "$C_BOLD" "$title" "$C_RESET"
  printf '  %sUp/Down, j/k or mouse wheel to move%s\n' "$C_DIM" "$C_RESET"
  printf '  %sEnter or a click to select        q to quit%s\n\n' "$C_DIM" "$C_RESET"
  for i in "${!MENU_ITEMS[@]}"; do
    label="${MENU_ITEMS[$i]}"
    (( ${#label} > bar_width )) && label="${label:0:bar_width}"
    if (( i == cur )); then
      printf '  \033[48;5;237m\033[38;5;223m> %-*s\033[0m\n' "$bar_width" "$label"
    else
      printf '    %s\n' "$label"
    fi
  done
}

read_menu_key() { # sets KEY to up/down/first/last/enter/quit/click:ROW/wheelup/wheeldown
  local k seq c payload mb mx my
  KEY=""
  IFS= read -rsn1 k || { KEY=quit; return; }
  case "$k" in
    '') KEY=enter; return ;;
    q|Q) KEY=quit; return ;;
    j) KEY=down; return ;;
    k) KEY=up; return ;;
    ' ') KEY=enter; return ;;
  esac
  if [[ "$k" != $'\033' ]]; then
    KEY=""
    return
  fi

  seq=""
  while IFS= read -rsn1 -t 0.03 c; do
    seq+="$c"
    case "$seq" in
      '[A'|'OA'|'[B'|'OB'|'[H'|'OH'|'[F'|'OF'|'[Z') break ;;
      *M|*m) break ;;
    esac
    (( ${#seq} > 24 )) && break
  done

  case "$seq" in
    '[A'|'OA')      KEY=up ;;
    '[B'|'OB')      KEY=down ;;
    '[H'|'OH'|'[1~') KEY=first ;;
    '[F'|'OF'|'[4~') KEY=last ;;
    '[Z')           KEY=up ;;
  esac

  if [[ "$seq" == '[<'* ]]; then
    payload="${seq#\[<}"
    payload="${payload%[Mm]}"
    IFS=';' read -r mb mx my <<< "$payload"
    case "$mb" in
      0)  KEY="click:$my" ;;
      35) KEY="hover:$my" ;;
      64) KEY=wheelup ;;
      65) KEY=wheeldown ;;
    esac
  fi
}

ui_menu() { # ui_menu TITLE ITEM... -> sets UI_CHOICE (or exits on quit)
  local title="$1" n cur=0 row
  shift
  MENU_ITEMS=("$@")
  n=${#MENU_ITEMS[@]}
  # Banner + subtitle + title + two hint lines + blank line, then the rows.
  MENU_START_ROW=$(( BANNER_LINES + 7 ))

  ui_enter
  trap 'ui_restore; exit 130' INT TERM
  while :; do
    menu_draw "$cur" "$title"
    read_menu_key
    case "$KEY" in
      up|wheelup)       (( cur > 0 )) && cur=$(( cur - 1 )) ;;
      down|wheeldown)   (( cur < n - 1 )) && cur=$(( cur + 1 )) ;;
      first)            cur=0 ;;
      last)             cur=$(( n - 1 )) ;;
      enter)            break ;;
      quit)
        ui_restore
        printf '\n  Nothing was changed.\n'
        exit 0
        ;;
      click:*|hover:*)
        row="${KEY#*:}"
        if [[ "$row" =~ ^[0-9]+$ ]] && (( row >= MENU_START_ROW && row < MENU_START_ROW + n )); then
          cur=$(( row - MENU_START_ROW ))
          [[ "$KEY" == click:* ]] && break
        fi
        ;;
    esac
  done
  ui_restore
  trap - INT TERM
  # Drop a trailing mouse-release or extra key bytes so they cannot answer the
  # next prompt for the user.
  while IFS= read -rsn1 -t 0.05 _; do :; done 2>/dev/null
  UI_CHOICE=$cur
}

choose_browser() {
  step "Scanning for installed browsers"
  scan_browsers

  if (( ${#DETECTED[@]} == 0 )); then
    bad "No supported browser found."
    note "Supported: Chrome, Chromium, Edge, Brave, Vivaldi, Firefox."
    note "Install one, launch it once, then run this installer again."
    exit 1
  fi
  ok "Found ${#DETECTED[@]} browser(s)."

  if [[ -n "$BROWSER_ID" ]]; then
    local found=0 id
    for id in "${DETECTED[@]}"; do [[ "$id" == "$BROWSER_ID" ]] && found=1; done
    (( found )) || die "Browser '$BROWSER_ID' is not installed (or was not detected)."
  elif [[ -t 0 && -t 1 ]]; then
    local labels=() id state
    for id in "${DETECTED[@]}"; do
      state=""
      browser_running "$id" && state="  (running)"
      labels+=("$(printf '%-16s %-38s%s' "${B_NAME[$id]}" "${B_VERSION[$id]%% built*}" "$state")")
    done
    ui_menu "Which browser should get the pond?" "${labels[@]}"
    BROWSER_ID="${DETECTED[$UI_CHOICE]}"
  else
    hr_blank
    show_browser_table
    hr_blank

    local count=${#DETECTED[@]} choice
    while true; do
      printf '  %sWhich browser should get the pond?%s [1-%d, q to quit]: ' "$C_BOLD" "$C_RESET" "$count"
      read -r choice || exit 1
      case "$choice" in
        q|Q) say ""; say "  Nothing was changed."; exit 0 ;;
      esac
      if [[ "$choice" =~ ^[0-9]+$ ]] && (( choice >= 1 && choice <= count )); then
        BROWSER_ID="${DETECTED[$(( choice - 1 ))]}"
        break
      fi
      warn "Enter a number between 1 and $count."
    done
  fi

  BR_NAME="${B_NAME[$BROWSER_ID]}"
  BR_KIND="${B_KIND[$BROWSER_ID]}"
  BR_BIN="${B_BIN[$BROWSER_ID]:-}"
  ok "Selected: $BR_NAME"
}

# ---------------------------------------------------------------------------
# Plan and confirmation
# ---------------------------------------------------------------------------
SITE_URL=""

detect_plan() {
  SITE_URL="http://127.0.0.1:$PORT/"

  step "Review"
  panel_top "Installation plan"
  pad_line "Browser        $BR_NAME"
  pad_line "Site source    $SCRIPT_DIR"
  pad_line "Install folder $INSTALL_DIR"
  pad_line "Home page      $SITE_URL"
  panel_bottom
  hr_blank

  panel_top "What will happen"
  pad_line "1. Copy the page (HTML, CSS, art, scripts) to the install folder."
  pad_line "2. Start a loopback-only web server so the browser can load it."
  pad_line "3. Set the homepage (and Home button where available) in its own"
  pad_line "   profile: user-editable, no admin rights."
  if [[ "$BR_KIND" == firefox ]]; then
    pad_line "4. Leave new tabs alone: Firefox has no new-tab URL policy; use the"
    pad_line "   'New Tab Override' extension for that page."
  else
    pad_line "4. Point new tabs at the pond with one policy key,"
    pad_line "   NewTabPageLocation (browsers offer no user setting for it)."
  fi
  panel_bottom
  hr_blank

  note "Your 'On startup' setting (including previous tabs) is left untouched."
  note "Homepage and Home button stay editable in the browser's Settings."
  if [[ "$BR_KIND" != firefox ]]; then
    note "Only the new-tab URL is managed, because Chromium has no preference for it."
  fi

  if (( ASSUME_YES == 0 )); then
    hr_blank
    local answer
    printf '  %sProceed with this install?%s [Y/n]: ' "$C_BOLD" "$C_RESET"
    read -r answer || exit 1
    case "${answer:-Y}" in
      y|Y|yes|YES) ;;
      *) say ""; say "  Cancelled. Nothing was changed."; exit 0 ;;
    esac
  fi
}

# ---------------------------------------------------------------------------
# Old policies (written by older versions of this installer)
# ---------------------------------------------------------------------------
as_root() {
  if [[ "$POLICY_ROOT" == /etc ]]; then sudo "$@"; else "$@"; fi
}

# Remove only the Koi Pond Homepage entry from a shared policies.json.
# Prints: foreign | unreadable | merged | empty.
strip_firefox_homepage() {
  local target="$1" out="$2"
  shift 2
  "$PY" - "$target" "$out" "$@" <<'PY'
import json, sys

target, out, *urls = sys.argv[1:]
urls = {u for u in urls if u}
try:
    with open(target, encoding="utf-8") as fh:
        data = json.load(fh)
except (OSError, ValueError):
    print("unreadable")
    sys.exit(0)

policies = data.get("policies") or {}
home = policies.get("Homepage") or {}
if not isinstance(home, dict) or home.get("URL") not in urls:
    print("foreign")
    sys.exit(0)

del policies["Homepage"]
data["policies"] = policies
with open(out, "w", encoding="utf-8") as fh:
    json.dump(data, fh, indent=2)
    fh.write("\n")
print("empty" if not policies else "merged")
PY
}

remove_legacy_policy() {
  local -a files=()
  local id path old_url=""
  if [[ -f "$INSTALL_DIR/.koi-pond" ]]; then
    old_url="$(sed -n 's/^installed[[:space:]]*//p' "$INSTALL_DIR/.koi-pond" | head -n 1)"
  fi
  for id in "${BROWSER_ORDER[@]}"; do
    [[ "${B_KIND[$id]}" == chromium ]] || continue
    path="${B_POLICY_PATH[$id]}/koi-pond.json"
    [[ -f "$path" ]] && files+=("$path")
  done

  local ff_policy="${B_POLICY_PATH[firefox]}" ff_state="none" ff_tmp=""
  if [[ -f "$ff_policy" ]]; then
    ff_tmp="$(mktemp)"
    ff_state="$(strip_firefox_homepage "$ff_policy" "$ff_tmp" "$SITE_URL" "$old_url")"
  fi
  local ff_hit=0
  [[ "$ff_state" == merged || "$ff_state" == empty ]] && ff_hit=1

  if (( ${#files[@]} == 0 && ff_hit == 0 )); then
    [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"
    return 0
  fi

  step "Replacing the old managed policy"
  note "An earlier version installed a policy that locked homepage settings."
  if [[ "$POLICY_ROOT" == /etc ]] && ! sudo -v; then
    warn "No administrator access - the old policy was left in place."
    note "Run ./install-homepage.sh --uninstall later to clear it."
    [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"
    return 0
  fi

  if (( DRY_RUN )); then
    for path in "${files[@]}"; do note "[dry-run] would remove $path"; done
    (( ff_hit )) && note "[dry-run] would remove the Koi Pond entry from $ff_policy"
    [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"
    return 0
  fi

  for path in "${files[@]}"; do
    as_root rm -f "$path" && ok "Removed $path"
  done
  if (( ff_hit )); then
    as_root install -D -m 644 "$ff_tmp" "$ff_policy" \
      && ok "Removed the Koi Pond entry from $ff_policy"
    [[ -f "$ff_policy.koi-backup" ]] && as_root rm -f "$ff_policy.koi-backup"
  fi
  [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"
  if [[ "$BR_KIND" == chromium ]]; then
    note "A new-tab-only policy is written after the page is installed."
  else
    note "Restart the browser to drop the old 'managed' notice."
  fi
}

run() {
  if (( DRY_RUN )); then
    printf '  %s[dry-run]%s %s\n' "$C_DIM" "$C_RESET" "$*"
  else
    "$@"
  fi
}

# ---------------------------------------------------------------------------
# Files
# ---------------------------------------------------------------------------
install_files() {
  step "Installing the pond"
  [[ -f "$SCRIPT_DIR/index.html" ]] || die "index.html missing - run this from the project folder."
  [[ -f "$SCRIPT_DIR/src/app.bundle.js" ]] || die "src/app.bundle.js missing - rebuild the bundle first."

  local items=(index.html style.css theme.js koishape.js watergl.js project.json assets src)

  if (( DRY_RUN )); then
    note "[dry-run] would copy: ${items[*]}"
    note "[dry-run] would copy to: $INSTALL_DIR"
    return 0
  fi

  mkdir -p "$INSTALL_DIR" || die "Cannot create $INSTALL_DIR"
  if [[ -f "$INSTALL_DIR/.koi-pond" ]]; then
    note "Updating the existing installation in place."
  elif [[ -n "$(ls -A "$INSTALL_DIR" 2>/dev/null)" ]]; then
    note "$INSTALL_DIR is not empty and was not created by this installer."
    local reply
    printf '  %sContinue and write into it?%s [y/N]: ' "$C_BOLD" "$C_RESET"
    read -r reply || exit 1
    [[ "$reply" =~ ^[yY]$ ]] || die "Choose another folder with --install-dir."
  fi

  local item
  for item in "${items[@]}"; do
    [[ -e "$SCRIPT_DIR/$item" ]] || continue
    if [[ -d "$SCRIPT_DIR/$item" ]]; then
      cp -a "$SCRIPT_DIR/$item" "$INSTALL_DIR/" || die "Failed to copy $item"
    else
      cp -a "$SCRIPT_DIR/$item" "$INSTALL_DIR/" || die "Failed to copy $item"
    fi
  done
  printf 'installed %s\n' "$SITE_URL" > "$INSTALL_DIR/.koi-pond"

  local bytes
  bytes="$(du -sh "$INSTALL_DIR" 2>/dev/null | cut -f1)"
  ok "Page installed at $INSTALL_DIR (${bytes:-?})."
}

# ---------------------------------------------------------------------------
# Local server
# ---------------------------------------------------------------------------
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/koi-pond.service"

port_free() {
  "$PY" - "$1" <<'PY'
import socket, sys
s = socket.socket()
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    sys.exit(1)
finally:
    s.close()
PY
}

pick_port() {
  local p="$PORT" i
  for (( i = 0; i < 25; i++ )); do
    if port_free "$(( p + i ))"; then
      if (( i > 0 )); then
        warn "Port $PORT is busy; using $(( p + i )) instead."
      fi
      PORT=$(( p + i ))
      SITE_URL="http://127.0.0.1:$PORT/"
      return 0
    fi
  done
  die "No free port between $PORT and $(( PORT + 24 )). Pass --port."
}

page_up() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "$SITE_URL" 2>/dev/null | grep -qi '<title'
  else
    "$PY" - "$SITE_URL" <<'PY' >/dev/null 2>&1
import sys, urllib.request
with urllib.request.urlopen(sys.argv[1], timeout=2) as r:
    sys.exit(0 if b"<title" in r.read(4096).lower() else 1)
PY
  fi
}

wait_for_page() {
  local i
  for (( i = 0; i < 25; i++ )); do
    if page_up; then return 0; fi
    sleep 0.2
  done
  return 1
}

start_server() {
  step "Starting the local server"

  if (( DRY_RUN )); then
    note "[dry-run] would write $UNIT_FILE"
    note "[dry-run] would run: $PY -m http.server $PORT --bind 127.0.0.1 --directory \"$INSTALL_DIR\""
    note "[dry-run] would check $SITE_URL"
    return 0
  fi

  if systemctl --user show-environment >/dev/null 2>&1; then
    mkdir -p "$UNIT_DIR"
    cat > "$UNIT_FILE" <<EOF
[Unit]
Description=Koi Pond homepage (local static server)
After=network.target

[Service]
Type=simple
ExecStart=$PY -m http.server $PORT --bind 127.0.0.1 --directory "$INSTALL_DIR"
Restart=on-failure
RestartSec=2

[Install]
WantedBy=default.target
EOF
    if systemctl --user daemon-reload >/dev/null 2>&1 \
      && systemctl --user enable --now koi-pond.service >/dev/null 2>&1; then
      if wait_for_page; then
        ok "Server running as user service koi-pond.service on port $PORT."
        SERVER_MODE="systemd"
        return 0
      fi
      warn "Service started but the page did not answer yet."
    fi
    warn "systemd user service did not start; falling back to a background process."
  fi

  nohup "$PY" -m http.server "$PORT" --bind 127.0.0.1 --directory "$INSTALL_DIR" \
    >/dev/null 2>&1 &
  printf '%s\n' "$!" > "$INSTALL_DIR/.koi-pond.pid"
  if wait_for_page; then
    ok "Server running in the background (pid $(cat "$INSTALL_DIR/.koi-pond.pid"))."
    note "This one does not survive a reboot - enable a systemd user session for that."
    SERVER_MODE="background"
  else
    bad "The page is not answering on $SITE_URL."
    die "Server failed to start. Try: $PY -m http.server $PORT --directory \"$INSTALL_DIR\""
  fi
}

# ---------------------------------------------------------------------------
# Browser settings
# ---------------------------------------------------------------------------
SETTINGS_STATE="none"

chromium_preferences_path() {
  local cfg="${B_CFG[$BROWSER_ID]}" best=""
  [[ -d "$cfg" ]] || return 1
  best="$(find "$cfg" -maxdepth 2 -type f -name Preferences \
            -not -path '*/System Profile/*' \
            -printf '%T@ %p\n' 2>/dev/null \
          | sort -nr | head -n 1 | cut -d' ' -f2-)"
  if [[ -z "$best" && -d "$cfg/Default" ]]; then
    best="$cfg/Default/Preferences"
  fi
  [[ -n "$best" ]] || return 1
  printf '%s\n' "$best"
}

apply_browser_settings() {
  step "Setting the homepage in $BR_NAME"

  if browser_running "$BROWSER_ID"; then
    warn "$BR_NAME is running, so its profile was not changed."
    note "Quit it completely and run this installer again to apply the homepage."
    SETTINGS_STATE=running
    return 0
  fi

  if (( DRY_RUN )); then
    note "[dry-run] would set the homepage and Home button to $SITE_URL"
    note "[dry-run] in $BR_NAME's own profile (homepage settings)."
    SETTINGS_STATE=dry
    return 0
  fi

  if [[ "$BR_KIND" == chromium ]]; then
    local prefs
    if ! prefs="$(chromium_preferences_path)"; then
      warn "No $BR_NAME profile found; set the homepage by hand to $SITE_URL"
      SETTINGS_STATE=manual
      return 0
    fi
    local result=""
    result="$("$PY" - "$prefs" "$SITE_URL" <<'PY'
import json, os, shutil, sys

path, url = sys.argv[1:3]
data = {}
if os.path.isfile(path):
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        print("unreadable")
        sys.exit(0)
    if not isinstance(data, dict):
        print("unreadable")
        sys.exit(0)

backup = path + ".koi-backup"
if os.path.isfile(path) and not os.path.exists(backup):
    shutil.copy2(path, backup)

data["homepage"] = url
data["homepage_is_newtabpage"] = False
browser = data.get("browser")
if not isinstance(browser, dict):
    browser = {}
browser["show_home_button"] = True
data["browser"] = browser

os.makedirs(os.path.dirname(path), exist_ok=True)
tmp = path + ".koi-tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    json.dump(data, fh, separators=(",", ":"))
    fh.write("\n")
os.replace(tmp, path)
print("ok")
PY
)"
    if [[ "$result" != ok ]]; then
      warn "Could not read $prefs; set the homepage by hand to $SITE_URL"
      SETTINGS_STATE=manual
      return 0
    fi
    ok "Homepage and Home button set in Chromium's own settings."
    note "Profile: $prefs"
    note "Change them any time in the browser's Settings; nothing is locked."
    note "Backup kept at $prefs.koi-backup (used by --uninstall)."
    SETTINGS_STATE=applied
    return 0
  fi

  # Firefox: edit prefs.js in the default profile, never a policy file.
  local result=""
  result="$("$PY" - "${B_CFG[$BROWSER_ID]}" "$SITE_URL" <<'PY'
import configparser, glob, json, os, shutil, sys

base, url = sys.argv[1:3]
profiles = []
ini = os.path.join(base, "profiles.ini")
if os.path.isfile(ini):
    cp = configparser.RawConfigParser()
    try:
        cp.read(ini)
    except configparser.Error:
        pass
    for sec in cp.sections():
        if not sec.startswith("Profile"):
            continue
        rel = cp.get(sec, "IsRelative", fallback="1") == "1"
        path = cp.get(sec, "Path", fallback="")
        if not path:
            continue
        full = os.path.join(base, path) if rel else path
        if os.path.isdir(full):
            profiles.append((cp.get(sec, "Default", fallback="0") == "1",
                             os.path.getmtime(full), full))
if not profiles:
    profiles = [(False, os.path.getmtime(p), os.path.dirname(p))
                for p in glob.glob(os.path.join(base, "*", "prefs.js"))]
if not profiles:
    print("noprofile")
    sys.exit(0)

profiles.sort(reverse=True)
profile = profiles[0][2]
prefs = os.path.join(profile, "prefs.js")
backup = prefs + ".koi-backup"
if os.path.isfile(prefs) and not os.path.exists(backup):
    shutil.copy2(prefs, backup)

lines = []
if os.path.isfile(prefs):
    with open(prefs, encoding="utf-8", errors="replace") as fh:
        lines = fh.read().splitlines()
line = 'user_pref("browser.startup.homepage", %s);' % json.dumps(url)
found = False
for i, old in enumerate(lines):
    if old.strip().startswith('user_pref("browser.startup.homepage"'):
        lines[i] = line
        found = True
if not found:
    lines.append(line)
tmp = prefs + ".koi-tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    fh.write("\n".join(lines) + "\n")
os.replace(tmp, prefs)
print("ok " + prefs)
PY
)"
  if [[ "$result" == noprofile ]]; then
    warn "No Firefox profile found; set the homepage by hand to $SITE_URL"
    SETTINGS_STATE=manual
    return 0
  fi
  if [[ "$result" != ok* ]]; then
    warn "Could not update the Firefox profile; set the homepage by hand to $SITE_URL"
    SETTINGS_STATE=manual
    return 0
  fi
  ok "Firefox homepage set in its own settings."
  note "Profile: ${result#ok }"
  note "Change it any time in Firefox Settings; nothing is locked."
  note "Backup kept at ${result#ok }.koi-backup (used by --uninstall)."
  SETTINGS_STATE=applied
}

# ---------------------------------------------------------------------------
# New tab page
# ---------------------------------------------------------------------------
NEW_TAB_STATE="none"

apply_new_tab_policy() {
  step "Setting the new tab page"

  if [[ "$BR_KIND" != chromium ]]; then
    NEW_TAB_STATE=manual
    note "Firefox has neither a setting nor a policy for a custom new-tab URL."
    note "Install 'New Tab Override' and point it at $SITE_URL to change new tabs."
    return 0
  fi

  local target="${B_POLICY_PATH[$BROWSER_ID]}/koi-pond.json"

  if (( DRY_RUN )); then
    note "[dry-run] would write $target with only NewTabPageLocation"
    NEW_TAB_STATE=dry
    return 0
  fi

  if [[ "$POLICY_ROOT" == /etc ]] && ! command -v sudo >/dev/null 2>&1; then
    warn "sudo not found, so the new-tab policy was not written."
    note "Install sudo and rerun, or use the 'New Tab Override' extension."
    NEW_TAB_STATE=failed
    return 0
  fi
  if [[ "$POLICY_ROOT" == /etc ]] && ! sudo -v; then
    warn "No administrator access, so the new-tab policy was not written."
    note "Rerun the installer and allow sudo, or use a new-tab extension."
    NEW_TAB_STATE=failed
    return 0
  fi

  local tmp
  tmp="$(mktemp)" || { NEW_TAB_STATE=failed; return 0; }
  "$PY" - "$tmp" "$SITE_URL" <<'PY'
import json, sys

path, url = sys.argv[1:3]
with open(path, "w", encoding="utf-8") as fh:
    json.dump({"NewTabPageLocation": url}, fh, indent=2)
    fh.write("\n")
PY
  if as_root install -D -m 644 "$tmp" "$target"; then
    ok "New tabs will open the pond."
    note "Policy: $target (NewTabPageLocation only)."
    note "Homepage, Home button and startup stay editable; restart $BR_NAME to apply."
    NEW_TAB_STATE=applied
  else
    warn "Could not write $target; new tabs keep the normal page."
    note "Set the new tab by hand with a new-tab extension instead."
    NEW_TAB_STATE=failed
  fi
  rm -f "$tmp"
}

# ---------------------------------------------------------------------------
# Finish
# ---------------------------------------------------------------------------
finish() {
  step "Done"
  panel_top "Koi pond is installed"
  pad_line "Home page  $SITE_URL"
  pad_line "Files      $INSTALL_DIR"
  if [[ "${SERVER_MODE:-}" == systemd ]]; then
    pad_line "Server     systemd user service 'koi-pond.service' (starts at login)"
  else
    pad_line "Server     background process on 127.0.0.1:$PORT"
  fi
  pad_line "Browser    $BR_NAME"
  panel_bottom

  hr_blank
  case "$SETTINGS_STATE" in
    applied)
      note "Homepage set in $BR_NAME's own settings; change it there any time."
      note "Startup tabs: your existing setting is left alone."
      ;;
    running)
      warn "$BR_NAME was running, so its homepage was not changed."
      note "Quit it completely and run this installer again to apply the homepage."
      ;;
    manual)
      note "Set the homepage to $SITE_URL in $BR_NAME's settings."
      ;;
    dry)
      note "[dry-run] the homepage was not actually changed."
      ;;
  esac
  case "$NEW_TAB_STATE" in
    applied)
      note "New tabs open the pond through a single NewTabPageLocation policy."
      note "Homepage, Home button and startup remain editable; only the new-tab URL is managed."
      note "Restart $BR_NAME to pick up the new tab page. A 'managed' notice may appear."
      ;;
    manual)
      note "New tabs: install the 'New Tab Override' extension and set it to $SITE_URL."
      ;;
    failed)
      warn "New tabs were not changed; the homepage and Home button still work."
      ;;
    dry)
      note "[dry-run] the new-tab policy was not written."
      ;;
  esac

  hr_blank
  panel_top "To undo"
  pad_line "Run ./install-homepage.sh --uninstall: it stops the server, removes"
  pad_line "the files and restores the previous homepage where unchanged."
  pad_line "systemctl --user disable --now koi-pond.service   (or kill the pid)"
  pad_line "rm -rf $INSTALL_DIR"
  panel_bottom
  say ""

  if (( ASSUME_YES == 0 && ! DRY_RUN )) && [[ -n "$BR_BIN" ]] && ! browser_running "$BROWSER_ID"; then
    local answer
    printf '  %sOpen %s now?%s [y/N]: ' "$C_BOLD" "$BR_NAME" "$C_RESET"
    read -r answer || answer=""
    if [[ "$answer" =~ ^[yY]$ ]]; then
      nohup "$BR_BIN" >/dev/null 2>&1 &
      ok "Launched $BR_NAME."
    fi
  fi
}

# ---------------------------------------------------------------------------
# Uninstall
# ---------------------------------------------------------------------------
restore_chromium_homepage() {
  local backup="$1"
  shift
  "$PY" - "$backup" "$@" <<'PY'
import json, os, sys

backup, *raw = sys.argv[1:]
urls = {u for u in raw if u}
pref = backup[:-len(".koi-backup")]
try:
    with open(pref, encoding="utf-8") as fh:
        cur = json.load(fh)
    with open(backup, encoding="utf-8") as fh:
        old = json.load(fh)
except (OSError, ValueError):
    print("unreadable")
    sys.exit(0)
if not isinstance(cur, dict):
    print("unreadable")
    sys.exit(0)
if not isinstance(old, dict):
    old = {}

changed = False
home_reverted = False
if cur.get("homepage") in urls:
    if "homepage" in old:
        cur["homepage"] = old["homepage"]
    else:
        cur.pop("homepage", None)
    changed = True
    home_reverted = True
if cur.get("homepage_is_newtabpage") is False:
    if "homepage_is_newtabpage" in old:
        cur["homepage_is_newtabpage"] = old["homepage_is_newtabpage"]
    else:
        cur.pop("homepage_is_newtabpage", None)
    changed = True
browser = cur.get("browser")
browser_old = old.get("browser")
if isinstance(browser, dict):
    if not isinstance(browser_old, dict):
        browser_old = {}
    if browser.get("show_home_button") is True:
        if "show_home_button" in browser_old:
            browser["show_home_button"] = browser_old["show_home_button"]
        else:
            browser.pop("show_home_button", None)
        changed = True

if changed:
    tmp = pref + ".koi-tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cur, fh, separators=(",", ":"))
        fh.write("\n")
    os.replace(tmp, pref)
try:
    os.remove(backup)
except OSError:
    pass
print("reverted" if home_reverted else "kept")
PY
}

restore_firefox_homepage() {
  local backup="$1"
  shift
  "$PY" - "$backup" "$@" <<'PY'
import json, os, re, sys

backup, *raw = sys.argv[1:]
urls = {u for u in raw if u}
prefs = backup[:-len(".koi-backup")]
pat = re.compile(r'^\s*user_pref\("browser\.startup\.homepage",\s*(.+)\);\s*$')

def read(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as fh:
            return fh.read().splitlines()
    except OSError:
        return []

lines = read(prefs)
old_lines = read(backup)
old_line = next((l for l in old_lines if pat.match(l)), None)
changed = False
out = []
for line in lines:
    m = pat.match(line)
    if not m:
        out.append(line)
        continue
    try:
        value = json.loads(m.group(1))
    except ValueError:
        value = None
    if value not in urls:
        out.append(line)
        continue
    changed = True
    if old_line is not None:
        out.append(old_line)

if changed:
    tmp = prefs + ".koi-tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write("\n".join(out) + "\n")
    os.replace(tmp, prefs)
try:
    os.remove(backup)
except OSError:
    pass
print("reverted" if changed else "kept")
PY
}

uninstall_main() {
  step "Uninstalling the pond"
  find_python
  [[ -n "$PY" ]] || die "python3 is required to restore browser settings."

  local marker="$INSTALL_DIR/.koi-pond"
  local installed_url="" default_url="http://127.0.0.1:$PORT/"
  if [[ -f "$marker" ]]; then
    installed_url="$(sed -n 's/^installed[[:space:]]*//p' "$marker" | head -n 1)"
  fi

  # Chromium-family policy files created by this installer.
  local -a chrome_policies=()
  local id path
  for id in "${BROWSER_ORDER[@]}"; do
    [[ "${B_KIND[$id]}" == chromium ]] || continue
    path="${B_POLICY_PATH[$id]}/koi-pond.json"
    [[ -f "$path" ]] && chrome_policies+=("$path")
  done

  # Firefox shares one policy file, so only remove our own Homepage entry.
  local ff_policy="${B_POLICY_PATH[firefox]}" ff_state="none" ff_tmp=""
  if [[ -f "$ff_policy" ]]; then
    ff_tmp="$(mktemp)"
    ff_state="$(strip_firefox_homepage "$ff_policy" "$ff_tmp" "$installed_url" "$default_url")"
  fi

  # Homepage backups written when the installer edited a browser profile.
  local -a chrome_backups=()
  local b
  for id in "${BROWSER_ORDER[@]}"; do
    [[ "${B_KIND[$id]}" == chromium ]] || continue
    [[ -d "${B_CFG[$id]}" ]] || continue
    while IFS= read -r b; do
      [[ -n "$b" ]] && chrome_backups+=("$b")
    done < <(find "${B_CFG[$id]}" -maxdepth 2 -type f -name 'Preferences.koi-backup' 2>/dev/null)
  done
  local -a ff_backups=()
  if [[ -d "${B_CFG[firefox]}" ]]; then
    while IFS= read -r b; do
      [[ -n "$b" ]] && ff_backups+=("$b")
    done < <(find "${B_CFG[firefox]}" -maxdepth 2 -type f -name 'prefs.js.koi-backup' 2>/dev/null)
  fi

  local bg_pid=""
  if [[ -f "$INSTALL_DIR/.koi-pond.pid" ]]; then
    bg_pid="$(head -n 1 "$INSTALL_DIR/.koi-pond.pid" 2>/dev/null)"
    [[ "$bg_pid" =~ ^[0-9]+$ ]] || bg_pid=""
  fi

  local unit_present=0 ff_matched=0 dir_present=0
  [[ -f "$UNIT_FILE" ]] && unit_present=1
  [[ "$ff_state" == empty || "$ff_state" == merged ]] && ff_matched=1
  [[ -d "$INSTALL_DIR" ]] && dir_present=1

  if (( ${#chrome_policies[@]} == 0 && ff_matched == 0 && unit_present == 0 \
        && ${#bg_pid} == 0 && dir_present == 0 \
        && ${#chrome_backups[@]} == 0 && ${#ff_backups[@]} == 0 )); then
    say ""
    ok "Nothing to remove - no installed pond was found."
    note "Looked in $INSTALL_DIR, the browser profiles and the policy folders."
    [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"
    return 0
  fi

  panel_top "Uninstall plan"
  if (( ${#chrome_policies[@]} )); then
    pad_line "Browser policy  remove ${#chrome_policies[@]} koi-pond.json file(s)"
    for path in "${chrome_policies[@]}"; do pad_line "                $path"; done
  else
    pad_line "Browser policy  no Koi Pond policy file found"
  fi
  case "$ff_state" in
    merged)     pad_line "Firefox policy  remove the Koi Pond Homepage entry" ;;
    empty)      pad_line "Firefox policy  remove the last entry (Koi Pond Homepage)" ;;
    unreadable) pad_line "Firefox policy  unreadable - left unchanged" ;;
    foreign)    pad_line "Firefox policy  no Koi Pond Homepage - left unchanged" ;;
    *)          pad_line "Firefox policy  not configured" ;;
  esac
  if (( ${#chrome_backups[@]} || ${#ff_backups[@]} )); then
    local backup
    for backup in "${chrome_backups[@]}" "${ff_backups[@]}"; do
      pad_line "Homepage        restore the previous value in"
      pad_line "                ${backup%.koi-backup}"
    done
  fi
  if (( unit_present )); then
    pad_line "Server          stop and remove koi-pond.service"
  elif [[ -n "$bg_pid" ]]; then
    pad_line "Server          stop background server (pid $bg_pid)"
  else
    pad_line "Server          no background server recorded"
  fi
  if [[ -f "$marker" ]]; then
    pad_line "Files           remove $INSTALL_DIR"
  elif [[ -d "$INSTALL_DIR" ]]; then
    pad_line "Files           keep $INSTALL_DIR (no installer marker)"
  else
    pad_line "Files           no installed folder"
  fi
  panel_bottom

  if (( ASSUME_YES == 0 && ! DRY_RUN )); then
    hr_blank
    local answer
    printf '  %sRemove all of the above?%s [y/N]: ' "$C_BOLD" "$C_RESET"
    read -r answer || exit 1
    [[ "$answer" =~ ^[yY] ]] || { say ""; say "  Cancelled. Nothing was changed."; [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"; return 0; }
  fi

  step "Removing"
  local removed_chrome=0
  for path in "${chrome_policies[@]}"; do
    if run as_root rm -f "$path"; then
      (( removed_chrome += 1 ))
    fi
  done
  if (( ${#chrome_policies[@]} )) && (( ! DRY_RUN )); then
    ok "Removed $removed_chrome Chromium-family policy file(s)."
  fi

  if (( ff_matched )); then
    if run as_root install -D -m 644 "$ff_tmp" "$ff_policy"; then
      (( DRY_RUN )) || ok "Removed the Koi Pond Homepage entry from the Firefox policy."
      if [[ -f "$ff_policy.koi-backup" ]]; then
        run as_root rm -f "$ff_policy.koi-backup"
        (( DRY_RUN )) || note "Removed the installer's backup of the old Firefox policy."
      fi
    else
      warn "Could not update $ff_policy - remove the Homepage entry by hand."
    fi
  fi
  [[ -n "$ff_tmp" ]] && rm -f "$ff_tmp"

  if (( ${#chrome_backups[@]} || ${#ff_backups[@]} )); then
    if browser_running "microsoft-edge" || browser_running "chromium" || browser_running "firefox" \
       || browser_running "google-chrome" || browser_running "brave" || browser_running "vivaldi"; then
      warn "A browser is running; quit it before uninstalling or the restored file may be overwritten."
    fi
    local backup state
    for backup in "${chrome_backups[@]}"; do
      if (( DRY_RUN )); then
        note "[dry-run] would restore the homepage in ${backup%.koi-backup}"
      else
        state="$(restore_chromium_homepage "$backup" "$installed_url" "$default_url")"
        case "$state" in
          reverted) ok "Restored the previous homepage in ${backup%.koi-backup}" ;;
          kept)     note "Homepage in ${backup%.koi-backup} was changed since install - left alone." ;;
          *)        warn "Could not restore ${backup%.koi-backup} - set the homepage by hand." ;;
        esac
      fi
    done
    for backup in "${ff_backups[@]}"; do
      if (( DRY_RUN )); then
        note "[dry-run] would restore the homepage in ${backup%.koi-backup}"
      else
        state="$(restore_firefox_homepage "$backup" "$installed_url" "$default_url")"
        case "$state" in
          reverted) ok "Restored the previous homepage in ${backup%.koi-backup}" ;;
          kept)     note "Homepage in ${backup%.koi-backup} was changed since install - left alone." ;;
          *)        warn "Could not restore ${backup%.koi-backup} - set the homepage by hand." ;;
        esac
      fi
    done
  fi

  if (( unit_present )); then
    run systemctl --user disable --now koi-pond.service 2>/dev/null || true
    if run rm -f "$UNIT_FILE"; then
      run systemctl --user daemon-reload 2>/dev/null || true
      (( DRY_RUN )) || ok "Stopped and removed koi-pond.service."
    fi
  elif [[ -n "$bg_pid" ]] && kill -0 "$bg_pid" 2>/dev/null; then
    run kill "$bg_pid" || true
    (( DRY_RUN )) || ok "Stopped the background server (pid $bg_pid)."
  fi

  if [[ -f "$marker" ]]; then
    run rm -rf "$INSTALL_DIR" && { (( DRY_RUN )) || ok "Removed $INSTALL_DIR."; }
  elif [[ -d "$INSTALL_DIR" ]]; then
    warn "Left $INSTALL_DIR alone: it has no installer marker."
    note "Remove it yourself if you are sure it is the pond copy."
  fi

  say ""
  if (( DRY_RUN )); then
    note "[dry-run] nothing was changed."
  else
    panel_top "Koi pond is uninstalled"
    pad_line "Browser policy  cleared where present"
    pad_line "Homepage        previous value restored where unchanged"
    pad_line "Server          stopped"
    pad_line "Files           removed"
    panel_bottom
    hr_blank
    note "Restart any open browser so the old homepage goes away."
  fi
  say ""
}

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
render_banner
if (( UNINSTALL )); then
  uninstall_main
  exit 0
fi
check_requirements
choose_browser
pick_port
SITE_URL="http://127.0.0.1:$PORT/"
detect_plan
remove_legacy_policy
install_files
start_server
apply_browser_settings
apply_new_tab_policy
finish
