# syntax=docker/dockerfile:1
# Сборки выполняются на вашей машине. Версии пакетов фиксируются в lock-файлах.
FROM node:22-bookworm-slim AS frontend
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY vite.config.ts tsconfig.json ./
COPY frontend ./frontend
RUN npm run build

FROM python:3.12-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    NAVIGATOR_HOST=0.0.0.0 \
    NAVIGATOR_PORT=8000 \
    NAVIGATOR_DB=/var/lib/navigator/navigator.sqlite3
WORKDIR /app
COPY pyproject.toml ./
COPY requirements-dev.txt ./
# Без -e: Docker COPY уже не кладёт установочный wheel вне слоя /app.
RUN python -m pip install --constraint requirements-dev.txt --no-compile fastapi uvicorn httpx \
 && python -m pip install --no-deps --no-compile . \
 && python -c "import fastapi, uvicorn, httpx"
COPY --from=frontend /src/frontend/dist ./frontend/dist
COPY --chown=10001:10001 backend ./backend
# Необязательные библиотеки для пересборки таблиц и npm/dev-зависимости в образ не входят.
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin navigator \
 && mkdir -p /var/lib/navigator \
 && chown 10001:10001 /var/lib/navigator \
 && chmod -R u=rwX,go=rX /app
USER 10001:10001
VOLUME ["/var/lib/navigator"]
EXPOSE 8000
STOPSIGNAL SIGTERM
CMD ["python", "-m", "backend"]
