#!/usr/bin/env bash
# Checks a built image the way the host will use it, by running it.
#
#   scripts/check-image.sh <image>
#
# Everything it gives the image is made up here and thrown away: a key and a password
# generated for the run, a configuration of invented banks and people, and an export of one
# invented row.
set -euo pipefail

if [ "$#" -ne 1 ]; then
    echo "usage: scripts/check-image.sh <image>" >&2
    exit 2
fi
IMAGE=$1

# Under the checkout and not the system's temporary directory, which Docker on a Mac
# cannot mount. Found from this script's own path, so it works from any directory.
# Ignored by git, and removed on exit.
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
WORK=$(mktemp -d "$ROOT/.image-check.XXXXXX")
CONTAINER=""
cleanup() {
    [ -z "$CONTAINER" ] || docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    rm -rf "$WORK"
}
trap cleanup EXIT

fail() {
    echo "FAIL: $1" >&2
    exit 1
}
ok() { echo "ok   $1"; }
# Never pulls, so a mistyped name fails instead of running a stranger's image, and has no
# network, which shows that what it runs needs none.
run() { docker run --rm --pull=never --network none "$@"; }

# 1. With no command, the usage line, and a failure: a job that typed it wrong must alert.
if out=$(run "$IMAGE" money 2>&1); then fail "money with no command exited 0"; fi
grep -q '^usage: auth <bank>' <<<"$out" || fail "money with no command did not print the usage line"
grep -qx 'usage: serve | hash-password | rotate-session-secret' <<<"$out" \
    || fail "money with no command did not print the server's usage line"
ok "money with no command prints the usage line and fails"

# 2. Without configuration, every command refuses to start, and says what is missing.
if out=$(run "$IMAGE" money status 2>&1); then fail "money status without configuration exited 0"; fi
grep -qx 'CONFIG_PATH is not set' <<<"$out" || fail "money status did not name the missing CONFIG_PATH"
ok "money status without configuration names what is missing"

# 3. The image runs as uid 1000, the one uid the host's owner-only mounts can be read by,
#    and the directories volumes are mounted over belong to that user.
uid=$(run "$IMAGE" id -u) || fail "the image's uid could not be read"
[ "$uid" = 1000 ] || fail "the image runs as uid $uid, not 1000"
ok "the image runs as uid 1000"
run "$IMAGE" sh -c '
    for dir in /data /state /app-data; do
        [ "$(stat -c %U "$dir")" = "$(id -un)" ] && [ -w "$dir" ] || exit 1
    done' || fail "/data, /state and /app-data are not owned and writable by the image's user"
ok "/data, /state and /app-data are owned and writable by the image's user"
[ "$(run "$IMAGE" stat -c %a /app-data)" = 700 ] || fail "/app-data is not mode 700"
ok "/app-data is mode 700"
[ "$(run "$IMAGE" ls -A /app/client | tr "\n" " ")" = "Hanken-Grotesk-OFL.txt assets index.html " ] \
    || fail "/app/client holds more or less than the built client"
ok "/app/client holds the built client and nothing else"
writable=$(run "$IMAGE" find /app/client -writable) \
    || fail "/app/client could not be searched for what the image's user can write"
[ -z "$writable" ] || fail "something in /app/client is writable by the image's user: $writable"
ok "nothing in /app/client is writable by the image's user"

# 4. The application directory holds the source and the workspace links, and nothing else.
listing=$(run "$IMAGE" sh -c 'ls -A /app | tr "\n" " "; echo; ls -A /app/node_modules | tr "\n" " "') \
    || fail "/app could not be listed"
[ "$(sed -n 1p <<<"$listing")" = "client node_modules package-lock.json package.json server shared sync " ] \
    || fail "/app holds more or less than the source: $(sed -n 1p <<<"$listing")"
[ "$(sed -n 2p <<<"$listing")" = ".package-lock.json @money " ] \
    || fail "node_modules holds more than the workspace links: $(sed -n 2p <<<"$listing")"
[ "$(run "$IMAGE" ls -A /app/node_modules/@money | tr "\n" " ")" = "server shared sync " ] \
    || fail "node_modules/@money holds more or less than server, shared and sync"
ok "/app holds the source and the workspace links only"

# 5. No test, test helper, fixture, environment file or nested node_modules reached the
#    image. Only /app/node_modules is pruned, and step 4 checks it.
found=$(run "$IMAGE" find /app -path /app/node_modules -prune -o \
    \( -name '*.test.ts' -o -name testing -o -name fixtures -o -name docs -o -name tmp \
    -o -name node_modules -o -name '.env*' -o -name '*.tsx' \) -print) \
    || fail "the image could not be searched for what it must not hold"
[ -z "$found" ] || fail "the image holds what it must not: $found"
ok "no tests, fixtures, docs, environment files, .tsx files or nested node_modules"

# 6. An import check, through the configuration and the store: the one run that crosses
#    every workspace inside the image. The mounted directory is readable by any user,
#    because the image does not run as the user that created it.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$WORK/key.pem" 2>/dev/null
mkdir "$WORK/import"
cat >"$WORK/import/config.json" <<'JSON'
{
  "banks": { "bnka": { "aspsp": { "name": "Example Bank", "country": "NL" }, "consents": ["alex"] } },
  "accounts": { "bnka-current": { "bank": "bnka", "iban": "NL00BNKA0000000001", "consent": "alex" } },
  "imports": {
    "example-export": {
      "delimiter": ";",
      "encoding": "utf-8",
      "account": { "column": "Account" },
      "id": { "column": "Sequence" },
      "date": { "column": "Booked", "format": "YYYY-MM-DD" },
      "amount": { "column": "Amount", "decimal": "," },
      "currency": { "column": "Currency" }
    }
  }
}
JSON
printf 'Account;Sequence;Booked;Amount;Currency\r\nNL00BNKA0000000001;1;2025-01-02;-12,34;EUR\r\n' \
    >"$WORK/import/export.csv"
chmod 755 "$WORK/import"
chmod 644 "$WORK/import/config.json" "$WORK/import/export.csv"
out=$(run \
    -e EB_APP_ID=00000000-0000-4000-8000-00000000aaaa \
    -e "EB_PRIVATE_KEY=$(base64 <"$WORK/key.pem" | tr -d '\n')" \
    -e EB_REDIRECT_URL=https://localhost/auth-callback \
    -e CONFIG_PATH=/import/config.json \
    -v "$WORK/import:/import:ro" \
    "$IMAGE" money import example-export /import/export.csv 2>&1) \
    || fail "an import check failed: $out"
grep -qx 'import-checked format=example-export accounts=1 rows=1 written=no' <<<"$out" \
    || fail "an import check did not print its summary: $out"
ok "an import check reads a mounted file and prints its summary"

# An explicit STATE_DIR wins over bin/money's default: the default /state exists, so the
# only way this names a missing directory is that the given value was used.
out=$(run \
    -e EB_APP_ID=00000000-0000-4000-8000-00000000aaaa \
    -e "EB_PRIVATE_KEY=$(base64 <"$WORK/key.pem" | tr -d '\n')" \
    -e EB_REDIRECT_URL=https://localhost/auth-callback \
    -e CONFIG_PATH=/import/config.json -e STATE_DIR=/elsewhere \
    -v "$WORK/import:/import:ro" \
    "$IMAGE" money status 2>&1) && fail "money status with a missing STATE_DIR exited 0"
grep -qx 'STATE_DIR does not name an existing directory' <<<"$out" \
    || fail "an explicit STATE_DIR did not reach the sync: $out"
ok "an explicit STATE_DIR reaches the sync's commands"

# 7. The server, started the way the host starts it: a session secret made first, then
#    `serve`, over a configuration and an archive mounted read-only. The container has no
#    network, so requests are made from inside it with Node's fetch. The hash is made by the
#    image's own command from a password generated for this run.
password=$(openssl rand -base64 24)
hash=$(printf '%s\n' "$password" | docker run -i --rm --pull=never --network none "$IMAGE" money hash-password) \
    || fail "money hash-password failed"
mkdir "$WORK/serve" "$WORK/serve/archive"
cat >"$WORK/serve/config.json" <<JSON
{
  "banks": { "bnka": { "aspsp": { "name": "Example Bank", "country": "NL" }, "consents": ["alex"] } },
  "accounts": { "bnka-current": { "bank": "bnka", "iban": "NL00BNKA0000000001", "consent": "alex", "owners": ["ana"] } },
  "imports": {},
  "people": { "ana": { "username": "check-user-1", "password": "$hash" } }
}
JSON
chmod 755 "$WORK/serve" "$WORK/serve/archive"
chmod 644 "$WORK/serve/config.json"
CONTAINER=$(docker run -d --pull=never --network none \
    -e CONFIG_PATH=/serve/config.json -e DATA_DIR=/serve/archive \
    -v "$WORK/serve/config.json:/serve/config.json:ro" -v "$WORK/serve/archive:/serve/archive:ro" \
    "$IMAGE" sh -c 'money rotate-session-secret && exec money serve') \
    || fail "the server's container did not start"

# Prints the status, the Set-Cookie, Content-Type and Content-Security-Policy headers, and
# then the body, which may run over several lines. A path alone is a GET; a body makes it a
# POST of JSON with the Origin the browser would send.
request='(async () => {
  const [path, body] = process.argv.slice(1);
  const base = "http://127.0.0.1:8080";
  const init = body === undefined ? {} : { method: "POST", body,
    headers: { "content-type": "application/json", origin: base } };
  const response = await fetch(base + path, init);
  console.log(response.status);
  for (const name of ["set-cookie", "content-type", "content-security-policy"]) {
    console.log(response.headers.get(name) ?? "");
  }
  console.log(await response.text());
})()'
ask() { docker exec "$CONTAINER" node -e "$request" "$@"; }
login() { ask /api/login "{\"username\":\"check-user-1\",\"password\":\"$1\"}"; }

ready=no
for _ in $(seq 20); do
    if ask /health >/dev/null 2>&1; then
        ready=yes
        break
    fi
    sleep 0.5
done
if [ "$ready" != yes ]; then
    docker logs "$CONTAINER" >&2 || true
    fail "the server did not answer /health in ten seconds"
fi
[ "$(ask /health | sed -n 1p)" = 200 ] || fail "/health is not 200"
ok "the server answers /health"

revision=$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE") \
    || fail "the image's revision label could not be read"
version=$(ask /version) || fail "/version failed"
[ "$(sed -n 1p <<<"$version")" = 200 ] || fail "/version is not 200"
grep -qF "\"$revision\"" <<<"$version" || fail "/version does not name the image's revision"
ok "/version names the revision the image was built with"

answer=$(login "$password") || fail "the login request failed"
[ "$(sed -n 1p <<<"$answer")" = 204 ] || fail "a login with the right password was not 204"
[[ "$(sed -n 2p <<<"$answer")" == __Host-session=* ]] || fail "the login set no __Host-session cookie"
ok "a login with the right password is 204 and sets a __Host-session cookie"

answer=$(login "wrong-$password") || fail "the wrong-password request failed"
[ "$(sed -n 1p <<<"$answer")" = 401 ] || fail "a login with a wrong password was not 401"
ok "a login with a wrong password is 401"

# The client: index.html and everything it names. The policy is compared with /health's, not
# written out here, so a change to the server's policy cannot leave this check stale; that
# the policy is the right one is headers.ts's own test.
root=$(ask /) || fail "/ failed"
[ "$(sed -n 1p <<<"$root")" = 200 ] || fail "/ is not 200"
[[ "$(sed -n 3p <<<"$root")" == text/html* ]] || fail "/ is not text/html"
policy=$(sed -n 4p <<<"$root")
[ -n "$policy" ] || fail "/ has no Content-Security-Policy"
[ "$policy" = "$(ask /health | sed -n 4p)" ] || fail "/ does not carry the policy /health carries"
ok "/ is 200 with the server's Content-Security-Policy"

html=$(sed -n '5,$p' <<<"$root")
if grep -Eq '<style| style=' <<<"$html"; then fail "index.html holds a <style or a style attribute"; fi
if grep -E '<script' <<<"$html" | grep -vq ' src='; then fail "index.html holds an inline script"; fi
ok "index.html holds no inline script and no inline style"

# Every src and href, found by Node's own reading of the markup: one pass over the tags.
refs=$(docker exec -i "$CONTAINER" node -e '
  let html = "";
  process.stdin.on("data", (chunk) => (html += chunk)).on("end", () => {
    for (const m of html.matchAll(/\s(?:src|href)="([^"]*)"/g)) console.log(m[1]);
  });' <<<"$html") || fail "index.html's references could not be read"
[ -n "$refs" ] || fail "index.html references nothing"
while IFS= read -r ref; do
    [[ "$ref" == /* ]] || fail "index.html references $ref, which is not a path on this origin"
    answer=$(ask "$ref" | sed -n 1,3p) || fail "$ref could not be requested"
    [ "$(sed -n 1p <<<"$answer")" = 200 ] || fail "$ref is not 200"
    case "$(sed -n 3p <<<"$answer")" in
        text/javascript* | application/javascript* | text/css* | font/woff2* | application/font-woff2* | image/*) ;;
        *) fail "$ref has the content type $(sed -n 3p <<<"$answer")" ;;
    esac
done <<<"$refs"
ok "every src and href in index.html is 200 with a script, stylesheet, font or image type"

# 8. The web container's environment holds no sync variable, and the server refuses one
#    that is put there: a bank credential, or the sync's state directory.
run "$IMAGE" sh -c 'test -z "${STATE_DIR+x}" && test -z "${DATA_DIR+x}"' \
    || fail "the image sets DATA_DIR or STATE_DIR, which the server's container would inherit"
ok "the image sets neither DATA_DIR nor STATE_DIR"
for variable in EB_PRIVATE_KEY STATE_DIR; do
    if out=$(run -e "$variable=x" "$IMAGE" money serve 2>&1); then
        fail "money serve with $variable exited 0"
    fi
    grep -q "$variable" <<<"$out" || fail "money serve did not name $variable"
    ok "money serve refuses $variable and names it"
done

echo "image checked"
