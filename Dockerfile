# The image of the sync and of the app's server: their source as it is in the repository,
# and the built client, and nothing else.
# Node runs the TypeScript directly, so the server has no build; only the client is bundled.
# docs/infra.md has the reasoning.

# The first stage builds the client, with React and esbuild installed. Nothing of it ships:
# the second stage takes the built files and nothing else. It runs as root, which is fine
# for that reason.
FROM node:24.22.1-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205 AS client
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/package.json
COPY sync/package.json sync/package.json
COPY server/package.json server/package.json
COPY client/package.json client/package.json
# esbuild's binary comes from its platform package, an optional dependency the lockfile
# holds for every platform, so the install scripts are not needed. Only the manifests are
# in place yet, so an edit to the client's source does not reinstall everything.
RUN npm ci --ignore-scripts --no-audit --no-fund
# The client imports @money/shared, which esbuild bundles from its source.
COPY shared shared
COPY client client
RUN npm run build:client

# The second stage is the image itself.
FROM node:24.22.1-slim@sha256:55fb5f5a527ea2c5c4a95f963e48ef90aa38c7b346054fdc8ee9957a2b55d205

WORKDIR /app
COPY package.json package-lock.json ./
COPY shared shared
COPY sync sync
COPY server server
# Creates node_modules/@money, the links Node resolves the workspaces by. Nothing
# third-party is installed: the server has no runtime dependency, and the development tools
# are left out. The client is a workspace with runtime dependencies (React), which a plain
# --omit=dev would install, so the install names the three workspaces that run here. The
# client's source is not in this stage, only what the first one built.
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    -w shared -w sync -w server --include-workspace-root=false && npm cache clean --force

COPY bin/money /usr/local/bin/money

# A new volume takes its ownership from the directory it is first mounted over.
RUN mkdir /data /state /app-data && chown node:node /data /state /app-data \
    && chmod 700 /app-data
# The built client, owned by root and not writable by the user the image runs as.
COPY --from=client /app/client/dist /app/client
# DATA_DIR and STATE_DIR are not set here: the server refuses to start with STATE_DIR in its
# environment, and its container inherits the image's. bin/money gives them to the sync.
ENV APP_DATA_DIR=/app-data CLIENT_DIR=/app/client PORT=8080

USER node

ARG REVISION=unknown
ENV REVISION=${REVISION}
LABEL org.opencontainers.image.source="https://github.com/branneman/money" \
      org.opencontainers.image.revision="${REVISION}"

# The server listens here. The default command stays idle: the web container is started
# with `money serve`, which is the host's declaration.
EXPOSE 8080

# The container is there to be run in. Nothing in it answers a signal, and a run that is
# killed is safe, so a stop need not wait.
STOPSIGNAL SIGKILL
CMD ["sleep", "infinity"]
