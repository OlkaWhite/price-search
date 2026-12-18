FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY index.mjs parse.mjs validation.mjs database.mjs ./
USER node
CMD ["node", "index.mjs"]
