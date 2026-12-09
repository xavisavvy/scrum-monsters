# Multi-stage build for ScrumMonsters
# Stage 1: Build
FROM node:24-alpine AS builder

WORKDIR /app

# Install dependencies first (better caching)
COPY package*.json ./
RUN npm ci --legacy-peer-deps

# Copy source and build
COPY . .
ENV NODE_OPTIONS="--max-old-space-size=1024"
RUN npm run build

# Stage 2: Production
FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Pull Alpine security fixes (openssl, busybox, musl, zlib...) that land
# between upstream node:*-alpine rebuilds, then create a non-root user.
RUN apk upgrade --no-cache && \
    addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 scrummonsters

# Copy built assets (includes dist/public from vite build)
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/package*.json ./

# Install only production dependencies — devDeps (vite, esbuild, typescript, etc.)
# are not needed at runtime and are a large source of CVEs in the image.
#
# Then remove npm/npx/corepack/yarn: nothing at runtime needs them (the deploy
# runs migrations via node_modules/.bin/drizzle-kit), and npm's own bundled deps
# (tar, undici, glob, minimatch, ip-address...) were most of the image's
# Trivy findings.
RUN npm ci --omit=dev --legacy-peer-deps && \
    npm cache clean --force && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /root/.npm \
           /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Copy drizzle config + schema + migrations for `drizzle-kit migrate` at deploy.
# The migrations/ folder (SQL + meta journal) MUST be in the image — `migrate`
# applies these files at runtime, unlike `push` which diffed live and needed none.
COPY --from=builder /app/drizzle.config.ts ./
COPY --from=builder /app/shared ./shared
COPY --from=builder /app/migrations ./migrations

# Set ownership
RUN chown -R scrummonsters:nodejs /app

USER scrummonsters

EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:5000/api/health || exit 1

CMD ["node", "dist/index.js"]
