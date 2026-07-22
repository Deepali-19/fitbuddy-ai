import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { voicePromptMessages } from '../src/lib/voicePrompts.js'

const outputDir = resolve(import.meta.dirname, '../public/voice')
const tempDir = resolve(import.meta.dirname, '../public/voice-tmp')

mkdirSync(outputDir, { recursive: true })
mkdirSync(tempDir, { recursive: true })
rmSync(outputDir, { recursive: true, force: true })
mkdirSync(outputDir, { recursive: true })

for (const [key, message] of Object.entries(voicePromptMessages)) {
  const aiffPath = resolve(tempDir, `${key}.aiff`)
  const wavPath = resolve(outputDir, `${key}.wav`)

  execFileSync('/usr/bin/say', ['-v', 'Samantha', '-o', aiffPath, message], {
    stdio: 'inherit',
  })

  execFileSync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16', aiffPath, wavPath], {
    stdio: 'inherit',
  })
}

rmSync(tempDir, { recursive: true, force: true })

console.log(`Generated ${Object.keys(voicePromptMessages).length} voice clips in ${outputDir}`)
