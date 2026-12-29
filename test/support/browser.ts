import type { INestApplication } from "@nestjs/common";
import request, { type Response } from "supertest";
import { APP_ORIGIN, randomAddress } from "./app.js";
import { googleToken } from "./google.js";

/** Keeps cookies between requests, like one browser on one device. Ignores their paths. */
export class Browser {
  readonly cookies = new Map<string, string>();
  address = randomAddress();

  constructor(
    private readonly app: INestApplication,
    private readonly userAgent = "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36",
    private readonly origin = APP_ORIGIN,
  ) {}

  async send(method: "get" | "post" | "patch" | "delete", path: string, body?: object): Promise<Response> {
    const response = await request(this.app.getHttpServer())
      [method](path)
      .set("Origin", this.origin)
      .set("X-Forwarded-For", this.address)
      .set("User-Agent", this.userAgent)
      .set("Cookie", [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "))
      .send(body);
    for (const cookie of setCookies(response)) {
      const [name = "", value = ""] = cookie.split(";")[0]!.split("=");
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    return response;
  }

  async signIn(googleId = "google-ada", email = "ada@example.com") {
    return this.send("post", "/v1/auth/google", { idToken: await googleToken({ sub: googleId, email }) });
  }
}

export const setCookies = (response: Response) => (response.get("Set-Cookie") ?? []) as string[];
