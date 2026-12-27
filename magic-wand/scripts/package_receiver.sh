#!/bin/bash
# Release credentials and all intermediate files belong to the disposable runner.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
cd "$(dirname "$0")/.."
[[ "$("$SPARKLE_TOOLS/generate_keys" --account "$SPARKLE_ACCOUNT" -p)" == "$SPARKLE_PUBLIC_ED_KEY" ]]
# The isolated keychain must contain exactly one Developer ID app certificate for this team.
export RELEASE_IDENTITY
RELEASE_IDENTITY=$(security find-identity -v -p codesigning "$RELEASE_KEYCHAIN" |
  awk -v team="($RELEASE_TEAM)" '/Developer ID Application:/ && index($0,team) {print $2}')
[[ "$RELEASE_IDENTITY" =~ ^[A-F0-9a-f]{40}$ ]]
zsh scripts/build_receiver.sh --release
app='build.noindex/Wand Receiver.app'
out="$RUNNER_TEMP/release"
mkdir "$out"
cp "$RUNNER_TEMP/release.json" "$out/"
ditto -c -k --sequesterRsrc --keepParent "$app" "$RUNNER_TEMP/submission.zip"
xcrun notarytool submit "$RUNNER_TEMP/submission.zip" --wait --timeout 40m \
  --keychain "$NOTARY_KEYCHAIN" --keychain-profile "$NOTARY_PROFILE" --output-format json > "$RUNNER_TEMP/notary.json"
python3 -c 'import json,sys;sys.exit(json.load(open(sys.argv[1]))["status"]!="Accepted")' "$RUNNER_TEMP/notary.json"
for try in 1 2 3 4 5 6; do
  if xcrun stapler staple "$app"; then break; fi
  test "$try" -lt 6
  sleep 15
done
archive="$out/$RECEIVER_ARCHIVE"
ditto -c -k --sequesterRsrc --keepParent "$app" "$archive"
# Use the same app-specific key for the archive and its bundle-bound feed.
"$SPARKLE_TOOLS/sign_update" --ed-key-file "$SPARKLE_KEY_FILE" -p "$archive" |
  python3 scripts/receiver_release.py feed "$out"
"$SPARKLE_TOOLS/sign_update" --ed-key-file "$SPARKLE_KEY_FILE" "$out/appcast.xml"
signature=$(python3 scripts/receiver_release.py check-feed "$out")
"$SPARKLE_TOOLS/sign_update" --ed-key-file "$SPARKLE_KEY_FILE" --verify "$out/appcast.xml"
"$SPARKLE_TOOLS/sign_update" --ed-key-file "$SPARKLE_KEY_FILE" --verify "$archive" "$signature"
# Inspect a fresh extraction of the exact signed archive.
mkdir "$RUNNER_TEMP/verification"
ditto -x -k "$archive" "$RUNNER_TEMP/verification"
final="$RUNNER_TEMP/verification/Wand Receiver.app"
python3 scripts/receiver_release.py check-bundle "$final"
codesign --verify --deep --strict "$final"
codesign --display --verbose=4 "$final" 2> "$RUNNER_TEMP/signature"
grep -qF "TeamIdentifier=$RELEASE_TEAM" "$RUNNER_TEMP/signature"
grep -q '^Authority=Developer ID Application:' "$RUNNER_TEMP/signature"
grep -q 'flags=.*runtime' "$RUNNER_TEMP/signature"
test "$(lipo -archs "$final/Contents/MacOS/WandReceiver")" = arm64
xcrun stapler validate "$final"
spctl --assess --type execute "$final"
python3 scripts/receiver_release.py checksum "$out" > "$out/SHA256SUMS"
(cd "$out" && shasum -a 256 -c SHA256SUMS)
