#!/bin/bash
# browser.sh [palm|plain]: run the PasswordInput suite (password-input.js) in
# a headless Chromium on the host, as tests/caret/browser.sh does: "palm"
# (the default) gives the page the caret suite's stand-in PalmSystem, so
# Enyo takes its device code paths; "plain" runs it as a desktop page.
# CHROME, PORT and HTTP_PORT override the browser and the two ports; BUILD=1
# compresses Enyo first, as the enyo-1.0 recipe does, and loads the build.
set -e
T=$(cd "$(dirname "$0")" && pwd)
ENYO=$(cd "$T/../.." && pwd)
MODE=${1:-palm}
CHROME=${CHROME:-chromium}
PORT=${PORT:-9336}
HTTP_PORT=${HTTP_PORT:-8768}
Q="?debug=1"; [ -n "$BUILD" ] && Q="?build=1"
[ "$MODE" = palm ] && Q="$Q&palm=1"

W=$T/out/www
mkdir -p "$W/usr/palm/frameworks/enyo" "$W/password-input"
if [ -n "$BUILD" ]; then
	rm -rf "$T/out/enyo-built" && mkdir -p "$T/out/enyo-built"
	cp -r "$ENYO/framework" "$T/out/enyo-built/"
	node "$ENYO/support/enyo-compress/enyo-compress.js" "$T/out/enyo-built/framework/source" \
		--no-color --make-enyo -o "$T/out/enyo-built/framework/build" >/dev/null
	ln -sfn "$T/out/enyo-built" "$W/usr/palm/frameworks/enyo/0.10"
else
	ln -sfn "$ENYO" "$W/usr/palm/frameworks/enyo/0.10"
fi
for f in index.html depends.js password-app.js; do ln -sfn "$T/app/$f" "$W/password-input/$f"; done
ln -sfn "$ENYO/tests/caret/app/palm-fake.js" "$W/password-input/palm-fake.js"

python3 -m http.server "$HTTP_PORT" --bind 127.0.0.1 --directory "$W" >/dev/null 2>&1 &
HTTP=$!
rm -rf "$T/out/profile"
"$CHROME" --headless=new --disable-gpu --no-first-run --remote-debugging-port="$PORT" \
	--user-data-dir="$T/out/profile" --window-size=450,800 --touch-events=enabled \
	"http://127.0.0.1:$HTTP_PORT/password-input/index.html$Q" >/dev/null 2>&1 &
BROWSER=$!
trap 'kill $HTTP $BROWSER 2>/dev/null; wait $BROWSER 2>/dev/null' EXIT

for i in $(seq 1 50); do
	curl -s -m 1 "http://127.0.0.1:$PORT/json/list" 2>/dev/null | grep -q password-input/index.html && break
	sleep 0.2
done
sleep 1
node "$T/password-input.js" "http://127.0.0.1:$PORT"
