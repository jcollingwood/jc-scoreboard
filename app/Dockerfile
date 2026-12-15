# Multi-stage build (D-9): Node builds the static bundle, nginx serves it.
# The app is a zero-backend PWA, so the "server" is pure static file serving
# with an SPA fallback for hash-routed deep links.

# --- build stage ---
FROM node:24-alpine AS build
WORKDIR /app

# Install deps first for layer caching (lockfile-driven, reproducible).
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Stamped into the service worker's cache names (vite.config.ts + public/sw.js);
# CI passes the git sha so a device's cache generation maps to the exact image.
# Unset (local builds) → the plugin falls back to a build timestamp.
ARG BUILD_VERSION
# `npm run build` = tsc --noEmit + vite build → dist/
RUN npm run build

# --- serve stage ---
FROM nginx:1.27-alpine
# SPA fallback: index.html for every path nginx can't find on disk (the app
# itself hash-routes, so this covers reloads/deep links); long cache for the
# content-hashed /assets/* bundle; never cache index.html or sw.js so a new
# deploy is picked up and the service worker can update.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80