#!/bin/sh
set -eu
umask 077
# UID 70 is postgres in postgres:17-alpine.
chown 70:70 /archives
chmod 700 /archives
if [ ! -e /tls/server.key ] && [ ! -e /tls/server.crt ]; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj '/CN=localhost' \
        -addext 'subjectAltName=DNS:localhost,DNS:web,IP:127.0.0.1' \
        -keyout /tls/server.key -out /tls/server.crt 2>/dev/null
fi
openssl x509 -in /tls/server.crt -noout -checkend 0
cp /tls/server.crt /trust/server.crt
chmod 644 /trust/server.crt
