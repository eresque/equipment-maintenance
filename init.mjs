import { randomBytes } from 'node:crypto'
import { writeFileSync, existsSync } from 'node:fs'

const ops = process.argv[2] === '--ops'
const path = ops ? '.env.ops' : '.env'
const prefix = ops ? 'OPS_' : ''
if (!existsSync(path)) {
  const secret = () => randomBytes(18).toString('base64url')
  writeFileSync(path, `${prefix}DB_PASSWORD=${secret()}\n${prefix}DEMO_PASSWORD=${secret()}\n`,
    { flag: 'wx', mode: 0o600 })
}
