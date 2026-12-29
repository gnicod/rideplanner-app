export const replies = ['strong', 'weak', 'work'] as const
export const commands = [...replies, 'protect', 'chase', 'pace', 'sprint', 'send'] as const
export type Command = typeof commands[number]

export function isTeamCommand(value: unknown): value is Command {
  return commands.some(cmd => cmd === value)
}
