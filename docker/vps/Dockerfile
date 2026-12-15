# Imágenes autocontenidas de Pulso Taller para despliegue en VPS desde GHCR:
#   - app:       nginx sirviendo el frontend compilado y cabeceras CSP
#   - funciones: Node + Convex CLI + scripts para desplegar esquema y funciones
#   - relevo:    puente HTTP -> SMTP con scripts incluidos dentro de la imagen

# --- 1. Base compartida ------------------------------------------------------
FROM node:22-alpine AS base
RUN apk upgrade --no-cache
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# --- 2. Compilar frontend ----------------------------------------------------
FROM base AS build
ARG VITE_CONVEX_URL
ENV VITE_CONVEX_URL=$VITE_CONVEX_URL
ARG VITE_TURNSTILE_SITE_KEY=""
ENV VITE_TURNSTILE_SITE_KEY=$VITE_TURNSTILE_SITE_KEY
RUN npm run build

# --- 3. Target funciones -----------------------------------------------------
FROM base AS funciones
COPY docker/synology/funciones.sh /usr/local/bin/funciones
COPY docker/synology/funciones-lib.sh /usr/local/bin/funciones-lib.sh
RUN sed -i 's/\r$//' /usr/local/bin/funciones /usr/local/bin/funciones-lib.sh \
  && chmod +x /usr/local/bin/funciones
CMD ["/usr/local/bin/funciones"]

# --- 4. Target relevo SMTP (autocontenido) -----------------------------------
FROM node:22-alpine AS relevo
RUN apk upgrade --no-cache
WORKDIR /app
COPY scripts/mail-relay.mjs scripts/mail-relay-lib.mjs scripts/mail-relay-sandbox.mjs ./
EXPOSE 8788
CMD ["node", "/app/mail-relay.mjs"]

# --- 5. Target app (por defecto) ---------------------------------------------
FROM nginx:stable-alpine AS app
RUN apk upgrade --no-cache
COPY docker/synology/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/synology/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
RUN sed -i "s|__PULSO_API_CONNECT_SRC__|$(cat /usr/share/nginx/html/pulso-csp.txt)|g; s|__PULSO_API_IMG_SRC__|$(cat /usr/share/nginx/html/pulso-img-csp.txt)|g" \
      /etc/nginx/snippets/security-headers.conf \
  && rm -f /usr/share/nginx/html/pulso-csp.txt /usr/share/nginx/html/pulso-img-csp.txt
