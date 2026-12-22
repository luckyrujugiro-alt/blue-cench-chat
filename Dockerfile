FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production DATA_DIR=/data HTTPS=0 TRUST_PROXY=1 LAN_BEACON=0
VOLUME /data
EXPOSE 3000
CMD ["node", "server/index.js"]
