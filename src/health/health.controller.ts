import { Controller, Get } from "@nestjs/common";
import { Public } from "../auth/auth.guard.js";

/** For the hosting service, to see that the server is up. Not part of the contract, so not under `/v1`. */
@Public()
@Controller("health")
export class HealthController {
  @Get()
  check() {
    return { status: "ok" };
  }
}
