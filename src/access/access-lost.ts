import { Global, Injectable, Module } from "@nestjs/common";

/** One open document: who has it open, from which device, and in which workspace. */
export interface Holder {
  userId: string;
  sessionId: string;
  workspaceId: string;
}
type Lost = (holder: Holder) => boolean;

/** Where the server says that someone may no longer see something, so what is open can be closed. */
@Injectable()
export class AccessLost {
  private readonly listeners: ((lost: Lost) => void)[] = [];

  listen(listener: (lost: Lost) => void) {
    this.listeners.push(listener);
  }

  /** `lost` says whether a holder is one of those who may not go on. Call once it is saved. */
  tell(lost: Lost) {
    this.listeners.forEach((listener) => listener(lost));
  }
}

@Global()
@Module({ providers: [AccessLost], exports: [AccessLost] })
export class AccessLostModule {}
