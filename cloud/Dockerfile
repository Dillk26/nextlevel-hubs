# One image for both parts of the builder: the front door (the default command) and the build job (cloud/run-job.mjs).
# It has the same tools the GitHub builds use: Node, Python for levelling phone photos and turning them into JPEGs, and a
# browser with emoji, in which the builder tries each study guide before anyone sees it.
FROM node:22-bookworm-slim AS node
WORKDIR /app/sat-act
COPY sat-act/package.json sat-act/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-noto-color-emoji && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --root-user-action=ignore pillow pillow-heif numpy opencv-python-headless pypdfium2
COPY --from=node /usr/local/bin/node /usr/local/bin/node
ENV NODE_ENV=production
WORKDIR /app
COPY --from=node /app/sat-act/node_modules sat-act/node_modules
COPY sat-act sat-act
COPY scripts scripts
COPY cloud cloud
# The builders write their page next to their code, so the account that runs them owns the folder.
RUN useradd --create-home builder && chown builder /app
USER builder
CMD ["node", "cloud/server.mjs"]
