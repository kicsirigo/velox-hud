#!/usr/bin/env bash
set -euo pipefail

VERSION="${1:-v1.0.0}"

if [[ ! "${VERSION}" =~ ^[a-zA-Z0-9._-]+$ ]]; then
  echo "Error: VERSION must match ^[a-zA-Z0-9._-]+$ (got: '${VERSION}')" >&2
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_APK_DIR="${ROOT_DIR}/dist-apk"
DOCKER_IMAGE="ghcr.io/cirruslabs/android-sdk:35"

cd "${ROOT_DIR}"

echo "==> [1/5] Building web bundle and syncing Capacitor Android project..."
npm run build
npx cap sync android

if [[ ! -d "${ROOT_DIR}/android" ]]; then
  echo "Error: android/ directory not found. Run 'npx cap add android' first." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: docker is required to build Android APKs with ${DOCKER_IMAGE}." >&2
  exit 1
fi

CACHE_ROOT="${VELOX_ANDROID_CACHE_DIR:-${HOME}/.cache/velox-hud-android}"
SDK_CACHE_DIR="${CACHE_ROOT}/sdk"
GRADLE_CACHE_DIR="${CACHE_ROOT}/gradle"
mkdir -p "${SDK_CACHE_DIR}" "${GRADLE_CACHE_DIR}"

DOCKER_ARGS=(
  run --rm
  --user "$(id -u):$(id -g)"
  -v "${ROOT_DIR}:/workspace"
  -v "${SDK_CACHE_DIR}:/android-sdk"
  -v "${GRADLE_CACHE_DIR}:/gradle-cache"
  -w /workspace/android
  -e HOME=/tmp
  -e GRADLE_USER_HOME=/gradle-cache
  -e ANDROID_HOME=/android-sdk
  -e ANDROID_SDK_ROOT=/android-sdk
)

SIGNED_RELEASE=0
if [[ -n "${VELOX_KEYSTORE_PATH:-}" ]]; then
  if [[ ! -f "${VELOX_KEYSTORE_PATH}" ]]; then
    echo "Error: VELOX_KEYSTORE_PATH points to a missing file: ${VELOX_KEYSTORE_PATH}" >&2
    exit 1
  fi
  if [[ -z "${VELOX_KEYSTORE_PASSWORD:-}" || -z "${VELOX_KEY_ALIAS:-}" || -z "${VELOX_KEY_PASSWORD:-}" ]]; then
    echo "Error: VELOX_KEYSTORE_PASSWORD, VELOX_KEY_ALIAS, and VELOX_KEY_PASSWORD must be set when VELOX_KEYSTORE_PATH is set." >&2
    exit 1
  fi
  SIGNED_RELEASE=1
  DOCKER_ARGS+=(
    -v "${VELOX_KEYSTORE_PATH}:/run/secrets/velox-release.jks:ro"
    -e VELOX_KEYSTORE_PATH=/run/secrets/velox-release.jks
    -e VELOX_KEYSTORE_PASSWORD
    -e VELOX_KEY_ALIAS
    -e VELOX_KEY_PASSWORD
  )
else
  echo "Warning: VELOX_KEYSTORE_PATH is not set; release APK will be unsigned." >&2
fi

echo "==> [2/5] Compiling Debug and Release APKs inside ${DOCKER_IMAGE}..."
docker "${DOCKER_ARGS[@]}" "${DOCKER_IMAGE}" bash -lc '
  set -euo pipefail
  mkdir -p /android-sdk/licenses
  cp -rn /opt/android-sdk-linux/licenses/* /android-sdk/licenses/ 2>/dev/null || true
  chmod +x ./gradlew
  ./gradlew --no-daemon assembleDebug assembleRelease
'

echo "==> [3/5] Collecting APKs into dist-apk/..."
mkdir -p "${DIST_APK_DIR}"

DEBUG_SRC="${ROOT_DIR}/android/app/build/outputs/apk/debug/app-debug.apk"
if [[ "${SIGNED_RELEASE}" -eq 1 ]]; then
  RELEASE_SRC="${ROOT_DIR}/android/app/build/outputs/apk/release/app-release.apk"
else
  if [[ -f "${ROOT_DIR}/android/app/build/outputs/apk/release/app-release.apk" ]]; then
    RELEASE_SRC="${ROOT_DIR}/android/app/build/outputs/apk/release/app-release.apk"
  else
    RELEASE_SRC="${ROOT_DIR}/android/app/build/outputs/apk/release/app-release-unsigned.apk"
  fi
fi

if [[ ! -f "${DEBUG_SRC}" ]]; then
  echo "Error: Debug APK not found at ${DEBUG_SRC}" >&2
  exit 1
fi
if [[ ! -f "${RELEASE_SRC}" ]]; then
  echo "Error: Release APK not found at ${RELEASE_SRC}" >&2
  exit 1
fi

RELEASE_APK="velox-hud-${VERSION}-release.apk"
DEBUG_APK="velox-hud-${VERSION}-debug.apk"

cp "${RELEASE_SRC}" "${DIST_APK_DIR}/${RELEASE_APK}"
cp "${DEBUG_SRC}" "${DIST_APK_DIR}/${DEBUG_APK}"

echo "==> [4/5] Generating and verifying SHA-256 checksums..."
(
  cd "${DIST_APK_DIR}"
  sha256sum "${RELEASE_APK}" > "${RELEASE_APK}.sha256"
  sha256sum "${DEBUG_APK}" > "${DEBUG_APK}.sha256"
  cat "${RELEASE_APK}.sha256" "${DEBUG_APK}.sha256" > SHA256SUMS.txt
  sha256sum -c SHA256SUMS.txt
)

echo "==> [5/5] Verifying APK signatures with apksigner..."
verify_apks() {
  if command -v apksigner >/dev/null 2>&1; then
    apksigner verify --verbose --print-certs "${DIST_APK_DIR}/${RELEASE_APK}"
    apksigner verify --verbose --print-certs "${DIST_APK_DIR}/${DEBUG_APK}"
  else
    docker run --rm \
      --user "$(id -u):$(id -g)" \
      -v "${DIST_APK_DIR}:/dist-apk:ro" \
      -e RELEASE_APK="${RELEASE_APK}" \
      -e DEBUG_APK="${DEBUG_APK}" \
      "${DOCKER_IMAGE}" \
      bash -lc '
        set -euo pipefail
        APKSIGNER="$(find "${ANDROID_HOME}/build-tools" -maxdepth 2 -name apksigner | sort -V | tail -n 1)"
        if [[ -z "${APKSIGNER}" ]]; then
          echo "Error: apksigner not found under ${ANDROID_HOME}/build-tools" >&2
          exit 1
        fi
        echo "--- Release APK signature ---"
        "${APKSIGNER}" verify --verbose --print-certs "/dist-apk/${RELEASE_APK}"
        echo "--- Debug APK signature ---"
        "${APKSIGNER}" verify --verbose --print-certs "/dist-apk/${DEBUG_APK}"
      '
  fi
}

verify_apks

echo "==> Build and verification complete:"
ls -lh "${DIST_APK_DIR}/${RELEASE_APK}" "${DIST_APK_DIR}/${DEBUG_APK}" "${DIST_APK_DIR}/${RELEASE_APK}.sha256" "${DIST_APK_DIR}/${DEBUG_APK}.sha256" "${DIST_APK_DIR}/SHA256SUMS.txt"
