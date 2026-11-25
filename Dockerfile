# Desk monorepo: flashcard UI + puzzles UI + API (+ Stockfish).
FROM node:20-bookworm-slim AS desk-web
WORKDIR /src
COPY apps/web/package.json apps/web/package-lock.json ./apps/web/
RUN npm --prefix apps/web ci
COPY apps/web ./apps/web
RUN npm --prefix apps/web run build

FROM node:20-bookworm-slim AS puzzles-web
WORKDIR /src
COPY apps/puzzles/web/package.json apps/puzzles/web/package-lock.json ./apps/puzzles/web/
COPY apps/puzzles/web/scripts/copy-stockfish.mjs ./apps/puzzles/web/scripts/copy-stockfish.mjs
RUN npm --prefix apps/puzzles/web ci
COPY apps/puzzles/web ./apps/puzzles/web
ENV VITE_BASE=/puzzles/
ENV VITE_API_URL=/puzzles-api
RUN npm --prefix apps/puzzles/web run build

FROM python:3.11-slim-bookworm
# Official Stockfish 17.1 (not Debian apt 15.1) — sse41-popcnt for broad cloud CPU support.
ARG STOCKFISH_RELEASE=sf_17.1
ARG STOCKFISH_ASSET=stockfish-ubuntu-x86-64-sse41-popcnt
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git tar \
    && curl -fsSL --retry 3 \
         "https://github.com/official-stockfish/Stockfish/releases/download/${STOCKFISH_RELEASE}/${STOCKFISH_ASSET}.tar" \
         -o /tmp/stockfish.tar \
    && mkdir -p /tmp/stockfish-extract \
    && tar -xf /tmp/stockfish.tar -C /tmp/stockfish-extract \
    && SF_BIN="$(find /tmp/stockfish-extract -type f -name "${STOCKFISH_ASSET}" | head -n 1)" \
    && test -n "$SF_BIN" \
    && install -m 755 "$SF_BIN" /usr/local/bin/stockfish \
    && printf 'quit\n' | /usr/local/bin/stockfish >/dev/null \
    && rm -rf /tmp/stockfish.tar /tmp/stockfish-extract /var/lib/apt/lists/*
WORKDIR /app
COPY apps/api/requirements.txt apps/api/requirements.txt
RUN pip install --no-cache-dir -r apps/api/requirements.txt
COPY apps/api apps/api
COPY apps/puzzles/backend apps/puzzles/backend
COPY apps/puzzles/data/seed apps/puzzles/data/seed
COPY --from=desk-web /src/apps/web/dist apps/web/dist
COPY --from=puzzles-web /src/apps/puzzles/web/dist apps/puzzles/web/dist
RUN git clone --depth 1 https://github.com/ornicar/lichess-puzzler.git reference/lichess-puzzler
ENV STOCKFISH_PATH=/usr/local/bin/stockfish
ENV PORT=10000
ENV SEED_DIR=/app/apps/puzzles/data/seed
ENV SEED_PATH=/app/apps/puzzles/data/seed/puzzles.json
EXPOSE 10000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --app-dir apps/api"]
