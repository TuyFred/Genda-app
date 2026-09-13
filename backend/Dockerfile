FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev
COPY app.js ./
COPY src ./src
COPY sql ./sql
COPY public ./public
RUN mkdir -p uploads
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "app.js"]
