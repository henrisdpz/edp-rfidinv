FROM node:22-slim AS ui
WORKDIR /srv/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
COPY apps/web/ ../apps/web/
RUN npm run build

FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY apps apps
COPY db db
COPY --from=ui /srv/frontend/dist frontend/dist
RUN mkdir /srv/backups && chown 10001 /srv/backups && chmod 700 /srv/backups
USER 10001
CMD ["python","-m","uvicorn","apps.api.main:app","--host","0.0.0.0","--port","8000"]
