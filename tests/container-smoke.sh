#!/bin/sh
# Работа с отдельным проверочным контейнером и отдельным именованным томом.
# Запуск из корня проекта: NAVIGATOR_CONTAINER_PORT=8088 sh tests/container-smoke.sh
# В конфиге Docker CLI должен быть настроен Docker Desktop/Engine и плагин init.
# При необходимости задать нативный Docker не через контекст: DOCKER_HOST=unix:///... .
set -eu
port=${NAVIGATOR_CONTAINER_PORT:-8088}
tag=navigator-dnya:local
name=navigator-dnya-smoke-$$
base="http://127.0.0.1:${port}"
json_dir=$(mktemp -d /tmp/navigator-container-smoke.XXXXXX)
first=$(mktemp /tmp/navigator-container-before.XXXXXX)
after=$(mktemp /tmp/navigator-container-after.XXXXXX)
docker() { command docker ${DOCKER_HOST:+--host "$DOCKER_HOST"} "$@"; }
cleanup() {
    docker rm -f "$name" >/dev/null 2>&1 || true
    docker volume rm "${name}-data" >/dev/null 2>&1 || true
    rm -r "$json_dir" "$first" "$after"
}
trap cleanup EXIT INT TERM
[ "${NAVIGATOR_SKIP_BUILD:-0}" = 1 ] || docker build -t "$tag" .
docker volume create "${name}-data" >/dev/null
docker run -d --name "$name" --init -p "127.0.0.1:${port}:8000" -v "${name}-data:/var/lib/navigator" "$tag" >/dev/null
ready=0
for attempt in $(seq 1 40); do
    if curl -fsS --max-time 2 "$base/api/health" >/dev/null 2>&1; then ready=1; break; fi
    sleep 0.5
done
if [ "$ready" != 1 ]; then docker logs "$name" || true; exit 1; fi
curl -fsS "$base/api/health" >/dev/null
curl -fsS "$base/" | grep -q 'id="root"'
curl -fsS -X PUT -H 'Content-Type: application/json' --data '{"birth_date":"1978-11-12","interests":[]}' "$base/api/profile?date=2026-12-16" >/dev/null
curl -fsS "$base/api/leisure/reading?date=2026-12-16" > "$first"
python3 - "$first" <<'PY'
import json, sys
p = json.load(open(sys.argv[1]))["prediction"]
assert p["zodiac"] == "Скорпион", p
assert "Для знака Скорпион" in p["zodiac_text"]
print("Гороскоп:", p["zodiac"], p["title"])
PY
curl -fsS -X POST -H 'Content-Type: application/json' --data '{"name":"Smoke-проверка контейнера","selected_date":"2026-12-16"}' "$base/api/habits" > "$first"
curl -fsS -X PUT -H 'Content-Type: application/json' --data '{"selected_date":"2026-12-16"}' "$base/api/habits/1/mark" >/dev/null
user=$(docker inspect -f '{{.Config.User}}' "$tag")
[ "$user" = '10001:10001' ] || { printf 'Ожидался непривилегированный пользователь\n' >&2; exit 1; }
docker restart "$name" >/dev/null
ready=0
for attempt in $(seq 1 30); do
    if curl -fsS --max-time 2 "$base/api/health" >/dev/null 2>&1; then ready=1; break; fi
    sleep 0.5
done
[ "$ready" = 1 ]
curl -fsS "$base/api/habits?date=2026-12-16" > "$after"
python3 - "$after" <<'PY'
import json, sys
value = json.load(open(sys.argv[1]))["items"]
assert len(value) == 1 and value[0]["done"] and value[0]["name"] == "Smoke-проверка контейнера", value
print("Привычка сохранена после перезапуска")
PY
printf 'Контейнерный тест пройден: пользователь %s, порт %s, данные в томе %s-data.\n' "$user" "$port" "$name"
