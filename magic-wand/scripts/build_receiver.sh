#!/bin/zsh
# Build Wand Receiver.app from receiver/ into build.noindex/. Needs the Xcode command line tools.
# Default: local, ad hoc and never update-enabled. Explicit release packaging
# embeds the verified Sparkle framework. Neither path installs or launches.
set -euo pipefail
ROOT="${0:A:h:h}"
APP="$ROOT/build.noindex/Wand Receiver.app"
typeset -a release_flags
release_flags=()
if (( $# )); then
  [[ "$#" == 1 && "$1" == --release ]] || { echo 'Expected --release or no arguments' >&2; exit 2; }
  : "${SPARKLE_TOOLS:?Missing pinned Sparkle tools}" "${SPARKLE_PUBLIC_ED_KEY:?Missing public update key}"
  : "${RELEASE_IDENTITY:?Missing Developer ID identity}" "${RELEASE_TEAM:?Missing Apple team}"
  [[ "$RELEASE_IDENTITY" != - ]] || { echo 'Refusing ad-hoc release signing' >&2; exit 2; }
  framework_dir="${SPARKLE_TOOLS:h}/Sparkle.xcframework/macos-arm64_x86_64"
  [[ -d "$framework_dir/Sparkle.framework" ]] || { echo 'Sparkle framework unavailable' >&2; exit 2; }
  minimum=$(/usr/libexec/PlistBuddy -c 'Print LSMinimumSystemVersion' "$ROOT/receiver/Info.plist")
  release_flags=(-target "arm64-apple-macosx$minimum" -D WAND_SPARKLE -F "$framework_dir" -framework Sparkle -Xlinker -rpath -Xlinker @executable_path/../Frameworks)
fi
python3 "$ROOT/scripts/build.py" --check
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$ROOT/receiver/Info.plist" "$APP/Contents/Info.plist"
# All receiver source files are owned by this target, including device adapters.
swiftc -O "${release_flags[@]}" "$ROOT/receiver/Sources/"*.swift \
  -o "$APP/Contents/MacOS/WandReceiver"
# The receiver sends only code over the slow UART link; the readable bridge keeps its comments.
cp "$ROOT/device/generated/wand-mode-bridge.compact.js" "$APP/Contents/Resources/wand-mode-bridge.js"
cp "$ROOT/device/generated/wand-power-policy.compact.js" "$APP/Contents/Resources/wand-power-policy.js"
cp "$ROOT/device/generated/wand-commands.json" "$ROOT/device/generated/wand-runtime-version.txt" "$APP/Contents/Resources/"
# The instruction panel's content, generated from wand.json (scripts/guide_build.py).
cp "$ROOT/device/generated/wand-guide.json" "$APP/Contents/Resources/wand-guide.json"
# Sense profile: the canonical Puck program run on the Mac. The readable base keeps its
# function declarations for the shim's in-place replaceWith; it is the same source whose
# body hash is wand-runtime-version.txt. The shim is the website/test Espruino host, unchanged.
cp "$ROOT/device/wand-mouse-prototype.js" "$APP/Contents/Resources/wand-base.js"
cp "$ROOT/../docs/sim/espruino.js" "$APP/Contents/Resources/wand-espruino.js"
cp "$ROOT/device/sense/wand-sense-host.js" "$APP/Contents/Resources/wand-sense-host.js"
# Public original artwork, generated alongside the website icons by scripts/make_images.py.
mkdir -p "$APP/Contents/Resources/SpellArt"
for asset in Cosmos.metal Beyond.metal World.png Sun.png Ivy.png; do
  cp "$ROOT/receiver/SpellArt/$asset" "$APP/Contents/Resources/SpellArt/"
done
cp "$ROOT/receiver/AppIcon.icns" "$APP/Contents/Resources/AppIcon.icns"
# Reuse the existing dashboard verbatim inside the receiver's ordinary window.
mkdir -p "$APP/Contents/Resources/magic-wand/hardware/xiao-wand-dashboard" "$APP/Contents/Resources/magic-wand/prototypes"
mkdir -p "$APP/Contents/Resources/docs/lib/three-0.185.1"
cp "$ROOT"/../docs/lib/three-0.185.1/{LICENSE.txt,three.core.min.js,three.module.min.js} "$APP/Contents/Resources/docs/lib/three-0.185.1/"
dashboard="$ROOT/hardware/xiao-wand-dashboard"
scene=("${(@f)$(cat "$dashboard/observatory-assets.txt")}")
for asset in bridge.py observatory-assets.txt "${scene[@]}" backdrop.mjs library.mjs library.png orientation.png mark.png observatory.jpg index.html styles.css app.mjs battery-history.mjs model.mjs control-roles.mjs films.mjs film-hand.mjs film-effects.mjs film-stories.mjs live-instruments.mjs pointer-instruments.mjs feature-visuals.mjs trail-preview.mjs transports.mjs replacement-keys.json; do
  cp "$dashboard/$asset" "$APP/Contents/Resources/magic-wand/hardware/xiao-wand-dashboard/$asset"
done
python3 "$ROOT/scripts/trail_samples.py" --output "$APP/Contents/Resources/magic-wand/hardware/xiao-wand-dashboard/trail-samples.noindex"
cp "$ROOT/prototypes/sense-r58.json" "$APP/Contents/Resources/magic-wand/prototypes/sense-r58.json"
if (( ${#release_flags} )); then
  mkdir -p "$APP/Contents/Frameworks" "$APP/Contents/Resources/LICENSES"
  sparkle="$APP/Contents/Frameworks/Sparkle.framework"
  ditto "$framework_dir/Sparkle.framework" "$sparkle"
  cp "${SPARKLE_TOOLS:h}/LICENSE" "$APP/Contents/Resources/LICENSES/Sparkle.txt"
  python3 "$ROOT/scripts/receiver_release.py" configure "$APP"
  # Keep versioned symlinks, and sign nested code from the inside out.
  for component in "$sparkle/Versions/B/Autoupdate" "$sparkle/Versions/B/Updater.app" \
    "$sparkle/Versions/B/XPCServices/Downloader.xpc" "$sparkle/Versions/B/XPCServices/Installer.xpc" \
    "$sparkle" "$APP"; do
    codesign --force --options runtime --timestamp --sign "$RELEASE_IDENTITY" "$component"
  done
  codesign --verify --deep --strict -R="anchor apple generic and identifier \"com.ethansk.wand-receiver\" and certificate leaf[subject.OU] = \"$RELEASE_TEAM\" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists" "$APP"
else
  codesign --force --sign - --identifier com.ethansk.wand-receiver -r='designated => identifier "com.ethansk.wand-receiver"' "$APP"
  codesign --verify --strict "$APP"
fi
echo "Built $APP"
