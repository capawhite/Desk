# Optional standalone puzzles image. Prefer the repo-root Dockerfile for Desk.
FROM node:20-bookworm-slim AS web
WORKDIR /src
COPY web/package.json web/package-lock.json ./web/
COPY web/scripts/copy-stockfish.mjs ./web/scripts/copy-stockfish.mjs
RUN npm --prefix web ci
COPY web ./web
ENV VITE_BASE=/puzzles/
ENV VITE_API_URL=/puzzles-api
RUN npm --prefix web run build

FROM python:3.11-slim-bookworm
RUN apt-get update \
    && apt-get install -y --no-install-recommends stockfish \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend backend
COPY data/seed data/seed
COPY --from=web /src/web/dist web/dist
ENV STOCKFISH_PATH=/usr/games/stockfish
ENV PORT=8101
ENV SEED_PATH=/app/data/seed/puzzles.json
EXPOSE 8101
CMD ["sh", "-c", "uvicorn relaxed.main:app --host 0.0.0.0 --port ${PORT:-8101} --app-dir backend"]
