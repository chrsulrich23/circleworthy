FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
ENV PORT=8787
RUN mkdir -p /var/data
ENV DATABASE_PATH=/tmp/reliakin.sqlite
EXPOSE 8787
CMD ["npm", "start"]
