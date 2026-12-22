FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 APP_ENV=production FLASK_APP=run.py
WORKDIR /srv
COPY requirements.txt requirements-prod.txt ./
RUN pip install --no-cache-dir -r requirements-prod.txt
COPY . .
RUN useradd --system --uid 10001 appuser && chown -R appuser /srv
USER appuser
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=5s --retries=5 CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:5000/api/v1/health', timeout=3)"
# Apply migrations, then serve. DATABASE_URL and SECRET_KEY must be provided as environment variables.
CMD ["sh", "-c", "flask db upgrade && flask sync-roles && exec gunicorn --bind 0.0.0.0:5000 --workers 3 --access-logfile - 'run:app'"]
