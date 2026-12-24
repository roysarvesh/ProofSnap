# ProofSnap 2.0 — Production Container (Cloud Run / Render / Railway / Fly.io / VPS)
FROM node:22-slim

WORKDIR /app

# Install dependencies first for optimal layer caching
COPY package*.json ./
RUN npm ci

# Copy full application source + all static/image/mascot/demo artifacts
COPY . .

# Build frontend production bundle (copies public/assets/* and favicon.ico into dist/)
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["npm", "run", "start"]
