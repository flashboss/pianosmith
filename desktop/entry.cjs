#!/usr/bin/env node
'use strict'

/**
 * pkg entry point (CommonJS). Boots the ESM production server from the snapshot.
 */
process.env.NODE_ENV = 'production'

const path = require('path')
const { pathToFileURL } = require('url')

const snapshotRoot = path.join(__dirname, '..')
if (!process.env.PIANOSMITH_ROOT) {
  process.env.PIANOSMITH_ROOT = snapshotRoot
}

const boot = pathToFileURL(path.join(__dirname, 'boot.mjs')).href
import(boot).catch((error) => {
  console.error(error)
  process.exit(1)
})
