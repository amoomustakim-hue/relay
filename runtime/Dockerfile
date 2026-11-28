# Build from the repository root:  docker build -f runtime/Dockerfile -t relay-runtime .
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/sdk/package.json packages/sdk/
COPY runtime/package.json runtime/
RUN pnpm install --frozen-lockfile --filter @relay-protocol/runtime...
COPY packages/sdk packages/sdk
COPY runtime runtime
RUN pnpm --filter @relay-protocol/sdk build && pnpm --filter @relay-protocol/runtime build
RUN pnpm --filter @relay-protocol/runtime deploy --prod --legacy /out

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out ./
USER node
EXPOSE 8787
CMD ["node", "dist/src/server.js"]
