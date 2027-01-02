# syntax=docker/dockerfile:1
FROM node:26.13.1-bookworm-slim AS build
WORKDIR /repo
RUN npm i -g pnpm@12.23.0
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc tsconfig.base.json turbo.json ./
COPY packages ./packages
COPY apps/site ./apps/site
# Next.js bakes the destination of the contact form in at build time, and the pages carry the public address.
ARG S360_API_URL=http://api:4000
ARG SITE_URL=
ARG APP_URL=
ENV S360_API_URL=$S360_API_URL SITE_URL=$SITE_URL APP_URL=$APP_URL
RUN pnpm install --frozen-lockfile --filter @s360/site... && pnpm --filter @s360/site... build

FROM node:26.13.1-bookworm-slim
ARG S360_VERSION=dev
ARG S360_API_URL=http://api:4000
ARG SITE_URL=
ARG APP_URL=
ENV S360_VERSION=$S360_VERSION S360_API_URL=$S360_API_URL SITE_URL=$SITE_URL APP_URL=$APP_URL
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3100
WORKDIR /app
# The server writes here: it makes a page again when its settings changed.
COPY --chown=node --from=build /repo/apps/site/.next/standalone ./
COPY --from=build /repo/apps/site/.next/static ./apps/site/.next/static
COPY --from=build /repo/apps/site/public ./apps/site/public
USER node
EXPOSE 3100
CMD ["node", "apps/site/server.js"]
