#!/bin/bash
set -x
# install and start Docker
dnf install -y docker
systemctl enable --now docker
mkdir -p /opt/api

# create the application directory and write the server.js file
mkdir -p /opt/api
cat > /opt/api/server.js <<'JS'
const express = require('express');
const cors = require('cors');
const os = require('os');

const app = express();
const allowed = (process.env.ALLOWED_ORIGIN || '').split(',').filter(Boolean);

app.use(cors({
    origin: allowed,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.get('/api/health', (req, res) => res.json({ status: 'ok', host: os.hostname() }));

app.get('/api/tasks', (req, res) => res.json([
    { id: 1, title: 'Build the VPC', done: true },
    { id: 2, title: 'Put CloudFront in front', done: false }
]));

app.listen(5000, () => console.log('api listening on 5000'));
JS

#run the nodejs api in a docker container
docker run -d --name api --restart=unless-stopped -p 5000:5000 \
 -e ALLOWED_ORIGIN=http://localhost:5000 \
 -v /opt/api:/app -w /app node:20-alpine \
 sh -c "npm init -y >/dev/null && npm install express@4 cors && node server.js"