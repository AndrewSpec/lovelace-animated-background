FROM python:3.12-alpine

RUN apk add --no-cache bash curl tar \
    && pip install --no-cache-dir websockets==15.0.1

WORKDIR /app
COPY run.sh server.py settings.py /app/
COPY assets /app/assets
COPY web /app/web
RUN chmod +x /app/run.sh /app/assets/haos/install.sh /app/assets/haos/update_videos.sh

EXPOSE 8099
CMD ["/app/run.sh"]
