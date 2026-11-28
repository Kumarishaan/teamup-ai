# TeamUp AI — single-service production image (API + built React SPA).
# Build:  docker build -t teamup-ai .
# Run:    docker run -p 8080:8080 --env-file .env.production teamup-ai
# The same HTTPS URL then serves the web app and the API used by the Android app.

# ── Stage 1: build the React web layer ──────────────────────────────────
FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Same-origin API by default; only public VITE_* values belong here.
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

# ── Stage 2: API runtime ────────────────────────────────────────────────
FROM node:22-alpine
ENV NODE_ENV=production \
    SERVE_FRONTEND=true \
    PORT=8080
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY backend/src ./src
COPY backend/scripts/seed.js ./scripts/seed.js
COPY --from=web /app/frontend/dist /app/frontend/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/api/v1/health || exit 1
CMD ["node", "src/server.js"]
