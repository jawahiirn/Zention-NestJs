import { Controller, Get } from "@nestjs/common";

/** For the hosting service, to see that the server is up. Not part of the contract, so not under `/v1`. */
@Controller("health")
export class HealthController {
  @Get()
  check() {
    return { status: "ok" };
  }
}
