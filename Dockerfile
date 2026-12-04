FROM node:20-alpine AS client
WORKDIR /app/client
COPY client/package*.json ./
RUN npm i
COPY client ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app/server
COPY server/package*.json ./
RUN npm i --omit=dev
COPY server ./
COPY --from=client /app/client/dist /app/client/dist
ENV NODE_ENV=production UPLOAD_DIR=/data/uploads CLIENT_DIST=/app/client/dist
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://localhost:5000/api/v1/health || exit 1
CMD ["node", "src/index.js"]
