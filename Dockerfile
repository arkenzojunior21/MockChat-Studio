FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation fonts-noto-core fonts-noto-color-emoji && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force && install -d -o node -g node -m 700 /data
COPY *.mjs *.js *.json *.css ./
COPY site/ site/
ENV NODE_ENV=production MOCKCHAT_HOST=0.0.0.0 PORT=4173 MOCKCHAT_CHROME_PATH=/usr/bin/chromium MOCKCHAT_DATA_DIR=/data/app MOCKCHAT_SUPPORT_DIR=/data/support
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "require('http').get('http://127.0.0.1:4173/healthz',{headers:{Host:new URL(process.env.MOCKCHAT_PUBLIC_URL).host}},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node","studio.mjs"]
