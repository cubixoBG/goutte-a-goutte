FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY admin /srv/admin
RUN caddy validate --config /etc/caddy/Caddyfile
