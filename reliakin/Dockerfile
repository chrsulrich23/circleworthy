FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
ENV PORT=8787
ENV DATABASE_PATH=/var/data/reliakin.sqlite
VOLUME ["/var/data"]
EXPOSE 8787
CMD ["npm", "start"]
