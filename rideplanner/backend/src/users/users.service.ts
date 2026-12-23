import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { User } from './entities/user.entity'
import { METRICS } from '../metrics/metrics'

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * Find user by Auth0 ID
   */
  async findByAuth0Id(auth0Id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { auth0Id } })
  }

  /**
   * Create or update user from Auth0 data
   */
  async createOrUpdateFromAuth0(auth0Data: { auth0Id: string; email: string; name: string }): Promise<User> {
    let user = await this.findByAuth0Id(auth0Data.auth0Id)

    if (!user) {
      user = this.userRepository.create({
        auth0Id: auth0Data.auth0Id,
        email: auth0Data.email,
        name: auth0Data.name,
      })
    } else {
      // Update email/name if changed
      user.email = auth0Data.email
      user.name = auth0Data.name
      return this.userRepository.save(user)
    }

    const created = await this.userRepository.save(user)
    METRICS.usersCreated.inc()
    return created
  }

  /** FTP and weight: undefined leaves a field as it is, null clears it */
  async updateProfile(user: User, profile: { ftpW?: number | null; weightKg?: number | null }): Promise<User> {
    if (profile.ftpW !== undefined) user.ftpW = profile.ftpW
    if (profile.weightKg !== undefined) user.weightKg = profile.weightKg
    return this.userRepository.save(user)
  }

  /**
   * Find user by ID
   */
  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } })
  }
}
