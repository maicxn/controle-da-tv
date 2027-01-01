// Completa o app.json com o .env da raiz, que fica fora do repositório.
const fs = require('node:fs');
const path = require('node:path');

const arquivo = path.join(__dirname, '..', '.env');
if (fs.existsSync(arquivo)) process.loadEnvFile(arquivo);
const { TV_IP = '', PC_IP = '', EXPO_DONO, EXPO_PROJETO, APP_ID = 'com.exemplo.controletv' } = process.env;

// Só o que começa com EXPO_PUBLIC_ chega ao código do app.
process.env.EXPO_PUBLIC_TV_IP = TV_IP;
process.env.EXPO_PUBLIC_PC_IP = PC_IP;

module.exports = ({ config }) => ({
  ...config,
  ios: { ...config.ios, bundleIdentifier: APP_ID },
  android: { ...config.android, package: APP_ID },
  ...(EXPO_DONO && { owner: EXPO_DONO }),
  ...(EXPO_PROJETO && {
    extra: { ...config.extra, eas: { projectId: EXPO_PROJETO } },
    updates: { url: `https://u.expo.dev/${EXPO_PROJETO}` },
  }),
});
