FROM node:20-slim

# Install Python + pip
RUN apt-get update && apt-get install -y \
    python3 python3-pip python3-venv \
    ffmpeg libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Node deps
COPY package*.json ./
RUN npm ci

# Install Python deps
COPY ml-service/requirements.txt ./ml-service/
RUN python3 -m venv ml-service/venv && \
    ml-service/venv/bin/pip install --no-cache-dir -r ml-service/requirements.txt

# Copy source
COPY . .

# Build frontend
RUN npm run build

EXPOSE 5000

CMD ["npm", "start"]
