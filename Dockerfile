# ---- build ----
FROM node:lts-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json tsconfig*.json ./
RUN npm ci

COPY src ./src
COPY assets ./assets
COPY skills ./skills

RUN npx tsc -p tsconfig.build.json

# ---- runtime ----
FROM node:lts-alpine AS runner
RUN apk add --no-cache ffmpeg
WORKDIR /app

ENV NODE_ENV=production
ENV IS_DOCKER=true

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

RUN mkdir -p data && chown node:node data

USER node

COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/assets ./assets
COPY --from=builder --chown=node:node /app/skills ./skills
COPY --chown=node:node locales ./locales

CMD ["node", "dist/index.js"]
