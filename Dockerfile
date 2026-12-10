# Optional self-host image (home NAS / always-on PC).
#
# Local `npm run dev` expects yt-dlp and ffmpeg on the machine. This Dockerfile
# installs them, builds the Vite app, and runs the Node server that serves the
# UI and `/api/link`.
#
# GitHub Pages is static only and cannot run yt-dlp — use this image or
# `npm run dev` on a machine on your LAN.
#
# The platform should inject PORT; the app listens on 0.0.0.0.

FROM node:24-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN pip3 install --no-cache-dir --break-system-packages -U yt-dlp

WORKDIR /app

COPY package.json package-lock.json ./
COPY scripts/copy-model.mjs ./scripts/copy-model.mjs
RUN npm ci

COPY . .
RUN npm run build \
 && npm prune --omit=dev

ENV NODE_ENV=production
EXPOSE 8080

CMD ["npm", "start"]
