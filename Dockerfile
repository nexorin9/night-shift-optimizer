# ============================================
# Night Shift Optimizer - Multi-stage Build
# ============================================

# ---- Python Backend Stage ----
FROM python:3.10-slim AS python-stage

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy Python requirements first for caching
COPY src/python/requirements.txt /app/requirements.txt

# Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy Python source code
COPY src/python/ /app/

# Create necessary directories
RUN mkdir -p /app/logs /app/data/output

# Expose port for FastAPI
EXPOSE 8000

# Environment variables for Python service
ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app

# Health check for Python API
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:8000/api/health || exit 1

# Run FastAPI server
CMD ["uvicorn", "api_server:app", "--host", "0.0.0.0", "--port", "8000"]


# ---- Node.js Frontend Stage ----
FROM node:18-alpine AS node-stage

WORKDIR /app

# Copy package files
COPY src/typescript/package.json /app/
COPY src/typescript/tsconfig.json /app/
COPY src/typescript/.eslintrc.json /app/
COPY src/typescript/.prettierrc /app/

# Install Node.js dependencies
RUN npm ci --only=production

# Copy TypeScript source
COPY src/typescript/src /app/src/
COPY src/typescript/public /app/public/

# Build TypeScript
RUN npm run build

# Expose port for Express server
EXPOSE 3000

# Environment variables for Node.js service
ENV NODE_ENV=production
ENV PORT=3000

# Health check for Node.js server
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

# Run Express server
CMD ["node", "dist/server.js"]


# ============================================
# Production Stage - Combined Docker Image
# ============================================
FROM python:3.10-slim AS production

# Install Node.js runtime (for the CLI tool)
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    gnupg \
    && curl -fsSL https://deb.nodesource.com/setup_18.x | bash - \
    && apt-get install -y nodejs \
    && rm -rf /var/lib/apt/lists/* \
    && npm install -g typescript ts-node

WORKDIR /app

# Copy Python components
COPY --from=python-stage /app /app/python
COPY src/python/requirements.txt /app/python/requirements.txt

# Install Python dependencies
RUN pip install --no-cache-dir -r /app/python/requirements.txt

# Copy Node.js components
COPY --from=node-stage /app /app/typescript
WORKDIR /app/typescript
RUN npm ci --only=production && npm run build

# Create output directories
RUN mkdir -p /app/data/output /app/logs

# Copy data files
COPY data/ /app/data/

# Environment variables
ENV PYTHONUNBUFFERED=1
ENV NODE_ENV=production
ENV PYTHON_API_URL=http://localhost:8000
ENV WEB_API_PORT=3000
ENV FASTAPI_PORT=8000

# Expose ports
EXPOSE 8000 3000

# Default command (starts both services via docker-compose)
CMD ["sh", "-c", "cd /app/python && uvicorn api_server:app --host 0.0.0.0 --port 8000 & cd /app/typescript && node dist/server.js"]