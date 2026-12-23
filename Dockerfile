FROM node:26-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1
RUN DATABASE_URL=postgresql://localhost/build npm run db:generate && npm run build
ENV NODE_ENV=production
RUN mkdir -p apps/web/.next/cache && chown -R node:node apps/web/.next/cache
USER node

FROM build AS migrate
CMD ["npm","run","db:migrate"]

FROM build AS web
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)).then(r=>process.exit(+!r.ok))"
CMD ["node","node_modules/next/dist/bin/next","start","apps/web"]

FROM build AS worker
CMD ["node","apps/api/dist/worker.js"]

FROM build AS api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(+!r.ok))"
CMD ["node","apps/api/dist/server.js"]
