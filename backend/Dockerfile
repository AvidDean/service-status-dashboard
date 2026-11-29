# Node 24 LTS avoids the end-of-life Node 20 runtime used by the original Dockerfile.
FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
USER node
COPY --chown=node:node --from=build /app/node_modules ./node_modules
COPY --chown=node:node package*.json ./
COPY --chown=node:node . .
EXPOSE 5000
CMD ["npm", "start"]
