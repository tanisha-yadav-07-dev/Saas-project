import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)

const violations = []
const envFiles = files.filter((file) => /^slotwise\/\.env(?:\.|$)/.test(file) && file !== 'slotwise/.env.example')
for (const file of envFiles) violations.push(`Tracked environment/secret file: ${file}`)

const sourceFiles = files.filter((file) =>
  file.startsWith('slotwise/src/') &&
  /\.(?:[cm]?[jt]sx?)$/.test(file)
)
const textFiles = files.filter((file) =>
  /\.(?:[cm]?[jt]sx?|mjs|json|ya?ml|md|example)$/.test(file) ||
  file.endsWith('/.env.example')
)

const secretPatterns = [
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{12,}\b/i,
  /\bwhsec_[A-Za-z0-9]{12,}\b/i,
  /\bgsk_[A-Za-z0-9_-]{12,}\b/i,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/i,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/i,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\bsb_secret_[A-Za-z0-9_-]{12,}\b/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
]
const hardcodedSecretAssignment = /\b(?:[A-Z0-9_]*(?:API_KEY|API_SECRET|ACCESS_TOKEN|REFRESH_TOKEN|WEBHOOK_SECRET|PRIVATE_KEY|SECRET_KEY|AUTH_TOKEN))\b\s*[:=]\s*(['"])[^'"]{12,}\1/

// Runtime application code must not write arbitrary values to logs.
// In particular, never log errors, request/response objects, headers, env, tokens or provider payloads.
const unsafeOutput = /\b(?:console|logger|log)\s*\.\s*(?:log|info|warn|error|debug|trace)\s*\(|\bprocess\s*\.\s*(?:stdout|stderr)\s*\.\s*write\s*\(|\butil\s*\.\s*debuglog\s*\(/
const unsafeErrorSerialization = /\b(?:JSON\s*\.\s*stringify\s*\(\s*(?:err|error|exception|request|response|headers|config)|(?:err|error|exception)\s*\.\s*(?:message|stack))\b/

for (const file of textFiles) {
  const content = readFileSync(file, 'utf8')
  const lines = content.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (file.startsWith('slotwise/src/') && unsafeOutput.test(line)) violations.push(`${file}:${i + 1}: direct runtime logging is prohibited`)
    if (file.startsWith('slotwise/src/') && unsafeErrorSerialization.test(line)) violations.push(`${file}:${i + 1}: raw error/request serialization is prohibited`)
    if (secretPatterns.some((pattern) => pattern.test(line)) || hardcodedSecretAssignment.test(line)) {
      violations.push(`${file}:${i + 1}: possible hard-coded credential detected`)
    }
  }
}

if (violations.length) {
  process.stderr.write('Security audit failed. Review the listed file/line references; secret values are never printed.\\n')
  for (const violation of violations) process.stderr.write(`- ${violation}\\n`)
  process.exit(1)
}

process.stdout.write(`Security source audit passed: ${sourceFiles.length} application files scanned; no tracked env files, credential literals, or unsafe runtime logging found.\\n`)
