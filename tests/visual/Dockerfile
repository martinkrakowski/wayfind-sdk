# The only place goldens are generated or compared. The tag must match the exact @playwright/test
# version in package.json (1.65.2): the image carries the matching browser build, and software GL
# (SwiftShader) makes rasterisation identical on every host.
FROM mcr.microsoft.com/playwright:v1.65.2-noble

ENV WAYFIND_VISUAL_DOCKER=1 \
    CI=1 \
    npm_config_update_notifier=false

WORKDIR /work

# The repository is bind-mounted at /work and node_modules lives in a named volume, so the container
# installs Linux binaries without touching the host's. scripts/visual-docker.sh sets this up.
# The Playwright image ships an unprivileged user; the mounted repository is writable by it on Linux hosts.
USER pwuser

ENTRYPOINT ["bash", "-c", "npm ci --ignore-scripts --no-audit --no-fund && npx playwright test -c tests/visual/playwright.config.ts \"$@\"", "--"]
