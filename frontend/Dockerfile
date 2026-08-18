# Development image: runs the Vite dev server with HMR against a bind mount.
# Production would build static assets and serve them from nginx or a CDN
# instead — see the README.
FROM node:22-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev"]
