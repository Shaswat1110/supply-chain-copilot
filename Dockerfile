FROM node:22-slim AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build -- --outDir /static --emptyOutDir

FROM python:3.11-slim
WORKDIR /app
COPY pyproject.toml ./
COPY src ./src
COPY --from=web /static ./src/copilot/static
RUN pip install --no-cache-dir .
# The cleaned demo database ships with the image. Set COPILOT_DB to use another one.
COPY deploy/olist.duckdb ./data/olist.duckdb
COPY deploy/demo_users.json ./demo_users.json
ENV COPILOT_DEMO_USERS=/app/demo_users.json
# Set COPILOT_SECRET, COPILOT_ADMIN_USER, COPILOT_ADMIN_PASSWORD and the LLM_* variables at run time.
# Hosts such as Render pass the port in PORT.
ENV PORT=8000
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/health' % os.environ['PORT'])"
CMD ["sh", "-c", "uvicorn copilot.api:app --host 0.0.0.0 --port $PORT"]
