# Compilazione: Node solo in questa fase, non finisce nell'immagine finale
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
RUN npm test && npm run build

# Servizio: nginx non privilegiato con i soli file statici
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-headers.conf /etc/nginx/scrigno-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
