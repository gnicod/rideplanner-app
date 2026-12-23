import { Injectable } from '@nestjs/common'
import { UsersService } from '../users/users.service'
import { User } from '../users/entities/user.entity'

@Injectable()
export class AuthService {
  constructor(private readonly usersService: UsersService) {}

  /**
   * Process login - create or get user from Auth0 data
   */
  async processLogin(auth0Data: { auth0Id: string; email: string; name: string }): Promise<User> {
    return this.usersService.createOrUpdateFromAuth0(auth0Data)
  }
}
