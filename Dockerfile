# Compilazione e test: Node con gli strumenti di sviluppo solo in questa fase
# la build produce solo file statici: si fa sulla piattaforma del runner anche per le immagini ARM
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm test && npm run build

# Servizio: server Node senza dipendenze (solo moduli standard), utente non privilegiato
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server/server.mjs ./server.mjs
ENV NODE_ENV=production STATIC_DIR=/app/dist VAULT_DIR=/srv/vault PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
