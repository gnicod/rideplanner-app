import { Column, Entity, Index, PrimaryColumn } from 'typeorm'

export type Client = { name: string; redirects: string[]; method: string; secret?: string }
export type Consent = {
  client: string; name: string; redirect: string; challenge: string; state: string; write: boolean
}
export type Grant = { client: string; name: string; redirect: string; write: boolean }

// Opaque credentials are only ever indexed by their SHA-256 digest.
@Entity('mcp_credentials')
export class Credential {
  @PrimaryColumn() id: string
  @Column() kind: 'client' | 'pending' | 'code' | 'grant' | 'spent'
  @Index() @Column({ nullable: true, type: 'uuid' }) owner: string | null
  @Index() @Column({ nullable: true, type: 'varchar' }) access: string | null
  @Column({ nullable: true, type: 'timestamptz' }) until: Date | null
  @Index() @Column({ nullable: true, type: 'varchar' }) family: string | null
  @Index() @Column({ type: 'timestamptz' }) expires: Date
  @Column({ type: 'jsonb' }) data: Client | Consent | Grant
}
