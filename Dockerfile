FROM node:24-bookworm-slim AS frontend
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/index.html ./
COPY client/src ./src
COPY client/public ./public
RUN npm run build -- --mode cloud --outDir dist-cloud

FROM node:24-bookworm-slim
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/app.js server/cloud.js ./
COPY server/config ./config
COPY server/controllers ./controllers
COPY server/middleware ./middleware
COPY server/models ./models
COPY server/routes ./routes
COPY server/services ./services
COPY --from=frontend /app/client/dist-cloud /app/client/dist-cloud
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "cloud.js"]
