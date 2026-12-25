import { randomBytes } from 'node:crypto'
import { writeFileSync, existsSync } from 'node:fs'

if (!existsSync('.env')) {
  const secret = () => randomBytes(18).toString('base64url')
  writeFileSync('.env', 'DB_PASSWORD=' + secret() + '\nDEMO_PASSWORD=' + secret() + '\n',
    { flag: 'wx', mode: 0o600 })
}
