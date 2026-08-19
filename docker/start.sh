#!/bin/sh
set -e

# Start cloudflared tunnel in background if credentials are provided
if [ "$DISABLE_CLOUDFLARE" != "true" ] && [ -f "/app/.cloudflared/credentials.json" ]; then
  echo "Starting Cloudflare tunnel..."
  (
    while true; do
      echo "$(date): Starting cloudflared tunnel"
      cloudflared tunnel --config /app/cloudflared.yml run
      EXIT_CODE=$?
      echo "$(date): cloudflared exited with code $EXIT_CODE, restarting in 5 seconds..."
      sleep 5
    done
  ) &
  echo "Cloudflare tunnel monitor started"
else
  echo "Cloudflare tunnel disabled or credentials not found"
fi

# Start Next.js application
echo "Starting Next.js application..."
exec node server.js
