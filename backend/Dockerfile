# Build stage
FROM node:24-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

# Production stage
FROM node:24-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Remove unnecessary package managers from runtime
RUN rm -rf /usr/local/lib/node_modules/npm \
    /usr/local/bin/npm \
    /usr/local/bin/npx \
    /opt/yarn* \
    /usr/local/bin/yarn \
    /usr/local/bin/yarnpkg

COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node . .

USER node

EXPOSE 5000

CMD ["node", "server.js"]