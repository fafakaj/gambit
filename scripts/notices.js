import { readFileSync, readdirSync, writeFileSync } from 'node:fs'

const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const notices = []
for (const [path, meta] of Object.entries(packages)) {
  if (!path || meta.dev || meta.optional) continue
  const file =
    path === 'node_modules/paho-mqtt'
      ? 'edl-v10'
      : readdirSync(path).find((name) => /^license(\.md|\.txt)?$/i.test(name))
  if (!file) throw new Error('Missing license for ' + path)
  notices.push(
    path.replace('node_modules/', '') +
      ' ' +
      meta.version +
      '\n\n' +
      readFileSync(path + '/' + file, 'utf8'),
  )
}
writeFileSync('dist/third-party.txt', notices.join('\n\n----------\n\n'))
