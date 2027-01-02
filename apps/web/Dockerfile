# syntax=docker/dockerfile:1
FROM node:26.13.1-bookworm-slim AS build
WORKDIR /repo
RUN npm i -g pnpm@12.23.0
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc tsconfig.base.json turbo.json ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/site ./apps/site
# Next.js bakes rewrite destinations in at build time.
ARG S360_API_URL=http://api:4000
# The pages of the website carry its public address. Without one they tell search engines to stay away.
ARG SITE_URL=
ARG APP_URL=
ENV S360_API_URL=$S360_API_URL SITE_URL=$SITE_URL APP_URL=$APP_URL
RUN pnpm install --frozen-lockfile --filter @s360/web... --filter @s360/site... && pnpm --filter @s360/web... --filter @s360/site... build

FROM node:26.13.1-bookworm-slim
ARG S360_VERSION=dev
ENV S360_VERSION=$S360_VERSION
ARG S360_API_URL=http://api:4000
ARG SITE_URL=
ARG APP_URL=
ENV S360_API_URL=$S360_API_URL SITE_URL=$SITE_URL APP_URL=$APP_URL
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
# The website is a server of its own beside the app, reached only through it. It writes: it makes a page again when its
# settings changed.
COPY --chown=node --from=build /repo/apps/site/.next/standalone /site
COPY --from=build /repo/apps/site/.next/static /site/apps/site/.next/static
COPY --from=build /repo/apps/site/public /site/apps/site/public
COPY apps/web/start.mjs ./start.mjs
USER node
EXPOSE 3000
CMD ["node", "start.mjs"]
