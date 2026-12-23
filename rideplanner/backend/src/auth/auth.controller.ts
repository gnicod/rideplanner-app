import { Body, Controller, Get, Post, Put, UseGuards, Request } from '@nestjs/common'
import { AuthService } from './auth.service'
import { JwtAuthGuard } from './guards/jwt-auth.guard'
import { UpdateProfileDto } from './dto/update-profile.dto'
import { User } from '../users/entities/user.entity'
import { UsersService } from '../users/users.service'

type AuthedRequest = { user: { auth0Id: string; email?: string; name?: string } }

/** What the client sees of the account: FTP as W and as W/kg (the planner's model reads W/kg) */
export function profileOf(user: User) {
  const ftpW = user.ftpW ?? null
  const weightKg = user.weightKg ?? null
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
    ftpW,
    weightKg,
    ftpWkg: ftpW && weightKg ? Math.round((ftpW / weightKg) * 100) / 100 : null,
  }
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly usersService: UsersService,
  ) {}

  private me(req: AuthedRequest): Promise<User> {
    // JWT strategy already validated token and extracted auth0Id, email, name
    return this.authService.processLogin({
      auth0Id: req.user.auth0Id,
      email: req.user.email as string,
      name: req.user.name as string,
    })
  }

  /**
   * Login endpoint - creates or gets user from Auth0 token
   * Client sends Auth0 token, we extract user info and create/update in DB
   */
  @Post('login')
  @UseGuards(JwtAuthGuard)
  async login(@Request() req: AuthedRequest) {
    const user = await this.me(req)
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
    }
  }

  /** The current user, with the rider profile (FTP, weight) */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getProfile(@Request() req: AuthedRequest) {
    return profileOf(await this.me(req))
  }

  /** The rider profile, set from the Ride app's Garage; the planner's ride times use it too */
  @Put('me')
  @UseGuards(JwtAuthGuard)
  async updateProfile(@Request() req: AuthedRequest, @Body() dto: UpdateProfileDto) {
    const user = await this.me(req)
    return profileOf(await this.usersService.updateProfile(user, dto))
  }
}
