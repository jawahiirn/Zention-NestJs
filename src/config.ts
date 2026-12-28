import { Global, Module } from "@nestjs/common";

export interface Config {
  databaseUrl: string;
}

/** Stops the start, naming what is missing, instead of failing later. Never prints values. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const read = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is not set. See .env.example.`);
    return value;
  };
  return { databaseUrl: read("DATABASE_URL") };
}

export const CONFIG = Symbol("CONFIG");

@Global()
@Module({
  providers: [{ provide: CONFIG, useFactory: () => loadConfig(process.env) }],
  exports: [CONFIG],
})
export class ConfigModule {}
