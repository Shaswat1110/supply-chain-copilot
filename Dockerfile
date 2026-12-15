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
# The database and users live in /app/data: mount a volume there.
# Set COPILOT_SECRET, COPILOT_ADMIN_USER, COPILOT_ADMIN_PASSWORD and the LLM_* variables at run time.
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["uvicorn", "copilot.api:app", "--host", "0.0.0.0", "--port", "8000"]
