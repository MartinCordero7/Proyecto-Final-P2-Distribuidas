FROM node:24.24.0-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY firebase/package.json firebase/package.json
RUN npm ci --workspace @securetask/backend --include-workspace-root --no-audit
COPY backend/ backend/
RUN npm run build -w backend

FROM node:24.24.0-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
COPY firebase/package.json firebase/package.json
RUN npm ci --workspace @securetask/backend --omit=dev --no-audit && npm cache clean --force
COPY --from=build /app/backend/dist backend/dist
COPY backend/migrations backend/migrations
USER node
CMD ["node", "backend/dist/src/entry.js"]
