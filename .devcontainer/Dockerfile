FROM mcr.microsoft.com/devcontainers/javascript-node:24-bookworm

ARG ZIG_VERSION=0.13.0

RUN apt-get update && export DEBIAN_FRONTEND=noninteractive \
    && apt-get install -y --no-install-recommends make xz-utils ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

RUN set -eux; \
    arch="$(dpkg --print-architecture)"; \
    case "$arch" in \
      amd64) zig_arch="x86_64" ;; \
      arm64) zig_arch="aarch64" ;; \
      *) echo "Unsupported architecture: $arch" >&2; exit 1 ;; \
    esac; \
    curl -fsSL "https://ziglang.org/download/${ZIG_VERSION}/zig-linux-${zig_arch}-${ZIG_VERSION}.tar.xz" \
      | tar -xJ -C /usr/local; \
    ln -s "/usr/local/zig-linux-${zig_arch}-${ZIG_VERSION}/zig" /usr/local/bin/zig; \
    zig version
