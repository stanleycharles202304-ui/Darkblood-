# Xeroyo server image (API + the web app).
# Build from the xeroyo-ai folder so the web app is included:
#   cd xeroyo-ai && docker build -f server/Dockerfile -t xeroyo-server .
#   docker run -p 8787:8787 -v xeroyo-data:/data --env-file server/.env xeroyo-server
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8787 \
    DATA_DIR=/data \
    APP_DIR=/srv/app

WORKDIR /srv/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server/ ./
COPY app/ /srv/app/

RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME /data
EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

CMD ["node", "index.js"]
