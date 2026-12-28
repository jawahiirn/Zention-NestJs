import { Global, Module } from "@nestjs/common";

export interface Config {
  databaseUrl: string;
  /** Sign-ins made for any other Google client are refused. */
  googleClientId: string;
  /** Signs our own tokens. Changing it signs everyone out. */
  authSecret: string;
  /** The app's own address, as browsers send it: `https://zention.netlify.app`. */
  appOrigin: string;
}

/** Stops the start, naming what is missing, instead of failing later. Never prints values. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const read = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is not set. See .env.example.`);
    return value;
  };
  const config = {
    databaseUrl: read("DATABASE_URL"),
    googleClientId: read("GOOGLE_CLIENT_ID"),
    authSecret: read("AUTH_SECRET"),
    appOrigin: read("APP_ORIGIN"),
  };
  if (config.authSecret.length < 32) throw new Error("AUTH_SECRET must have at least 32 characters.");
  if (URL.parse(config.appOrigin)?.origin !== config.appOrigin) {
    throw new Error("APP_ORIGIN must be an address without a path or a slash at the end.");
  }
  return config;
}

export const CONFIG = Symbol("CONFIG");

@Global()
@Module({
  providers: [{ provide: CONFIG, useFactory: () => loadConfig(process.env) }],
  exports: [CONFIG],
})
export class ConfigModule {}
