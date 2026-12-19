FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV ASTRO_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY astro.config.mjs tsconfig.json ./
COPY scripts/ scripts/
COPY src/ src/
COPY public/ public/
ARG LUMEN_ORIGIN
ARG LUMEN_PAPER_ONLY=false
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY package.json LICENSE ./
COPY scripts/backup.mjs scripts/schedule.mjs scripts/snapshot.mjs scripts/theme-package.mjs scripts/theme-manifest.mjs scripts/theme-styles.mjs ./scripts/
RUN mkdir -p data/uploads backups && chown -R node:node data backups && chmod 700 data backups
USER node
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4321/rss.xml').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "--import", "./scripts/schedule.mjs", "./dist/server/entry.mjs"]
