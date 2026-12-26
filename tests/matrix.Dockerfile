FROM mcr.microsoft.com/playwright:v1.66.1-noble
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tests/matrix.mjs tests/
CMD ["node", "--test", "tests/matrix.mjs"]
