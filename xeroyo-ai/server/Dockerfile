FROM node:24-bookworm-slim
WORKDIR /srv/xeroyo
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --omit=dev && mkdir -p /data && chown node:node /data
COPY --chown=node:node server.mjs mail.mjs brand.png landscape.jpg ./
ENV HOST=0.0.0.0 PORT=8080 XEROYO_DB=/data/xeroyo.db NODE_ENV=production
USER node
VOLUME /data
EXPOSE 8080
CMD ["node","server.mjs"]
