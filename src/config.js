// Runtime configuration, read once from environment variables (see .env.example).
export function loadConfig(env = process.env, argv = process.argv) {
  return {
    host: env.TV_HOST,
    mac: env.TV_MAC,
    plainPort: Number(env.TV_PLAIN_PORT) || 0,
    name: env.TV_NAME || 'LG TV',
    port: Number(env.PORT || 8080),
    httpsPort: env.HTTPS_PORT === undefined ? 8443 : Number(env.HTTPS_PORT), // 0 disables HTTPS
    token: env.TOKEN || '',
    dataDir: env.DATA_DIR || './data',
    tlsCert: env.TLS_CERT,
    tlsKey: env.TLS_KEY,
  };
}
