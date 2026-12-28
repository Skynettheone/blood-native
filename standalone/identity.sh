app_dir="$(cd "${BLOOD_APP:-examples/tour}" && pwd -P)"
tour_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../examples/tour" && pwd -P)"
if [[ ( -e "$app_dir/plasma.json" || -L "$app_dir/plasma.json" ) && ! -f "$app_dir/plasma.json" ]]; then
  echo "Expected a regular file at $app_dir/plasma.json" >&2
  exit 2
fi
slug=""
scheme=bloodtour
ios_id=dev.bloodnative.tour.standalone
android_id=dev.bloodnative.tour
if [ -f "$app_dir/plasma.name" ]; then
  slug="$(cat "$app_dir/plasma.name")"
  if [[ ! "$slug" =~ ^[a-z][a-z0-9]{0,39}$ ]]; then
    echo "Invalid plasma.name. Use one lowercase name with optional digits, up to 40 characters." >&2
    exit 2
  fi
  scheme="plasma$slug"
  ios_id="dev.bloodnative.plasma.$slug"
  android_id="$ios_id"
elif [ "$app_dir" != "$tour_dir" ]; then
  suffix="$(printf '%s' "$app_dir" | shasum -a 256 | cut -c1-20)"
  slug="$(basename "$app_dir")"
  if [[ ! "$slug" =~ ^[a-zA-Z][a-zA-Z0-9_-]{0,39}$ ]]; then slug="Plasma"; fi
  scheme="plasmalocal-$suffix"
  ios_id="dev.bloodnative.local.app$suffix"
  android_id="$ios_id"
fi
if [ -n "${PLASMA_TRACE_PATH:-}" ]; then
  slug=Recorder
  suffix="$(printf '%s' "$BLOOD_APP" | cksum | awk '{print $1}')"
  scheme="plasmarecorder$suffix"
  ios_id="dev.bloodnative.recorder.debug$suffix"
  android_id="$ios_id"
fi
