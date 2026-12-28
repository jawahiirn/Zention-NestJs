import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import type { GooglePerson } from "../auth/google.js";
import { User } from "./user.entity.js";

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  /** Creates the account the first time. Later it takes over a changed name or email. */
  async fromGoogle(person: GooglePerson): Promise<User> {
    // One statement, so two sign-ins at the same moment cannot create two accounts.
    await this.users.upsert(person, ["googleId"]);
    return this.users.findOneByOrFail({ googleId: person.googleId });
  }

  find(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }
}

/** What the contract shows of a person. */
export const publicUser = ({ id, email, name }: User) => ({ id, email, name });
