FROM node:22-alpine AS deps
WORKDIR /app
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY frontend/ ./
COPY tests/fixtures/ ./fixtures/
RUN npm run build

FROM deps AS browser
RUN apk add --no-cache chromium

FROM browser AS checks
COPY --from=build /app/dist/ ./dist/
COPY --from=build /app/fixtures/ ./fixtures/
COPY frontend/src/ src/
COPY frontend/build.mjs init.mjs ./
COPY tests/ tests/
COPY docs/ docs/
COPY README.md CONTRIBUTING.md compose.bench.yaml ./
COPY bench/ bench/
COPY compose.ops.yaml ./
COPY ops/ ops/

FROM nginx:alpine AS web
COPY --from=build /app/dist/ /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/conf.d/default.conf
