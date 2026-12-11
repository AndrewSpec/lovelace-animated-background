FROM python:3.12-alpine

RUN apk add --no-cache bash curl tar

WORKDIR /app
COPY run.sh server.py /app/
COPY assets /app/assets
RUN chmod +x /app/run.sh /app/assets/haos/install.sh /app/assets/haos/update_videos.sh

EXPOSE 8099
CMD ["/app/run.sh"]
