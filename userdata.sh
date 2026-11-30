#!/bin/bash
set -Eeuo pipefail

# ==================================================
# SERVICE STATUS DASHBOARD - BACKEND BOOTSTRAP
# ==================================================

exec > >(tee -a /var/log/ssd-deployment.log) 2>&1

trap 'echo "[ERROR] Bootstrap failed at line $LINENO"' ERR

export DEBIAN_FRONTEND=noninteractive
export AWS_DEFAULT_REGION=us-east-1
export AWS_PAGER=""
export AWS_RETRY_MODE=standard
export AWS_MAX_ATTEMPTS=5
export GIT_TERMINAL_PROMPT=0

APP_DIR="/opt/ssd"
REPO_URL="https://github.com/AvidDean/service-status-dashboard.git"
IMAGE_NAME="ssd-backend:latest"

echo "=========================================="
echo "SERVICE STATUS DASHBOARD BOOTSTRAP"
echo "Started: $(date -Is)"
echo "=========================================="

# Retry network-dependent operations
retry() {
    local attempt=1

    until "$@"; do
        if [ "$attempt" -ge 5 ]; then
            echo "[ERROR] Maximum retries reached" >&2
            return 1
        fi

        echo "[WARN] Attempt $attempt failed. Retrying..." >&2

        attempt=$((attempt + 1))
        sleep 10
    done
}

# ==================================================
# 1. CONFIGURE PACKAGE REPOSITORIES
# ==================================================

echo "[1/8] Configuring APT"

echo 'Acquire::ForceIPv4 "true";' \
    > /etc/apt/apt.conf.d/99force-ipv4

if [ -f /etc/apt/sources.list.d/ubuntu.sources ]; then
    sed -i 's|http://|https://|g' \
        /etc/apt/sources.list.d/ubuntu.sources

    sed -i \
        's|us-east-1.ec2.archive.ubuntu.com|archive.ubuntu.com|g' \
        /etc/apt/sources.list.d/ubuntu.sources
fi

if [ -f /etc/apt/sources.list ]; then
    sed -i 's|http://|https://|g' \
        /etc/apt/sources.list
fi

# ==================================================
# 2. INSTALL SYSTEM DEPENDENCIES
# ==================================================

echo "[2/8] Installing dependencies"

retry apt-get update \
    -o Acquire::Retries=3 \
    -o APT::Update::Error-Mode=any

retry apt-get install -y \
    docker.io \
    git \
    curl \
    unzip \
    ca-certificates \
    dnsutils

systemctl enable --now docker

retry docker info >/dev/null

echo "[OK] Docker is running"

# ==================================================
# 3. CONFIGURE SSM AGENT
# ==================================================

echo "[3/8] Configuring SSM Agent"

if systemctl cat \
    snap.amazon-ssm-agent.amazon-ssm-agent.service \
    >/dev/null 2>&1; then

    systemctl enable --now \
        snap.amazon-ssm-agent.amazon-ssm-agent.service

elif systemctl cat amazon-ssm-agent.service \
    >/dev/null 2>&1; then

    systemctl enable --now amazon-ssm-agent.service

else

    SSM_PACKAGE=$(mktemp --suffix=.deb)

    retry curl -fsSL \
        https://s3.us-east-1.amazonaws.com/amazon-ssm-us-east-1/latest/debian_amd64/amazon-ssm-agent.deb \
        -o "$SSM_PACKAGE"

    dpkg -i "$SSM_PACKAGE"

    rm -f "$SSM_PACKAGE"

    systemctl enable --now amazon-ssm-agent.service

fi

echo "[OK] SSM Agent service configured"

# ==================================================
# 4. INSTALL AWS CLI V2
# ==================================================

echo "[4/8] Configuring AWS CLI"

if ! command -v aws >/dev/null 2>&1; then

    WORKDIR=$(mktemp -d)

    retry curl -fsSL \
        --connect-timeout 15 \
        --max-time 300 \
        https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip \
        -o "$WORKDIR/awscliv2.zip"

    unzip -q "$WORKDIR/awscliv2.zip" -d "$WORKDIR"

    "$WORKDIR/aws/install"

    rm -rf "$WORKDIR"

fi

aws --version

retry aws sts get-caller-identity

# ==================================================
# 5. DOWNLOAD BACKEND SOURCE
# ==================================================

echo "[5/8] Downloading backend source"

if [ -d "$APP_DIR/.git" ]; then

    git -C "$APP_DIR" sparse-checkout init --cone

    git -C "$APP_DIR" sparse-checkout set backend

    retry git -C "$APP_DIR" pull --ff-only origin main

else

    retry git clone \
        --depth 1 \
        --filter=blob:none \
        --sparse \
        --branch main \
        "$REPO_URL" "$APP_DIR"

    git -C "$APP_DIR" sparse-checkout set backend

fi

test -f "$APP_DIR/backend/Dockerfile"
test -f "$APP_DIR/backend/package.json"

echo "[OK] Backend source downloaded"

git -C "$APP_DIR" rev-parse --short HEAD

# ==================================================
# 6. BUILD BACKEND IMAGE
# ==================================================

echo "[6/8] Building backend image"

retry docker build \
    -t "$IMAGE_NAME" \
    "$APP_DIR/backend"

echo "[OK] Backend image built"

# ==================================================
# 7. CREATE PERSISTENT STARTUP SCRIPT
# ==================================================

echo "[7/8] Creating automatic startup script"

cat > /usr/local/sbin/ssd-startup.sh <<'STARTUP'
#!/bin/bash
set -Eeuo pipefail

exec > >(tee -a /var/log/ssd-startup.log) 2>&1

trap 'echo "[ERROR] Startup failed at line $LINENO"' ERR

export AWS_DEFAULT_REGION=us-east-1
export AWS_PAGER=""
export AWS_RETRY_MODE=standard
export AWS_MAX_ATTEMPTS=5
export PATH=/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin

IMAGE_NAME="ssd-backend:latest"
CONTAINER_NAME="service-status-backend"
ENV_FILE="/opt/ssd-backend.env"

echo "=========================================="
echo "BACKEND STARTUP: $(date -Is)"
echo "=========================================="

retry() {
    local attempt=1

    until "$@"; do
        if [ "$attempt" -ge 5 ]; then
            return 1
        fi

        echo "[WARN] Retrying operation..." >&2

        attempt=$((attempt + 1))
        sleep 10
    done
}

# --------------------------------------------------
# A. Retrieve latest SSM parameters
# --------------------------------------------------

echo "[A] Retrieving latest SSM configuration"

umask 077

ENV_TMP=$(mktemp /opt/ssd-env.XXXXXX)

trap 'rm -f "$ENV_TMP"' EXIT

for PARAM in MONGODB_URI ADMIN_TOKEN CORS_ORIGIN; do

    VALUE=$(retry aws ssm get-parameter \
        --name "/ssd/$PARAM" \
        --with-decryption \
        --region "$AWS_DEFAULT_REGION" \
        --query Parameter.Value \
        --output text)

    if [ -z "$VALUE" ] || [ "$VALUE" = "None" ]; then
        echo "[ERROR] Missing parameter: /ssd/$PARAM"
        exit 1
    fi

    if [[ "$VALUE" == *$'\n'* || "$VALUE" == *$'\r'* ]]; then
        echo "[ERROR] Invalid multiline parameter: /ssd/$PARAM"
        exit 1
    fi

    printf '%s=%s\n' "$PARAM" "$VALUE" >> "$ENV_TMP"

    echo "[OK] Retrieved /ssd/$PARAM"

done

printf 'PORT=5000\n' >> "$ENV_TMP"
printf 'HOST=0.0.0.0\n' >> "$ENV_TMP"
printf 'NODE_ENV=production\n' >> "$ENV_TMP"

chmod 600 "$ENV_TMP"

unset VALUE

# --------------------------------------------------
# B. Validate MongoDB URI and DNS inside Docker
# --------------------------------------------------

echo "[B] Validating MongoDB hostname and DNS"

docker run --rm -i \
    --env-file "$ENV_TMP" \
    --entrypoint node \
    "$IMAGE_NAME" - <<'NODE'
const dns = require('node:dns').promises;

async function validate() {
    let uri;

    try {
        uri = new URL(process.env.MONGODB_URI);
    } catch {
        console.error('[ERROR] Invalid MongoDB URI format');
        process.exit(1);
    }

    if (uri.protocol !== 'mongodb+srv:') {
        console.error('[ERROR] Expected mongodb+srv connection string');
        process.exit(1);
    }

    if (!uri.hostname || !uri.username || !uri.password) {
        console.error('[ERROR] Incomplete MongoDB connection string');
        process.exit(1);
    }

    const hostname = uri.hostname;
    const record = `_mongodb._tcp.${hostname}`;

    console.log(`[INFO] MongoDB hostname: ${hostname}`);

    try {
        const records = await dns.resolveSrv(record);

        if (!records.length) {
            throw new Error('No SRV records returned');
        }

        console.log(`[OK] Found ${records.length} MongoDB SRV records`);

        for (const server of records) {
            await dns.lookup(server.name);
            console.log(`[OK] Resolved ${server.name}`);
        }
    } catch (error) {
        console.error(
            `[ERROR] MongoDB DNS validation failed: ${error.code || 'DNS_ERROR'}`
        );
        process.exit(1);
    }
}

validate().catch(() => process.exit(1));
NODE

echo "[OK] MongoDB DNS validation successful"

# --------------------------------------------------
# C. Verify database authentication
# --------------------------------------------------

echo "[C] Testing MongoDB authentication"

docker run --rm -i \
    --env-file "$ENV_TMP" \
    --entrypoint node \
    "$IMAGE_NAME" - <<'NODE'
const mongoose = require('mongoose');

async function verify() {
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 15000,
            connectTimeoutMS: 10000
        });

        await mongoose.connection.db.admin().command({
            ping: 1
        });

        console.log('[OK] MongoDB connection and authentication successful');

        await mongoose.disconnect();
    } catch (error) {
        console.error('[ERROR] MongoDB connection failed');
        console.error(`Error type: ${error.name}`);
        console.error(`Error code: ${error.code || 'N/A'}`);

        if (error.code === 18 || error.code === 8000) {
            console.error('[ERROR] Check Atlas database credentials');
        }

        process.exit(1);
    }
}

verify().catch(() => process.exit(1));
NODE

# Only replace configuration after successful validation
mv "$ENV_TMP" "$ENV_FILE"

echo "[OK] Application configuration validated"

# --------------------------------------------------
# D. Replace old container
# --------------------------------------------------

echo "[D] Starting backend container"

if docker container inspect "$CONTAINER_NAME" \
    >/dev/null 2>&1; then

    docker rm -f "$CONTAINER_NAME"

fi

docker run -d \
    --name "$CONTAINER_NAME" \
    --restart unless-stopped \
    --env-file "$ENV_FILE" \
    -p 5000:5000 \
    "$IMAGE_NAME"

# --------------------------------------------------
# E. Verify application health
# --------------------------------------------------

echo "[E] Verifying application health"

for i in $(seq 1 30); do

    echo "Health check attempt $i/30"

if curl -fsS --max-time 5 \
    http://localhost:5000/health >/dev/null \
    && curl -fsS --max-time 5 \
    http://localhost:5000/ready >/dev/null \
    && curl -fsS --max-time 5 \
    http://localhost:5000/api/services >/dev/null; then

        echo "=========================================="
        echo "BACKEND STARTUP SUCCESSFUL"
        echo "=========================================="

        curl -fsS http://localhost:5000/health

        echo
        echo "[OK] Database connectivity verified"

        docker ps

        exit 0

    fi

    sleep 5

done

echo "[ERROR] Application health check failed"

docker ps -a

# Prevent an unhealthy container from restarting indefinitely
docker stop "$CONTAINER_NAME" || true

exit 1
STARTUP

chmod 700 /usr/local/sbin/ssd-startup.sh

bash -n /usr/local/sbin/ssd-startup.sh

# ==================================================
# 8. CREATE AND ENABLE SYSTEMD SERVICE
# ==================================================

echo "[8/8] Configuring automatic backend startup"

cat > /etc/systemd/system/ssd-backend.service <<'SERVICE'
[Unit]
Description=Service Status Dashboard Backend
Wants=network-online.target
After=network-online.target docker.service
Requires=docker.service
StartLimitIntervalSec=0

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/ssd-startup.sh
RemainAfterExit=yes
Restart=on-failure
RestartSec=60
TimeoutStartSec=900

[Install]
WantedBy=multi-user.target
SERVICE

systemctl daemon-reload

systemctl enable ssd-backend.service

systemctl restart ssd-backend.service

echo "=========================================="
echo "BOOTSTRAP COMPLETED SUCCESSFULLY"
echo "Completed: $(date -Is)"
echo "=========================================="