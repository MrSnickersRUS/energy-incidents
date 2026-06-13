FROM node:22-alpine

WORKDIR /app
RUN apk add --no-cache postgresql-client

COPY package.json ./
RUN npm install

COPY server ./server
COPY scripts ./scripts
COPY src ./src
COPY index.html vite.config.js ./
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3001

CMD ["node", "server/index.js"]
